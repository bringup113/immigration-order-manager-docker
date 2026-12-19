import type { ChatGPTUser } from "@/app/chatgpt-auth";
import type { AppDatabase } from "@/db/driver";
import { hasPermission } from "@/lib/docker-auth";
import { isCalendarDate } from "@/lib/calendar-date";
import { canAccessAllOrders, multipleOwnersSql, orderScopeFilter } from "@/lib/order-access";
import { businessDayCte, latestFollowUpSql, readReminderOrderGroups } from "@/lib/dashboard-reminder-groups";

export type ReminderRange = "all" | "priority" | "overdue" | "today" | "week";

export async function readDashboard(
  db: AppDatabase,
  user: ChatGPTUser,
  reminderRange?: ReminderRange,
  reminderPage = 1,
  reminderPageSize = 30,
  mobileSurface = false,
  includeSummary = true,
  groupByOrder = false,
  mine = false,
  deviceDay: string | null = null,
) {
  const day = deviceDay && isCalendarDate(deviceDay) && !deviceDay.startsWith("0000") ? deviceDay : null;
  const sevenDays = "(SELECT today FROM business_day) + 7";
  const orderScope = orderScopeFilter(user, "o");
  const canReadOrders = hasPermission(user, "orders.read");
  const canReadFinance = hasPermission(user, "finance.read");
  const canReadMaterials = hasPermission(user, "materials.read");
  const canReadTasks = hasPermission(user, "tasks.read");
  const reminderScope = mine && !mobileSurface ? {
    sql: `(${orderScope.sql}) AND o.owner_user_id=?`,
    values: [...orderScope.values, user.id],
  } : orderScope;
  const reminderScopeValues = Array.from({ length: 3 }, () => reminderScope.values).flat();
  const reminderSources = `SELECT '办理流程' AS source,'STEP' AS reminder_type,'workflow' AS target_tab,s.id AS source_id,s.due_date,o.order_no,s.name AS title,o.project_name_snapshot AS project_name,
        (SELECT a.name FROM order_applicants a WHERE a.order_id=o.id AND a.applicant_type='MAIN' ORDER BY a.sequence LIMIT 1) AS main_applicant
        FROM order_steps s JOIN orders o ON o.id=s.order_id WHERE ${canReadOrders} AND ${reminderScope.sql} AND s.due_date IS NOT NULL AND s.status='IN_PROGRESS' AND o.status='ACTIVE' AND s.due_date<=${sevenDays}
      UNION ALL SELECT '待跟进','FOLLOW_UP','workflow',g.id,g.follow_up_date,o.order_no,COALESCE(NULLIF(g.next_action,''),g.title),o.project_name_snapshot,
        (SELECT a.name FROM order_applicants a WHERE a.order_id=o.id AND a.applicant_type='MAIN' ORDER BY a.sequence LIMIT 1)
        FROM order_progress g JOIN orders o ON o.id=g.order_id WHERE ${canReadOrders} AND ${reminderScope.sql} AND g.follow_up_date IS NOT NULL AND g.follow_up_done=0 AND o.status='ACTIVE' AND g.follow_up_date<=${sevenDays}
      UNION ALL SELECT '订单待办','TASK','workflow',t.id,t.due_date,o.order_no,t.title,o.project_name_snapshot,
        (SELECT a.name FROM order_applicants a WHERE a.order_id=o.id AND a.applicant_type='MAIN' ORDER BY a.sequence LIMIT 1)
        FROM order_tasks t JOIN orders o ON o.id=t.order_id WHERE ${canReadTasks} AND ${reminderScope.sql} AND t.status='OPEN' AND o.status='ACTIVE' AND t.due_date<=${sevenDays}`;
  const reminderDateFilter = reminderRange === "overdue" ? "due_date<(SELECT today FROM business_day)"
    : reminderRange === "today" ? "due_date=(SELECT today FROM business_day)"
    : reminderRange === "week" ? "due_date>(SELECT today FROM business_day) AND due_date<=(SELECT today FROM business_day)+7"
    : reminderRange === "priority" ? "due_date<=(SELECT today FROM business_day)" : "TRUE";
  const [orders, outstanding, balance, reminders, reminderCounts, trend, groupedReminders, recentFollowUps] =
    await Promise.all([
      canReadOrders && includeSummary
        ? db
            .prepare(
              `SELECT COUNT(*) AS total,
                COUNT(*) FILTER (WHERE o.status IN ('ACTIVE','PAUSED')) AS active,
                COUNT(*) FILTER (WHERE o.status IN ('ACTIVE','PAUSED','COMPLETED')) AS effective
              FROM orders o WHERE ${orderScope.sql}`,
            )
            .bind(...orderScope.values)
            .first()
        : Promise.resolve(null),
      canReadFinance && includeSummary
        ? db
            .prepare(
              `WITH plans AS MATERIALIZED (
      SELECT op.id,op.plan_type,op.planned_amount_minor,op.planned_base_minor FROM order_plans op JOIN orders o ON o.id=op.order_id
      WHERE o.status IN ('ACTIVE','PAUSED','COMPLETED') AND ${orderScope.sql}
    ), allocations AS (
      SELECT e.order_plan_id,e.direction,SUM(e.plan_amount_minor) AS total FROM order_cash_entries e JOIN plans p ON p.id=e.order_plan_id
      WHERE e.status='ACTIVE' GROUP BY e.order_plan_id,e.direction
    ), remaining AS (
      SELECT p.plan_type,p.planned_base_minor,ROUND(
        GREATEST(0,p.planned_amount_minor-COALESCE(a.total,0))::numeric
        * p.planned_base_minor / NULLIF(p.planned_amount_minor,0)
      ) AS base_minor
      FROM plans p LEFT JOIN allocations a ON a.order_plan_id=p.id AND a.direction=CASE p.plan_type WHEN 'RECEIVABLE' THEN 'RECEIPT' ELSE 'PAYMENT' END
    ) SELECT COALESCE(SUM(base_minor) FILTER(WHERE plan_type='RECEIVABLE'),0) AS receivable,
      COALESCE(SUM(base_minor) FILTER(WHERE plan_type='PAYABLE'),0) AS payable,
      COALESCE(SUM(CASE WHEN plan_type='RECEIVABLE' THEN planned_base_minor ELSE -planned_base_minor END),0) AS expected_profit
      FROM remaining`,
            )
            .bind(...orderScope.values)
            .first()
        : Promise.resolve(null),
      canReadFinance && !mobileSurface && includeSummary
        ? db
            .prepare(
              `SELECT COALESCE(SUM(e.base_amount_minor) FILTER (WHERE e.direction='RECEIPT'),0) AS receipts,
                COALESCE(SUM(e.base_amount_minor) FILTER (WHERE e.direction='PAYMENT'),0) AS payments
              FROM order_cash_entries e JOIN orders o ON o.id=e.order_id
              WHERE e.status='ACTIVE' AND ${orderScope.sql}`,
            )
            .bind(...orderScope.values)
            .first()
        : Promise.resolve(null),
      !groupByOrder ? db
        .prepare(
          `WITH ${businessDayCte} SELECT * FROM (${reminderSources}) scoped_reminders WHERE ${reminderDateFilter}
          ORDER BY due_date,reminder_type,order_no,source_id LIMIT ? OFFSET ?`,
        )
        .bind(day, ...reminderScopeValues, reminderPageSize + 1, (reminderPage - 1) * reminderPageSize)
        .all() : Promise.resolve({ results: [] }),
      reminderRange && reminderPage === 1
        ? db.prepare(`WITH ${businessDayCte} SELECT (SELECT today FROM business_day)::text AS today_key,
            ${!mobileSurface && canAccessAllOrders(user) ? multipleOwnersSql : "FALSE"} AS multiple_owners,
            COUNT(*) FILTER (WHERE due_date<(SELECT today FROM business_day)) AS overdue,
            COUNT(*) FILTER (WHERE due_date=(SELECT today FROM business_day)) AS today,
            COUNT(*) FILTER (WHERE due_date>(SELECT today FROM business_day) AND due_date<=(SELECT today FROM business_day)+7) AS week
            FROM (${reminderSources}) scoped_reminders`)
            .bind(day, ...reminderScopeValues).first()
        : Promise.resolve(null),
      canReadFinance && !mobileSurface && includeSummary
        ? db
            .prepare(
              `SELECT to_char(entry_date,'YYYY-MM') AS month,
      COALESCE(SUM(CASE WHEN direction='RECEIPT' THEN base_amount_minor ELSE 0 END),0) AS income_minor,
      COALESCE(SUM(CASE WHEN direction='PAYMENT' THEN base_amount_minor ELSE 0 END),0) AS expense_minor
      FROM order_cash_entries e JOIN orders o ON o.id=e.order_id WHERE e.status='ACTIVE' AND ${orderScope.sql} GROUP BY to_char(entry_date,'YYYY-MM') ORDER BY month DESC LIMIT 6`,
            )
            .bind(...orderScope.values)
            .all()
        : Promise.resolve({ results: [] }),
      groupByOrder
        ? readReminderOrderGroups(db, reminderSources, reminderScopeValues, reminderDateFilter, reminderPage, reminderPageSize, !mobileSurface && canReadOrders, day)
        : Promise.resolve(null),
      mobileSurface && includeSummary && canReadOrders
        ? db.prepare(`
            SELECT o.order_no,g.title,g.progress_date,
              (SELECT a.name FROM order_applicants a
               WHERE a.order_id=o.id AND a.applicant_type='MAIN' LIMIT 1) AS main_applicant
            FROM orders o
            JOIN LATERAL (${latestFollowUpSql}) g ON TRUE
            WHERE ${orderScope.sql}
            ORDER BY g.progress_date DESC,g.created_at DESC,g.id DESC LIMIT 2
          `).bind(...orderScope.values).all()
        : Promise.resolve(null),
    ]);

  // Refunds carry a negative base amount in the original direction.
  const receiptsMinor = Number(balance?.receipts ?? 0);
  const paymentsMinor = Number(balance?.payments ?? 0);
  const allowedReminders = reminders.results.filter((row) => {
    const type = String(row.reminder_type);
    if (type === "TASK") return canReadTasks;
    return canReadOrders;
  });

  return {
    ...(recentFollowUps ? { recentFollowUps: recentFollowUps.results } : {}),
    activeOrders: Number(orders?.active ?? 0),
    totalOrders: Number(orders?.total ?? 0),
    effectiveOrders: Number(orders?.effective ?? 0),
    expectedProfitMinor: Number(outstanding?.expected_profit ?? 0),
    receiptsMinor,
    paymentsMinor,
    receivableMinor: Math.round(Number(outstanding?.receivable ?? 0)),
    payableMinor: Math.round(Number(outstanding?.payable ?? 0)),
    balanceMinor: receiptsMinor - paymentsMinor,
    reminders: allowedReminders.slice(0, reminderPageSize),
    ...(groupedReminders ? {
      reminderGroups: groupedReminders.groups,
      reminderOrderTotal: groupedReminders.totalOrders,
      reminderItemTotal: groupedReminders.totalItems,
    } : {}),
    reminderPagination: groupedReminders?.pagination ?? {
      page: reminderPage,
      pageSize: reminderPageSize,
      hasMore: allowedReminders.length > reminderPageSize,
    },
    ...(reminderRange ? { reminderCounts: {
      multipleOwners: Boolean(reminderCounts?.multiple_owners),
      todayKey: String(reminderCounts?.today_key ?? ""),
      overdue: Number(reminderCounts?.overdue ?? 0),
      today: Number(reminderCounts?.today ?? 0),
      week: Number(reminderCounts?.week ?? 0),
    } } : {}),
    trend: trend.results.reverse(),
    access: {
      orders: canReadOrders,
      finance: canReadFinance,
      materials: canReadMaterials,
      tasks: canReadTasks,
      ordersWrite: hasPermission(user, "orders.write"),
    },
  };
}
