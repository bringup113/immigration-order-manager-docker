import { NextResponse } from "next/server";
import type { ChatGPTUser } from "@/app/chatgpt-auth";
import { getDatabase } from "@/db/database";
import { creationEventSql } from "@/lib/dashboard-reminder-groups";
import { multipleOwnersSql, orderScopeFilter } from "@/lib/order-access";
import { hasPermission } from "@/lib/docker-auth";
import { jsonError } from "@/lib/api-auth";
import { readActiveCurrencies } from "@/lib/order-catalog-query";
import { getOrderClosureCheck, getOrderFinanceTotals } from "@/lib/order-closure";

export async function readOrderDetail(
  user: ChatGPTUser,
  orderNo: string,
  params: URLSearchParams,
) {
  const db = getDatabase();
  const scope = orderScopeFilter(user, "o");
  const order = await db
    .prepare(
      `SELECT o.*,c.name AS agent_name,u.display_name AS owner_name,u.username AS owner_username,
        ${multipleOwnersSql} AS multiple_owners
    FROM orders o JOIN agents c ON c.id=o.agent_id JOIN users u ON u.id=o.owner_user_id
    WHERE o.order_no=? AND ${scope.sql}`,
    )
    .bind(orderNo, ...scope.values)
    .first();
  if (!order) return jsonError("订单不存在。", 404);
  const id = String(order.id);
  const section = params.get("section") || "all";
  const mobileSurface = params.get("surface") === "mobile";
  const workflow = section === "all" || section === "workflow";
  const finance = section === "all" || section === "finance";
  const files =
    section === "all" || section === "people" || section === "common";
  const canReadFinance = hasPermission(user, "finance.read");
  const canWriteFinance = hasPermission(user, "finance.write");
  const canReadMaterials = hasPermission(user, "materials.read");
  const people = section === "people" || section === "all";
  const financeForm = canReadFinance && canWriteFinance && (finance || !mobileSurface);
  const closure = section === "all" || params.get("closure") === "1";
  const canAssign = hasPermission(user, "orders.assign") && order.multiple_owners;
  const editTasks = workflow && hasPermission(user, "tasks.write");
  const historyPage = Math.max(
    1,
    Math.min(100000, parseInt(params.get("historyPage") || "1", 10) || 1),
  );
  const requestedDirection = params.get("cashDirection");
  const refundOnly = requestedDirection === "REFUND";
  const cashDirection = requestedDirection === "RECEIPT" || requestedDirection === "PAYMENT" ? requestedDirection : null;
  const cashPage = Math.max(
    1,
    Math.min(100000, parseInt(params.get("cashPage") || "1", 10) || 1),
  );
  const [
    applicants,
    mrzRecords,
    steps,
    stepSummary,
    plans,
    materials,
    materialFiles,
    progress,
    cashEntries,
    totals,
    tasks,
    assignableUsers,
    availableCurrencies,
    closureCheck,
    closureHistory,
  ] = await Promise.all([
    db
      .prepare(
        people
          ? "SELECT * FROM order_applicants WHERE order_id=? ORDER BY sequence"
          : "SELECT id,name,applicant_type FROM order_applicants WHERE order_id=? ORDER BY sequence",
      )
      .bind(id)
      .all(),
    people
      ? db.prepare(
          `SELECT DISTINCT ON (r.applicant_id) r.id,r.applicant_id,r.material_file_id,r.checksums_json,r.overall_status,r.created_at,r.confirmed_at,u.display_name AS confirmed_by_name
      FROM applicant_mrz_records r JOIN users u ON u.id=r.confirmed_by WHERE r.order_id=? ORDER BY r.applicant_id,r.created_at DESC`,
        ).bind(id).all()
      : Promise.resolve({ results: [] }),
    workflow
      ? db.prepare("SELECT * FROM order_steps WHERE order_id=? ORDER BY sequence").bind(id).all()
      : Promise.resolve({ results: [] }),
    !workflow && !mobileSurface
      ? db.prepare(`SELECT COUNT(*) AS total,
          COUNT(*) FILTER (WHERE status IN ('COMPLETED','SKIPPED')) AS completed
          FROM order_steps WHERE order_id=?`).bind(id).first()
      : Promise.resolve(null),
    canReadFinance && finance
      ? db
          .prepare(
            `SELECT op.*,c.name AS channel_name,
      allocation.allocated_minor
      FROM order_plans op LEFT JOIN channels c ON c.id=op.channel_id
      LEFT JOIN LATERAL (SELECT COALESCE(SUM(e.plan_amount_minor),0) AS allocated_minor
        FROM order_cash_entries e WHERE e.order_plan_id=op.id AND e.status='ACTIVE') allocation ON TRUE
      WHERE op.order_id=? ORDER BY CASE op.plan_type WHEN 'RECEIVABLE' THEN 1 ELSE 2 END,op.sequence`,
          )
          .bind(id)
          .all()
      : financeForm
        ? db.prepare(`SELECT id,name,plan_type,currency,planned_amount_minor,budget_rate_scaled
            FROM order_plans WHERE order_id=? ORDER BY plan_type,sequence`).bind(id).all()
        : Promise.resolve({ results: [] }),
    canReadMaterials && files
      ? db
          .prepare(
            `SELECT m.*,a.name AS applicant_name FROM order_materials m LEFT JOIN order_applicants a ON a.id=m.applicant_id
            WHERE m.order_id=? ${mobileSurface && section === "people" ? "AND m.applicant_id IS NOT NULL" : mobileSurface && section === "common" ? "AND m.applicant_id IS NULL" : ""}
            ORDER BY m.applicant_id,m.sequence`,
          )
          .bind(id)
          .all()
      : Promise.resolve({ results: [] }),
    canReadMaterials && files
      ? db
          .prepare(
            `SELECT f.id,f.order_id,f.material_id,f.stored_name,f.relative_path,f.mime_type,f.size_bytes,f.sha256,f.uploaded_at,f.status,f.superseded_by_id,f.status_reason,f.status_changed_at,f.version
            FROM material_files f JOIN order_materials m ON m.id=f.material_id
            WHERE f.order_id=? ${mobileSurface && section === "people" ? "AND m.applicant_id IS NOT NULL" : mobileSurface && section === "common" ? "AND m.applicant_id IS NULL" : ""}
            ORDER BY f.material_id,f.status='ACTIVE' DESC,f.uploaded_at DESC`,
          )
          .bind(id)
          .all()
      : Promise.resolve({ results: [] }),
    workflow
      ? db
          .prepare(
            `SELECT g.*, ${creationEventSql} AS is_creation
              FROM order_progress g JOIN orders o ON g.order_id=o.id WHERE g.order_id=?
              ORDER BY ${mobileSurface ? "" : "g.pinned DESC,"}g.progress_date DESC,g.created_at DESC,g.id DESC
              LIMIT 51 OFFSET ?`,
          )
          .bind(id, (historyPage - 1) * 50)
          .all()
      : Promise.resolve({ results: [] }),
    canReadFinance && finance
      ? db
          .prepare(
            `SELECT e.*,e.rate_scaled/100000000.0 AS rate_per_usd,op.name AS plan_name,
              (e.status='VOIDED' AND e.order_plan_id IS NULL AND e.plan_currency IS NOT NULL) AS plan_deleted,
              original.entry_date AS original_date,original.amount_minor AS original_minor,
              original.currency AS original_currency,refunds.refunded_base_minor,refunds.refunded_plan_minor,refunds.refund_count
            FROM order_cash_entries e LEFT JOIN order_plans op ON op.id=e.order_plan_id
            JOIN LATERAL (
              SELECT COALESCE(-SUM(r.base_amount_minor),0) AS refunded_base_minor,
                COALESCE(-SUM(r.plan_amount_minor),0) AS refunded_plan_minor,COUNT(*) AS refund_count
              FROM order_cash_entries r
              WHERE r.refund_of_id=e.id AND r.order_id=e.order_id AND r.status='ACTIVE'
            ) refunds ON TRUE
            LEFT JOIN order_cash_entries original ON original.id=e.refund_of_id AND original.order_id=e.order_id
            WHERE e.order_id=? ${params.get("cashStatus") === "active" ? "AND e.status='ACTIVE'" : ""}
              ${refundOnly ? "AND e.refund_of_id IS NOT NULL" : cashDirection ? "AND e.direction=? AND e.refund_of_id IS NULL" : ""}
            ORDER BY e.entry_date DESC,e.created_at DESC,e.id DESC LIMIT 51 OFFSET ?`,
          )
          .bind(id, ...(cashDirection ? [cashDirection] : []), (cashPage - 1) * 50)
          .all()
      : Promise.resolve({ results: [] }),
    canReadFinance && finance && !closure
      ? getOrderFinanceTotals(db, id)
      : Promise.resolve(null),
    hasPermission(user, "tasks.read") && workflow
      ? db
          .prepare(
            `SELECT t.*,u.display_name AS owner_name,u.username AS owner_username
      FROM order_tasks t JOIN users u ON u.id=t.owner_user_id WHERE t.order_id=?
      ORDER BY t.status='COMPLETED',t.due_date,CASE t.priority WHEN 'HIGH' THEN 1 WHEN 'MEDIUM' THEN 2 ELSE 3 END,t.created_at`,
          )
          .bind(id)
          .all()
      : Promise.resolve({ results: [] }),
    !mobileSurface && (canAssign || editTasks)
      ? db
          .prepare(
            "SELECT id,display_name,username FROM users WHERE active=1 ORDER BY display_name,username",
          )
          .all()
      : Promise.resolve({ results: [] }),
    financeForm ? readActiveCurrencies(db) : Promise.resolve({ results: [] }),
    closure ? getOrderClosureCheck(db, id) : Promise.resolve(null),
    closure
      ? db
          .prepare(
            `SELECT e.*,u.display_name AS actor_name,u.username AS actor_username
      FROM order_closure_events e JOIN users u ON u.id=e.actor_user_id
      WHERE e.order_id=? ORDER BY e.created_at DESC LIMIT 20`,
          )
          .bind(id)
          .all()
      : Promise.resolve({ results: [] }),
  ]);
  const summary = closureCheck ?? totals;
  const workflowTotalSteps = workflow
    ? steps.results.length
    : Number(stepSummary?.total ?? 0);
  const workflowCompletedSteps = workflow
    ? steps.results.filter((item) => item.status === "COMPLETED" || item.status === "SKIPPED").length
    : Number(stepSummary?.completed ?? 0);
  const visibleClosureCheck = closureCheck
    ? {
        incompleteRequiredSteps: closureCheck.incompleteRequiredSteps,
        missingRequiredMaterials: closureCheck.missingRequiredMaterials,
        openTasks: closureCheck.openTasks,
        openFollowUps: closureCheck.openFollowUps,
        ...(canReadFinance
          ? {
              receivableBaseMinor: closureCheck.receivableBaseMinor,
              payableBaseMinor: closureCheck.payableBaseMinor,
              receivedBaseMinor: closureCheck.receivedBaseMinor,
              paidBaseMinor: closureCheck.paidBaseMinor,
            }
          : {}),
      }
    : {};
  return NextResponse.json({
    order,
    applicants: applicants.results,
    mrzRecords: mrzRecords.results,
    steps: steps.results,
    workflowTotalSteps,
    workflowCompletedSteps,
    plans: plans.results,
    materials: materials.results,
    materialFiles: materialFiles.results,
    progress: progress.results.slice(0, 50),
    historyPage,
    historyHasMore: progress.results.length > 50,
    cashEntries: cashEntries.results.slice(0, 50),
    cashPage,
    cashHasMore: cashEntries.results.length > 50,
    tasks: tasks.results,
    assignableUsers: assignableUsers.results,
    ...(financeForm ? { availableCurrencies: availableCurrencies.results } : {}),
    closureCheck: visibleClosureCheck,
    closureHistory: closureHistory.results,
    ...(canReadFinance && finance && summary
      ? {
          receivedBaseMinor: summary.receivedBaseMinor,
          paidBaseMinor: summary.paidBaseMinor,
          plannedReceivableBaseMinor: summary.receivableBaseMinor,
          plannedPayableBaseMinor: summary.payableBaseMinor,
          balanceBaseMinor: summary.receivedBaseMinor - summary.paidBaseMinor,
        }
      : {}),
  });
}
