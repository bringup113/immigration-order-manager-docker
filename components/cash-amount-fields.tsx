import type { ReactNode } from "react";
import { CurrencySelect, type CurrencyOption } from "@/components/currency-select";
import { CashCalculationInput, Field } from "@/components/order-detail-ui";
import type { CashDraft } from "@/components/order-detail-types";
import type { CashCalculatedField } from "@/lib/cash-calculation";

type Props = {
  cash: Pick<CashDraft, "currency" | "amount" | "baseAmount" | "ratePerUsd" | "calculatedField">;
  currencies: CurrencyOption[];
  onCashValueChange: (field: CashCalculatedField, value: string) => void;
  onCashCurrencyChange: (currency: string) => void;
  children: ReactNode;
  mobile?: boolean;
  refund?: boolean;
};

export function CashAmountFields({
  cash, currencies, onCashValueChange, onCashCurrencyChange, children, mobile, refund,
}: Props) {
  const prefix = refund ? "desktop-refund" : "desktop-cash";
  const amountLabel = `${refund ? "退款金额" : "原币金额"}（${cash.currency}）`;
  const isUsd = cash.currency === "USD";
  const rateLabel = isUsd ? "汇率（固定）" : `汇率（1 USD = ? ${cash.currency}）`;
  if (mobile) return <>
    <div className="ios-group">
      {children}
      <label className="ios-field-row">
        <span>原币币种</span>
        <select aria-label="实际币种" required value={cash.currency} onChange={(event) => onCashCurrencyChange(event.target.value)}>
          {!currencies.some((option) => option.currency === cash.currency) && <option value={cash.currency} disabled>{cash.currency} · 已停用</option>}
          {currencies.map((option) => <option key={option.currency} value={option.currency}>{option.currency}{option.name ? ` · ${option.name}` : ""}</option>)}
        </select>
      </label>
      <label className="ios-field-row">
        <span>{refund ? "退款金额" : "原币金额"}{cash.calculatedField === "amount" ? " · 自动" : ""}</span>
        <input aria-label={`${amountLabel}${cash.calculatedField === "amount" ? " · 自动算出" : ""}`}
          type="number" min="0.01" step="0.01" inputMode="decimal" placeholder="0.00"
          value={cash.amount} onChange={(event) => onCashValueChange("amount", event.target.value)} />
      </label>
    </div>
    <p className="ios-form-title">本位币换算</p>
    <div className="ios-group ios-conversion">
      <label className="ios-field-row">
        <span>入账汇率{isUsd ? " · 固定" : cash.calculatedField === "ratePerUsd" ? " · 自动" : ""}</span>
        <input aria-label={`${rateLabel}${cash.calculatedField === "ratePerUsd" ? " · 自动算出" : ""}`}
          type="number" min="0.00000001" step="0.00000001" inputMode="decimal"
          readOnly={isUsd} value={cash.ratePerUsd} onChange={(event) => onCashValueChange("ratePerUsd", event.target.value)} />
      </label>
      <label className="ios-field-row">
        <span>本位币金额 · USD{cash.calculatedField === "baseAmount" ? " · 自动" : ""}</span>
        <input aria-label={`本位币金额（USD）${cash.calculatedField === "baseAmount" ? " · 自动算出" : ""}`}
          type="number" min="0.01" step="0.01" inputMode="decimal" placeholder="0.00"
          value={cash.baseAmount} onChange={(event) => onCashValueChange("baseAmount", event.target.value)} />
      </label>
    </div>
    <p className="ios-sheet-note">
      {isUsd ? "美元汇率固定为 1，填写任一金额即可同步另一项。" : `汇率为 1 USD 对应的 ${cash.currency} 金额。任选两项填写。`}
      切换币种会清空金额。
    </p>
  </>;

  return <>
    <Field label="实际币种">
      <CurrencySelect
        value={cash.currency}
        onChange={onCashCurrencyChange}
        currencies={currencies}
      />
    </Field>
    {children}
    <CashCalculationInput
      id={`${prefix}-amount`}
      label={amountLabel}
      value={cash.amount}
      auto={cash.calculatedField === "amount"}
      step="0.01"
      onChange={(value) => onCashValueChange("amount", value)}
    />
    <CashCalculationInput
      id={`${prefix}-base-amount`}
      label="本位币金额（USD）"
      value={cash.baseAmount}
      auto={cash.calculatedField === "baseAmount"}
      step="0.01"
      onChange={(value) => onCashValueChange("baseAmount", value)}
    />
    <div className="sm:col-span-2">
      <CashCalculationInput
        id={`${prefix}-rate`}
        label={rateLabel}
        locked={isUsd}
        value={cash.ratePerUsd}
        auto={cash.calculatedField === "ratePerUsd"}
        step="0.00000001"
        onChange={(value) => onCashValueChange("ratePerUsd", value)}
      />
    </div>
  </>;
}
