import { latestFollowUpSql } from "@/lib/dashboard-reminder-groups";
import { getDatabase } from "@/db/database";
import type { ChatGPTUser } from "@/app/chatgpt-auth";
import { hasPermission } from "@/lib/docker-auth";
import { orderScopeFilter } from "@/lib/order-access";
import { likePattern, searchTerms } from "@/lib/order-search";
import { orderSortSql } from "@/lib/order-sort";
import type {
  OrderListOwner,
  OrderListRow,
  PageResponse,
} from "@/lib/api-contracts";

export async function listOrders(
  user: ChatGPTUser,
  params: URLSearchParams,
): Promise<PageResponse<OrderListRow>> {
  const db = getDatabase();
  const sortSql = orderSortSql(params.get("sort"));
  const scope = orderScopeFilter(user, "o");
  const page = Math.min(100000, Math.max(1, parseInt(params.get("page") || "1", 10) || 1));
  const pageSize = Math.min(100, Math.max(1, parseInt(params.get("pageSize") || "30", 10) || 30));
  const mobileSurface = params.get("surface") === "mobile";
  const values: unknown[] = [...scope.values];
  const filters = [scope.sql];
  if (params.get("owner")) { filters.push("o.owner_user_id=?"); values.push(params.get("owner")); }
  if (params.get("status")) { filters.push("o.status=?"); values.push(params.get("status")); }
  const projectId = (params.get("projectId") || "").trim().slice(0, 80);
  const agentId = (params.get("agentId") || "").trim().slice(0, 80);
  if (projectId) { filters.push("o.project_id=?"); values.push(projectId); }
  if (agentId) { filters.push("o.agent_id=?"); values.push(agentId); }
  const domains = ["search_order_blob", ...(hasPermission(user, "finance.read") ? ["search_finance_blob"] : []), ...(hasPermission(user, "materials.read") ? ["search_material_blob"] : []), ...(hasPermission(user, "tasks.read") ? ["search_task_blob"] : [])];
  for (const term of searchTerms((params.get("q") || "").slice(0,160))) {
    filters.push(`EXISTS (SELECT 1 FROM order_search_index i WHERE i.order_id=o.id AND (${domains.map((field) => `i.${field} LIKE ?`).join(" OR ")}))`);
    values.push(...domains.map(() => likePattern(term)));
  }
  const canReadFinance = hasPermission(user, "finance.read");
  const finance = canReadFinance && !mobileSurface;

const countRow = await db
  .prepare(`SELECT COUNT(*) AS total FROM orders o WHERE ${filters.join(" AND ")}`)
  .bind(...values)
  .first();

const total = Number(countRow?.total || 0);
const totalPages = Math.max(1, Math.ceil(total / pageSize));

  const rows = await db.prepare(`WITH page AS MATERIALIZED (
      SELECT o.* FROM orders o WHERE ${filters.join(" AND ")} ORDER BY ${sortSql} LIMIT ? OFFSET ?
    ) SELECT o.id,o.order_no,o.status,o.owner_user_id,o.created_at,o.signed_at,c.name AS agent_name,
      u.display_name AS owner_name,u.username AS owner_username,o.project_name_snapshot AS project_name,o.country_snapshot AS country,
      (SELECT name FROM order_applicants a WHERE a.order_id=o.id AND a.applicant_type='MAIN' LIMIT 1) AS main_applicant,
      step.name AS current_step,step.status AS current_step_status,step.due_date AS current_step_due_date,
      stats.in_progress_steps,stats.completed_steps,stats.total_steps,
      follow.title AS latest_follow_up,follow.progress_date AS latest_follow_up_date
      ${canReadFinance ? ",finance_totals.*" : ""}
      FROM page o JOIN agents c ON c.id=o.agent_id JOIN users u ON u.id=o.owner_user_id
      LEFT JOIN LATERAL (SELECT s.name,s.status,s.due_date FROM order_steps s WHERE s.order_id=o.id AND s.status IN ('IN_PROGRESS','PENDING') ORDER BY CASE s.status WHEN 'IN_PROGRESS' THEN 1 ELSE 2 END,s.sequence LIMIT 1) step ON TRUE
      LEFT JOIN LATERAL (SELECT COUNT(*) FILTER(WHERE status='IN_PROGRESS') AS in_progress_steps,COUNT(*) FILTER(WHERE status='COMPLETED') AS completed_steps,COUNT(*) AS total_steps FROM order_steps WHERE order_id=o.id) stats ON TRUE
      LEFT JOIN LATERAL (${latestFollowUpSql}) follow ON TRUE
      ${canReadFinance ? `LEFT JOIN LATERAL (
        WITH cash_by_plan AS (
          SELECT order_plan_id,direction,SUM(plan_amount_minor) AS allocated_minor
            ${finance ? ",SUM(base_amount_minor) AS base_minor" : ""}
          FROM order_cash_entries
          WHERE order_id=o.id AND status='ACTIVE'
          GROUP BY order_plan_id,direction
        )
        SELECT
          ${finance ? `COALESCE(SUM(p.planned_base_minor) FILTER (WHERE p.plan_type='RECEIVABLE'),0) AS receivable_base_minor,
          COALESCE(SUM(p.planned_base_minor) FILTER (WHERE p.plan_type='PAYABLE'),0) AS payable_base_minor,
          COALESCE((SELECT SUM(base_minor) FROM cash_by_plan WHERE direction='RECEIPT'),0) AS received_base_minor,
          COALESCE((SELECT SUM(base_minor) FROM cash_by_plan WHERE direction='PAYMENT'),0) AS paid_base_minor,` : ""}
          COALESCE(BOOL_AND(COALESCE(c.allocated_minor,0)>=p.planned_amount_minor)
            FILTER (WHERE p.plan_type='RECEIVABLE' AND p.planned_amount_minor>0),false) AS receivable_settled,
          COALESCE(BOOL_AND(COALESCE(c.allocated_minor,0)>=p.planned_amount_minor)
            FILTER (WHERE p.plan_type='PAYABLE' AND p.planned_amount_minor>0),false) AS payable_settled
        FROM order_plans p
        LEFT JOIN cash_by_plan c ON c.order_plan_id=p.id
          AND c.direction=CASE p.plan_type WHEN 'RECEIVABLE' THEN 'RECEIPT' ELSE 'PAYMENT' END
        WHERE p.order_id=o.id
      ) finance_totals ON TRUE` : ""}
      ORDER BY ${sortSql}`).bind(...values,pageSize+1,(page-1)*pageSize).all<OrderListRow>();
  const owners = mobileSurface
    ? { results: [] as OrderListOwner[] }
    : await db.prepare(`SELECT u.id,u.display_name AS name,u.username FROM users u WHERE EXISTS (SELECT 1 FROM orders o WHERE o.owner_user_id=u.id AND ${scope.sql}) ORDER BY u.display_name,u.id`).bind(...scope.values).all<OrderListOwner>();
  return { rows: rows.results.slice(0,pageSize),page,pageSize,total,totalPages,hasMore: rows.results.length>pageSize,owners: owners.results };
}
