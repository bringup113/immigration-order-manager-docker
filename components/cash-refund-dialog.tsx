"use client";

import { useState } from "react";
import { CashPlanAmount } from "@/components/cash-plan-amount";
import { CashAmountFields } from "@/components/cash-amount-fields";
import type { CurrencyOption } from "@/components/currency-select";
import { Field, type Row } from "@/components/order-detail-ui";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useOrderMutation } from "@/hooks/use-order-mutation";
import { formatMoney } from "@/lib/amount";
import { localDateKey } from "@/lib/calendar-date";
import {
  calculateCashValues, defaultCashRate, prefillRefund, withCashAutoInput, withCashCurrency,
} from "@/lib/cash-calculation";
import { cashDraftFromEntry } from "@/lib/cash-entry-draft";
import { refundableBaseMinor, refundMinor, refundRateValid } from "@/lib/cash-refund";

export function CashRefundDialog({ source, currencies, orderNo, version, loading, mobile, onClose, onReload }: {
  source: Row;
  currencies: CurrencyOption[];
  orderNo: string;
  version: number;
  loading: boolean;
  mobile?: boolean;
  onClose: () => void;
  onReload: () => void;
}) {
  const available = refundableBaseMinor(source);
  const currency = String(source.currency);
  const [cash, setCash] = useState(() => {
    const draft = cashDraftFromEntry(source);
    draft.planAmount = null;
    return prefillRefund(draft, available);
  });
  const [date, setDate] = useState(() => localDateKey());
  const [notes, setNotes] = useState("");
  const [originalVersion] = useState(version);
  const mutation = useOrderMutation(orderNo, originalVersion, loading, onReload);
  const calculated = calculateCashValues(cash);
  const validCurrency = currencies.some((option) => option.currency === cash.currency);
  const tooMuch = calculated !== null && calculated.baseAmountMinor > available;
  const invalidAmount = (cash.amount && !refundMinor(cash.amount)) || (cash.baseAmount && !refundMinor(cash.baseAmount));
  const invalidRate = cash.ratePerUsd && !refundRateValid(cash.ratePerUsd);
  const tooEarly = Boolean(date && date < String(source.entry_date));
  const disabled = mutation.disabled || !date || tooEarly || !calculated || tooMuch || !validCurrency
    || Boolean(invalidAmount || invalidRate) || originalVersion !== version;
  const title = source.direction === "RECEIPT" ? "退给客户" : "收回退款";

  function save() {
    if (disabled) return;
    void mutation.submit({
      action: "refundCashEntry", sourceId: source.id, entryDate: date, notes,
      planAmount: cash.planAmount,
      currency: cash.currency, amount: cash.amount, baseAmount: cash.baseAmount,
      ratePerUsd: cash.ratePerUsd, calculatedField: cash.calculatedField,
    }, { successMessage: "退款已登记。", onSuccess: onClose });
  }

  return <Dialog open onOpenChange={(open) => { if (!open && !mutation.pending) onClose(); }}>
    <DialogContent showCloseButton={false} onOpenAutoFocus={(event) => event.preventDefault()}
      className={mobile ? "mobile-sheet !translate-x-0 !translate-y-0 !animate-none" : "max-h-[90dvh] overflow-auto sm:max-w-xl"}>
      {mobile && <div className="ios-handle" />}
      <div className={mobile ? "ios-sheet-header" : "flex items-center justify-between gap-2"}>
        <button className="text-sm text-muted-foreground" type="button" onClick={onClose} disabled={mutation.pending}>取消</button>
        <DialogTitle>{title}</DialogTitle>
        <Button type="button" size="sm" variant={mobile ? "ghost" : "default"}
          disabled={disabled} onClick={save}>{mutation.pending ? "保存中" : "登记退款"}</Button>
      </div>
      <div className={mobile ? "ios-sheet-content space-y-3" : "space-y-4"}>
        <div className="rounded-xl border border-slate-200 bg-white p-3 text-sm">
          <p className="wrap-anywhere font-medium">{String(source.description)}</p>
          <DialogDescription className="mt-1 text-xs">
            {String(source.entry_date)} · {source.direction === "RECEIPT" ? "原收款" : "原付款"} {formatMoney(currency, source.amount_minor)}
          </DialogDescription>
          <div className="mt-2 flex flex-wrap justify-between gap-1 font-semibold tabular-nums">
            <span>可退 {formatMoney("USD", available)}</span>
            {calculated && !tooMuch && <span className="text-primary">
              退后剩余 {formatMoney("USD", available - calculated.baseAmountMinor)}
            </span>}
          </div>
        </div>
        <div className={mobile ? "" : "grid gap-4 sm:grid-cols-2"}>
          <CashAmountFields refund mobile={mobile} cash={cash} currencies={currencies}
            onCashValueChange={(field, value) => setCash((current) => withCashAutoInput(current, field, value))}
            onCashCurrencyChange={(next) => setCash((current) =>
              withCashCurrency(current, next, defaultCashRate(next, currencies)))}>
            {mobile ? <label className="ios-field-row">
              <span>退款日期</span>
              <input type="date" min={String(source.entry_date)} value={date}
                onChange={(event) => setDate(event.target.value)} />
            </label> : <Field label="退款日期">
              <Input type="date" min={String(source.entry_date)} className="mt-2"
                value={date} onChange={(event) => setDate(event.target.value)} />
            </Field>}
          </CashAmountFields>
        </div>
        <CashPlanAmount cash={cash} source={source}
          onChange={(planAmount) => setCash({ ...cash, planAmount })} />
        {!validCurrency && <p role="alert" className="text-sm text-rose-700">请选择可用的退款币种。</p>}
        {tooMuch && <p role="alert" className="text-sm text-rose-700">退款折合美元后超过可退余额。</p>}
        {invalidRate && <p role="alert" className="text-sm text-rose-700">请输入大于零、最多八位小数的汇率。</p>}
        {invalidAmount && <p role="alert" className="text-sm text-rose-700">请输入大于零、最多两位小数的金额。</p>}
        <label className="block text-sm">退款备注（选填）
          <Textarea rows={2} className="mt-1 bg-white" maxLength={4000} value={notes}
            onChange={(event) => setNotes(event.target.value)} />
        </label>
        <p className="text-xs text-muted-foreground">
          {!mobile && cash.currency !== "USD" && "金额、美元金额和汇率任选两项填写。"}
          按美元入账金额冲减{source.direction === "RECEIPT" ? "实收" : "实付"}
          {source.order_plan_id ? "，同步调整计划余额" : ""}。仅登记，不发起转账。
        </p>
        {tooEarly && <p role="alert" className="text-sm text-rose-700">退款日期不能早于原流水日期。</p>}
        {mutation.error && <p role="alert" className="text-sm text-rose-700">{mutation.error}</p>}
      </div>
    </DialogContent>
  </Dialog>;
}
