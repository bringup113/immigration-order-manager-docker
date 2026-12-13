import type { CashDraft } from "@/components/order-detail-types";
import type { Row } from "@/components/order-detail-ui";
import { formatMoney } from "@/lib/amount";
import { minorInput, planMinorFromBase } from "@/lib/cash-calculation";
import { refundableBaseMinor, refundMinor, refundShare } from "@/lib/cash-refund";

type Props = {
  cash: CashDraft;
  plan?: Row;
  source?: Row;
  onChange: (amount: string | null) => void;
};

export function CashPlanAmount({ cash, plan, source, onChange }: Props) {
  const currency = String(source?.plan_currency ?? plan?.currency ?? "");
  if (!currency || (!source && currency === cash.currency)) return null;

  const base = refundMinor(cash.baseAmount);
  const actual = refundMinor(cash.amount);
  const previous = plan && plan.id === cash.savedPlanId ? cash.savedPlanMinor ?? 0 : 0;
  const remaining = source
    ? Number(source.plan_amount_minor) - Number(source.refunded_plan_minor ?? 0)
    : Number(plan?.planned_amount_minor) - Number(plan?.allocated_minor ?? 0) + previous;
  const available = source ? refundableBaseMinor(source) : 0;
  let automatic: number | null = null;
  if (base && !source) automatic = planMinorFromBase(base, Number(plan?.budget_rate_scaled));
  if (base && source && base <= available && Number.isSafeInteger(remaining) && remaining >= 0)
    automatic = refundShare(base, available, remaining);

  const manual = cash.planAmount != null;
  const value = cash.planAmount ?? (automatic === null ? "" : minorInput(automatic));
  const amount = manual ? refundMinor(value) : automatic;
  const label = source ? "本次冲回" : "本次核销";
  const excess = amount !== null && amount > remaining;
  const after = amount === null ? null : remaining - amount;
  return (
    <section className="sm:col-span-2 space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm">
      <div className="flex flex-wrap justify-between gap-2 text-xs text-slate-600">
        <span>{source ? "原流水可冲回" : "计划剩余"} {formatMoney(currency, Math.max(0, remaining))}</span>
        {remaining > 0 && (
          <button type="button" className="font-medium text-primary" onClick={() => onChange(minorInput(remaining))}>
            {source ? "全部冲回" : "全部核销"}
          </button>
        )}
      </div>
      <label className="flex flex-wrap items-center justify-between gap-2">
        <span>{label}（{currency}）</span>
        <input type="number" inputMode="decimal" step="0.01" min={manual ? "0.01" : "0"}
          aria-label={label + "（" + currency + "）"} value={value}
          onChange={(event) => onChange(event.target.value)}
          className="h-10 min-w-0 flex-1 rounded-lg border bg-white px-2 text-right text-base tabular-nums" />
      </label>
      <div className="flex flex-wrap justify-between gap-2 text-xs text-slate-600">
        <span>{manual ? "指定金额" : "自动计算，可按约定修改"}</span>
        {manual && <button type="button" className="font-medium text-primary" onClick={() => onChange(null)}>恢复自动计算</button>}
      </div>
      {amount !== null && actual && currency !== cash.currency && (
        <p className="text-xs text-slate-600">
          折算比例 1 {cash.currency} ≈ {(amount / actual).toLocaleString("zh-CN", { maximumFractionDigits: 8 })} {currency}
        </p>
      )}
      {manual && amount === null ? (
        <p role="alert" className="text-xs text-rose-700">请输入正数，最多两位小数，或恢复自动计算。</p>
      ) : source && excess ? (
        <p role="alert" className="text-xs text-rose-700">超过这笔流水可冲回的计划金额。</p>
      ) : after !== null && (
        <p className="text-xs font-medium">
          {source ? "冲回后原流水已核销" : excess ? "超出计划" : "核销后剩余"} {formatMoney(currency, Math.abs(after))}
          {!source && after === 0 && " · 已结清"}
        </p>
      )}
    </section>
  );
}
