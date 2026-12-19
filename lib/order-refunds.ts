import { newId, nowIso } from "@/db/database";
import type { AppDatabase } from "@/db/driver";
import { DomainError, textValue, type JsonRecord } from "@/lib/domain";
import { formatMoney } from "@/lib/amount";
import { readPlanAmount, dateField, FIELD_LIMITS, validateTextFields } from "@/lib/validation";
import { readCashValues } from "@/lib/read-cash-values";
import { refundMinor, refundRateValid, refundShare } from "@/lib/cash-refund";

// Called under the order row lock shared with all other order mutations.
async function originalWithBalance(db: AppDatabase, orderId: string, sourceId: string) {
  const source = await db.prepare(`
    SELECT e.*, e.base_amount_minor + totals.base AS remaining_base,
      e.plan_amount_minor + totals.plan AS remaining_plan
    FROM order_cash_entries e
    JOIN LATERAL (
      SELECT COALESCE(SUM(r.base_amount_minor),0) AS base,
        COALESCE(SUM(r.plan_amount_minor),0) AS plan
      FROM order_cash_entries r WHERE r.refund_of_id=e.id AND r.order_id=e.order_id AND r.status='ACTIVE'
    ) totals ON TRUE
    WHERE e.id=? AND e.order_id=? AND e.status='ACTIVE' AND e.refund_of_id IS NULL
  `).bind(sourceId, orderId).first();
  if (!source) throw new DomainError("找不到该订单的有效原流水。", 404);
  return source;
}

function refundPlanMinor(amount: number, source: JsonRecord) {
  const remaining = Number(source.remaining_base);
  if (!Number.isSafeInteger(amount) || amount < 0)
    throw new DomainError("退款的本位币金额无效。");
  if (!Number.isSafeInteger(remaining) || amount > remaining)
    throw new DomainError("退款金额超过该笔流水的剩余可退金额。");
  if (source.remaining_plan == null) return null;
  const remainingPlan = Number(source.remaining_plan);
  if (!Number.isSafeInteger(remainingPlan) || remainingPlan < 0)
    throw new DomainError("原流水的剩余计划核销金额异常，请核对退款记录。");
  // Historical refunds rounded to USD 0 cannot reverse any plan amount.
  return amount === 0 ? 0 : refundShare(amount, remaining, remainingPlan);
}

function checkPlanLimit(amount: number | null, source: JsonRecord) {
  if ((amount === null) !== (source.remaining_plan == null))
    throw new DomainError("原流水的计划关联已变化，请核对后重新登记。");
  if (amount !== null && (!Number.isSafeInteger(amount) || amount < 0 || amount > Number(source.remaining_plan)))
    throw new DomainError("冲回金额超过该笔流水剩余可冲回的计划金额。");
}

export async function registerRefund(db: AppDatabase, orderId: string, body: JsonRecord) {
  validateTextFields(body, [
    { key: "sourceId", label: "原流水", max: FIELD_LIMITS.code, required: true },
    { key: "currency", label: "退款币种", max: 3, required: true },
    { key: "calculatedField", label: "自动计算项", max: FIELD_LIMITS.code, required: true },
    { key: "notes", label: "退款备注", max: FIELD_LIMITS.notes },
  ]);
  const date = dateField(body, "entryDate", "退款日期", true)!;
  const source = await originalWithBalance(db, orderId, textValue(body, "sourceId"));
  if (date < String(source.entry_date)) throw new DomainError("退款日期不能早于原流水日期。");
  if (body.calculatedField !== "amount" && !refundMinor(body.amount))
    throw new DomainError("请输入大于零、最多两位小数的退款金额。");
  if (body.calculatedField !== "baseAmount" && !refundMinor(body.baseAmount))
    throw new DomainError("请检查退款的本位币金额。");
  if (body.calculatedField !== "ratePerUsd" && !refundRateValid(body.ratePerUsd))
    throw new DomainError("请输入大于零、最多八位小数的汇率。");
  const cash = await readCashValues(db, body);
  const automatic = refundPlanMinor(cash.baseAmountMinor, source);
  const agreed = readPlanAmount(body.planAmount);
  if (agreed !== null && automatic === null) throw new DomainError("原流水没有关联计划。");
  const plan = agreed ?? automatic;
  checkPlanLimit(plan, source);
  const now = nowIso();
  const id = newId("pay");
  await db.prepare(`
    INSERT INTO order_cash_entries
      (id,order_id,refund_of_id,order_plan_id,direction,entry_date,description,currency,amount_minor,
       rate_scaled,base_amount_minor,plan_currency,plan_amount_minor,notes,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
  `).bind(id, orderId, source.id, source.order_plan_id, source.direction, date, source.description,
    cash.currency, -cash.amountMinor, cash.rateScaled, -cash.baseAmountMinor, source.plan_currency, plan === null ? null : -plan,
    textValue(body, "notes") || null, now, now).run();
  await db.prepare("UPDATE orders SET version=version+1,updated_at=? WHERE id=?").bind(now, orderId).run();
  return id;
}

export async function checkCashChange(db: AppDatabase, orderId: string, id: string, action: "edit" | "void" | "restore", confirmAllocation = false) {
  const row = await db.prepare(`
    SELECT e.*, EXISTS (SELECT 1 FROM order_cash_entries r
      WHERE r.refund_of_id=e.id AND r.order_id=e.order_id AND r.status='ACTIVE') AS has_refund
    FROM order_cash_entries e WHERE e.id=? AND e.order_id=? AND e.status=?
  `).bind(id, orderId, action === "restore" ? "VOIDED" : "ACTIVE").first();
  if (!row) throw new DomainError("未找到可操作的流水。", 404);
  if (row.has_refund) throw new DomainError("原流水已有退款，修改或作废前请先作废相关退款。");
  if (!row.refund_of_id) {
    if (action !== "edit") return;
    return {
      planId: String(row.order_plan_id || ""),
      planAmountMinor: row.plan_amount_minor == null ? null : Number(row.plan_amount_minor),
      currency: String(row.currency),
      amountMinor: Number(row.amount_minor),
      baseAmountMinor: Number(row.base_amount_minor),
      rateScaled: Number(row.rate_scaled),
    };
  }
  if (action === "edit") throw new DomainError("退款记录不能直接修改，请作废后重新登记。");
  if (action === "void") return;

  const original = await originalWithBalance(db, orderId, String(row.refund_of_id));
  if (original.direction !== row.direction || original.order_plan_id !== row.order_plan_id ||
    (row.order_plan_id != null && original.plan_currency !== row.plan_currency) ||
    String(original.entry_date) > String(row.entry_date)) {
    throw new DomainError("原流水或退款余额已变化，请按当前余额重新登记退款。");
  }
  const expected = refundPlanMinor(-Number(row.base_amount_minor), original);
  // Once the plan is deleted, the voided allocation is historical only.
  const saved = row.order_plan_id == null || row.plan_amount_minor == null ? null : -Number(row.plan_amount_minor);
  checkPlanLimit(saved, original);
  if (saved !== expected && !confirmAllocation) {
    const currency = String(original.plan_currency);
    throw new DomainError(
      `原记录冲回 ${formatMoney(currency, saved)}，按当前比例计算为 ${formatMoney(currency, expected)}。请核对后确认是否按原金额恢复。`,
      422,
    );
  }
}
