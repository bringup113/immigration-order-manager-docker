"use client";

import { useState, type ReactNode } from "react";
import { ArrowDownLeft, ArrowUpRight } from "lucide-react";
import { CashPlanAmount } from "@/components/cash-plan-amount";
import { CashAmountFields } from "@/components/cash-amount-fields";
import { ConfirmDialog } from "@/components/confirm-dialog";
import type { CurrencyOption } from "@/components/currency-select";
import type { CashDraft } from "@/components/order-detail-types";
import type { CashDirection, Row } from "@/components/order-detail-ui";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useOrderMutation } from "@/hooks/use-order-mutation";
import { cashEntryPayload, cashDraftFromEntry, newCashDraft } from "@/lib/cash-entry-draft";
import { formatMoney } from "@/lib/amount";
import { calculateCashValues, defaultCashRate, withCashEntryInput, withCashCurrency } from "@/lib/cash-calculation";
import { selectCashPlan } from "@/lib/cash-plan-description";

export function MobileCashActions({ orderNo, orderContext, version, plans, currencies, readPending, onReload, renderLedger }: {
  orderNo: string;
  orderContext: string;
  version: number;
  plans: Row[];
  currencies: CurrencyOption[];
  readPending: boolean;
  onReload: () => void;
  renderLedger: (
    edit: (entry: Row) => void,
    disabled: boolean,
    register: (draft: CashDraft) => void,
    clearFeedback: () => void,
  ) => ReactNode;
}) {
  const [direction, setDirection] = useState<CashDirection | null>(null);
  const [entryId, setEntryId] = useState("");
  const [originalDraft, setOriginalDraft] = useState<CashDraft | null>(null);
  const [discardCash, setDiscardCash] = useState(false);
  const [cash, setCash] = useState<CashDraft>(() => newCashDraft("RECEIPT", plans, currencies));
  const { pending, disabled, needsRefresh, uncertain, error, notice, submit, clearFeedback, acknowledge } =
    useOrderMutation(orderNo, version, readPending, onReload);
  const matchingPlans = plans.filter((item) => item.plan_type === (direction === "RECEIPT" ? "RECEIVABLE" : "PAYABLE"));
  const calculated = calculateCashValues(cash);
  const cashValuesValid = calculated !== null && (cash.currency !== "USD" || calculated.amountMinor === calculated.baseAmountMinor && calculated.rateScaled === 100_000_000);
  const cashDirty = originalDraft !== null && cash !== originalDraft;
  const title = entryId
    ? (direction === "RECEIPT" ? "修改收款流水" : "修改付款流水")
    : (direction === "RECEIPT" ? "登记收款" : "登记付款");

  function openDraft(draft: CashDraft, id = "") {
    if (disabled || currencies.length === 0) return;
    clearFeedback();
    setOriginalDraft(draft);
    setCash(draft);
    setEntryId(id);
    setDirection(draft.direction);
  }

  function changeValue(field: "amount" | "baseAmount" | "ratePerUsd", value: string) {
    setCash((current) => withCashEntryInput(current, field, value, Boolean(entryId)));
  }

  function changeCurrency(currency: string) {
    setCash((current) => withCashCurrency(current, currency, defaultCashRate(currency, currencies)));
  }

  function save() {
    if (!direction || !cashValuesValid || !cash.description.trim() || !cash.entryDate) return;
    const payload = cashEntryPayload(cash);
    void submit({ action: "saveCashEntry", entryId: entryId || undefined, ...payload }, {
      successMessage: entryId ? "流水修改已保存。" : `${direction === "RECEIPT" ? "收款" : "付款"}已登记。`,
      onSuccess: () => setDirection(null),
      onConflict: () => setDirection(null),
    });
  }

  function closeCash() {
    if (pending) return;
    if (cashDirty) setDiscardCash(true);
    else setDirection(null);
  }

  return <>
    {renderLedger(
      (entry) => openDraft(cashDraftFromEntry(entry), String(entry.id)),
      disabled || currencies.length === 0,
      openDraft,
      clearFeedback,
    )}
    <section aria-label="收支操作"
    className="mobile-order-dock fixed inset-x-0 bottom-0 z-20 mx-auto max-w-[520px] border-t border-border bg-white/95 px-4 pt-2 backdrop-blur">
    <div className="grid grid-cols-2 gap-2">
      <button type="button" disabled={disabled || currencies.length === 0} onClick={() => openDraft(newCashDraft("RECEIPT", plans, currencies))}
        className="ios-button disabled:opacity-50">
        <ArrowDownLeft size={16} /> 登记收款
      </button>
      <button type="button" disabled={disabled || currencies.length === 0} onClick={() => openDraft(newCashDraft("PAYMENT", plans, currencies))}
        className="ios-button ios-subtle disabled:opacity-50">
        <ArrowUpRight size={16} /> 登记付款
      </button>
    </div>
    {currencies.length === 0 && <p className="mt-2 text-xs text-amber-700">暂无可用币种，暂不能登记收付款。</p>}
    {needsRefresh && <p role="status" className="mt-2 text-xs text-slate-500">正在确认最新订单状态…</p>}
    {notice && <p role="status" className="mt-2 text-xs text-primary">{notice}</p>}
    {error && !direction && <p role="alert" className="mt-2 text-xs text-rose-700">{error}</p>}
    {uncertain && !readPending && !direction && <button type="button" onClick={acknowledge} className="mt-2 text-xs font-semibold text-primary">已核对订单，继续操作</button>}

    <Dialog open={direction !== null} onOpenChange={(opened) => { if (opened) return; closeCash(); }}>
      <DialogContent className="mobile-sheet !translate-x-0 !translate-y-0 !animate-none"
        showCloseButton={false} onOpenAutoFocus={(event) => event.preventDefault()}>
        <div className="ios-handle" />
        <div className="ios-sheet-header">
          <button type="button" disabled={pending} onClick={closeCash}>取消</button>
          <DialogTitle>{title}</DialogTitle>
          <button type="submit" form="mobile-cash"
            aria-label={entryId ? "保存修改" : direction === "RECEIPT" ? "保存收款" : "保存付款"}
            disabled={disabled || !cash.description.trim() || !cash.entryDate || !cashValuesValid || !currencies.some((option) => option.currency === cash.currency)}>
            {pending ? "保存中" : "保存"}
          </button>
        </div>
        <form id="mobile-cash" className="ios-sheet-content" onSubmit={(event) => { event.preventDefault(); save(); }}>
          <DialogDescription className="ios-sheet-note truncate">{orderContext}</DialogDescription>
          <CashAmountFields mobile cash={cash} currencies={currencies}
            onCashValueChange={changeValue} onCashCurrencyChange={changeCurrency}>
            <label className="ios-field-row">
              <span>发生日期</span>
              <input type="date" required value={cash.entryDate} onChange={(event) => setCash({ ...cash, entryDate: event.target.value })} />
            </label>
          </CashAmountFields>
          <p className="ios-form-title">流水明细</p>
          <div className="ios-group">
            <label className="ios-field-row">
              <span>关联计划</span>
              <select aria-label="关联计划（可选）" value={cash.orderPlanId} onChange={(event) => {
                const plan = matchingPlans.find((item) => String(item.id) === event.target.value);
                setCash(selectCashPlan(cash, event.target.value, String(plan?.name || "")));
              }}>
                <option value="">不关联计划</option>
                {matchingPlans.map((plan) => <option key={String(plan.id)} value={String(plan.id)}>{String(plan.name)} · {formatMoney(String(plan.currency), plan.planned_amount_minor)}</option>)}
              </select>
            </label>
            <label className="ios-field-row">
              <span>流水说明</span>
              <input aria-label={direction === "RECEIPT" ? "收款说明" : "付款说明"} required maxLength={200}
                value={cash.description} onChange={(event) => setCash({ ...cash, description: event.target.value, autoDescription: null })} placeholder="输入说明" />
            </label>
            <label className="ios-field-row">
              <span>备注</span>
              <textarea maxLength={4000} rows={2} placeholder="选填" value={cash.notes} onChange={(event) => setCash({ ...cash, notes: event.target.value })} />
            </label>
          </div>
          <CashPlanAmount cash={cash} plan={matchingPlans.find((plan) => plan.id === cash.orderPlanId)}
            onChange={(planAmount) => setCash({ ...cash, planAmount })} />
          {cash.amount && cash.baseAmount && !cashValuesValid && <p role="alert" className="text-xs text-rose-700">请检查金额和汇率是否大于零且在允许范围内。</p>}
          {error && <p role="alert" className="text-xs text-rose-700">{error}</p>}
          {uncertain && !readPending && <button type="button" onClick={acknowledge} className="text-xs font-semibold text-primary">已核对订单，继续操作</button>}
        </form>
      </DialogContent>
    </Dialog>
    <ConfirmDialog open={discardCash} onOpenChange={setDiscardCash}
      title="放弃未保存的收支记录？" description="当前填写内容尚未保存，关闭后将无法恢复。"
      confirmLabel="放弃并关闭" destructive pending={false}
      onConfirm={() => { setDiscardCash(false); setDirection(null); }} />
    </section>
  </>;
}
