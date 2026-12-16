import type { AppDatabase } from "@/db/driver";
import { DomainError, textValue, type JsonRecord } from "@/lib/domain";
import { dateField, FIELD_LIMITS, validateTextFields } from "@/lib/validation";

export async function updateOrderSettings(
  db: AppDatabase,
  id: string,
  patch: JsonRecord,
  canAssign: boolean,
  now: string,
) {
  const fields: string[] = [];
  const values: (string | null)[] = [];
  if ("ownerUserId" in patch) {
    if (!canAssign) throw new DomainError("无权更换订单负责人。", 403);
    const ownerId = textValue(patch, "ownerUserId");
    const owner = await db.prepare("SELECT id FROM users WHERE id=? AND active=1 FOR SHARE")
      .bind(ownerId).first();
    if (!owner) throw new DomainError("订单负责人不存在或已停用。", 404);
    fields.push("owner_user_id=?");
    values.push(ownerId);
  }
  if ("agentId" in patch) {
    validateTextFields(patch, [
      { key: "agentId", label: "代理来源", max: FIELD_LIMITS.code, required: true },
    ]);
    const agentId = textValue(patch, "agentId");
    const agent = await db.prepare("SELECT id FROM agents WHERE id=? AND active=1 FOR SHARE")
      .bind(agentId).first();
    if (!agent) throw new DomainError("代理来源不存在或已停用，请重新选择。");
    fields.push("agent_id=?");
    values.push(agentId);
  }
  if ("signedAt" in patch) {
    fields.push("signed_at=?");
    values.push(dateField(patch, "signedAt", "签约日期", true)!);
  }
  if ("notes" in patch) {
    fields.push("notes=?");
    values.push(textValue(patch, "notes") || null);
  }
  if (!fields.length) throw new DomainError("没有可保存的订单设置。");
  await db.prepare(`UPDATE orders SET ${fields.join(",")},version=version+1,updated_at=? WHERE id=?`)
    .bind(...values, now, id).run();
}
