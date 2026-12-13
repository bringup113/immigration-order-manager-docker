import type { CurrencyOption } from "@/components/currency-select";
import type { CashDraft } from "@/components/order-detail-types";
import type { Row } from "@/components/order-detail-ui";
import { formatMoney } from "@/lib/amount";
import { planRemaining, remainingCashDraft } from "@/lib/cash-entry-draft";

export function PlanBalance({ plan, currencies, disabled, onRegister }: {
  plan: Row;
  currencies: CurrencyOption[];
  disabled: boolean;
  onRegister?: (draft: CashDraft) => void;
}) {
  const remaining = planRemaining(plan);
  if (!remaining) return null;
  const available = currencies.some((option) => option.currency === plan.currency);
  return <div className="mt-1 flex flex-wrap items-center justify-between gap-x-2 text-xs tabular-nums">
    <span className="text-muted-foreground">剩余 {formatMoney(String(plan.currency), remaining)}</span>
    {onRegister && available && (
      <button type="button" className="min-h-10 font-semibold text-primary hover:underline disabled:opacity-50 sm:min-h-8"
        disabled={disabled} onClick={() => {
          const draft = remainingCashDraft(plan, currencies);
          if (draft) onRegister(draft);
        }}>
        {plan.plan_type === "RECEIVABLE" ? "登记剩余收款" : "登记剩余付款"}
      </button>
    )}
  </div>;
}
