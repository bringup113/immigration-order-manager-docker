type RefundSource = {
  direction?: unknown;
  refund_of_id?: unknown;
  status?: unknown;
  base_amount_minor?: unknown;
  refunded_base_minor?: unknown;
};

export const cashFilters = [
  ["", "全部"],
  ["RECEIPT", "收款"],
  ["PAYMENT", "付款"],
  ["REFUND", "退款"],
] as const;

export type CashFilter = typeof cashFilters[number][0];

export function refundLabel(row: RefundSource) {
  return row.direction === "RECEIPT" ? "客户退款" : "付款退回";
}

export function refundableBaseMinor(row: RefundSource) {
  if (row.refund_of_id || row.status === "VOIDED") return 0;
  return Math.max(0, Number(row.base_amount_minor) - Number(row.refunded_base_minor ?? 0));
}

export function refundMinor(value: unknown) {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const input = String(value).trim();
  if (!/^\d{1,14}(?:\.\d{1,2})?$/.test(input)) return null;
  const [whole, fraction = ""] = input.split(".");
  const minor = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return Number.isSafeInteger(minor) && minor > 0 ? minor : null;
}

export function refundRateValid(value: unknown) {
  if (typeof value !== "string" && typeof value !== "number") return false;
  return /^\d{1,8}(?:\.\d{1,8})?$/.test(String(value)) && Number(value) > 0;
}

// Allocate from the unrefunded snapshot. The last refund takes the exact
// remaining cents, even after rounding or voiding an earlier partial refund.
export function refundShare(amount: number, remaining: number, balance: number) {
  const denominator = BigInt(remaining);
  return Number((BigInt(amount) * BigInt(balance) + denominator / BigInt(2)) / denominator);
}
