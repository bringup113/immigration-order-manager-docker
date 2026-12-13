import type { CurrencyOption } from "@/components/currency-select";
import { localDateKey } from "@/lib/calendar-date";
import { selectCashPlan } from "@/lib/cash-plan-description";
import { defaultCashRate, minorInput, rateInput, withCashAutoInput } from "@/lib/cash-calculation";
import type { CashDraft } from "@/components/order-detail-types";
import type { CashDirection, Row } from "@/components/order-detail-ui";

export function cashDraftFromEntry(row: Row): CashDraft {
  return {
    savedPlanId: String(row.order_plan_id || ""),
    savedPlanMinor: Number(row.plan_amount_minor ?? 0),
    planAmount: row.plan_amount_minor != null && row.currency !== row.plan_currency
      ? minorInput(Number(row.plan_amount_minor)) : undefined,
    direction: String(row.direction) as CashDirection,
    entryDate: String(row.entry_date),
    description: String(row.description),
    currency: String(row.currency),
    amount: String(Number(row.amount_minor) / 100),
    baseAmount: String(Number(row.base_amount_minor) / 100),
    ratePerUsd: row.rate_scaled != null ? rateInput(Number(row.rate_scaled)) : String(row.rate_per_usd),
    calculatedField: "baseAmount",
    inputOrder: ["ratePerUsd", "amount"],
    orderPlanId: String(row.order_plan_id || ""),
    notes: String(row.notes || ""),
  };
}

export function cashEntryPayload(cash: CashDraft) {
  const { direction, entryDate, description, currency, amount, baseAmount, ratePerUsd,
    calculatedField, orderPlanId, notes, planAmount } = cash;
  return { direction, entryDate, description, currency, amount, baseAmount, ratePerUsd,
    calculatedField, orderPlanId, notes, planAmount };
}

export function planRemaining(plan: Row) {
  // Allocations are already in the plan currency and exclude voided entries.
  return Math.max(0, Number(plan.planned_amount_minor) - Number(plan.allocated_minor ?? 0));
}

export function newCashDraft(direction: CashDirection, plans: Row[], currencies: CurrencyOption[]): CashDraft {
  const type = direction === "RECEIPT" ? "RECEIVABLE" : "PAYABLE";
  const preferred = plans.find((plan) => plan.plan_type === type)?.currency;
  const currency = currencies.find((item) => item.currency === preferred)?.currency
    ?? currencies.find((item) => item.currency === "USD")?.currency ?? currencies[0]?.currency ?? "USD";
  const ratePerUsd = defaultCashRate(currency, currencies);
  return {
    direction, entryDate: localDateKey(), description: "", currency, amount: "", baseAmount: "",
    ratePerUsd, calculatedField: "baseAmount",
    inputOrder: currency === "USD" || !ratePerUsd ? [] : ["ratePerUsd"],
    orderPlanId: "", notes: "",
  };
}

export function remainingCashDraft(plan: Row, currencies: CurrencyOption[]) {
  const remaining = planRemaining(plan);
  if (!Number.isSafeInteger(remaining) || remaining <= 0) return null;
  const direction = plan.plan_type === "RECEIVABLE" ? "RECEIPT" : "PAYMENT";
  const draft = newCashDraft(direction, [plan], currencies);
  if (draft.currency !== plan.currency) return null;
  const linked = selectCashPlan(draft, String(plan.id), String(plan.name));
  return withCashAutoInput(linked, "amount", minorInput(remaining));
}
