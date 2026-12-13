import type { AppDatabase } from "@/db/driver";
import { RATE_SCALE } from "@/db/defaults";
import { calculateCashValues, type CashCalculatedField } from "@/lib/cash-calculation";
import { DomainError, requireActiveCurrency, textValue, type JsonRecord } from "@/lib/domain";

type StoredCashValues = {
  currency: string;
  amountMinor: number;
  baseAmountMinor: number;
  rateScaled: number;
};

function matchesValue(input: unknown, stored: number, scale: number) {
  return (typeof input === "string" || typeof input === "number")
    && Number(input) === stored / scale;
}

export async function readCashValues(db: AppDatabase, body: JsonRecord, existing?: StoredCashValues) {
  const currency = await requireActiveCurrency(db, body.currency);
  const calculatedField = textValue(body, "calculatedField") as CashCalculatedField;
  if (!["amount", "ratePerUsd", "baseAmount"].includes(calculatedField))
    throw new DomainError("金额计算项无效，请重新填写金额和汇率。");
  // The original amount may itself have been rounded from USD. Converting
  // it back when editing only metadata can change the booked USD by a cent.
  if (existing && currency === existing.currency
    && matchesValue(body.amount, existing.amountMinor, 100)
    && matchesValue(body.baseAmount, existing.baseAmountMinor, 100)
    && matchesValue(body.ratePerUsd, existing.rateScaled, RATE_SCALE)) {
    return existing;
  }

  const calculated = calculateCashValues({
    amount: body.amount,
    ratePerUsd: body.ratePerUsd,
    baseAmount: body.baseAmount,
    calculatedField,
  });
  if (!calculated)
    throw new DomainError(
      "原币金额、USD 金额和汇率中，请填写两项大于 0 的数值。",
    );
  const { amountMinor, baseAmountMinor, rateScaled } = calculated;
  if (currency === "USD" && rateScaled !== RATE_SCALE)
    throw new DomainError("USD 汇率必须为 1。");
  if (currency === "USD" && amountMinor !== baseAmountMinor)
    throw new DomainError("USD 原币金额必须与本位币金额一致。");
  return { currency, ...calculated };
}
