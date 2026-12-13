import type { AppDatabase } from "@/db/driver";
import type { ReminderOrderGroup } from "@/lib/dashboard-contracts";

// The generated creation event shares the order timestamp. Keep a user's
// own note with the same title, and leave the full history untouched.
export const creationEventSql = `(g.created_at=o.created_at AND g.title='订单已创建'
  AND COALESCE(g.details,'') LIKE '已从项目模板 V% 建立订单独立副本。')`;

export const latestFollowUpSql = `
  SELECT g.title,g.progress_date,g.created_at,g.id FROM order_progress g
  WHERE g.order_id=o.id AND NOT ${creationEventSql}
  ORDER BY g.progress_date DESC,g.created_at DESC,g.id DESC LIMIT 1`;

export const businessDayCte = "business_day AS (SELECT COALESCE(?::date, CURRENT_DATE) AS today)";

type GroupRow = ReminderOrderGroup & { total_orders: number; total_reminders: number };

// Pagination selects orders first, so a busy order cannot fill an entire page
// or have its reminders split across multiple order cards.
export async function readReminderOrderGroups(
  db: AppDatabase,
  sources: string,
  values: unknown[],
  dateFilter: string,
  page: number,
  pageSize: number,
  desktopPreview = false,
  day: string | null = null,
) {
  const size = Math.min(pageSize, 10);
  const sorting = desktopPreview ? "earliest_due,order_no" : "primary_due NULLS LAST,earliest_due,order_no";
  const result = await db.prepare(`
    WITH ${businessDayCte},
    scoped AS MATERIALIZED (
      SELECT * FROM (${sources}) reminder_sources WHERE ${dateFilter}
    ), grouped AS (
      SELECT order_no,MIN(project_name) AS project_name,MIN(main_applicant) AS main_applicant,
        COUNT(*)::int AS reminder_count,
        MIN(due_date) FILTER (WHERE reminder_type NOT IN ('FOLLOW_UP','TASK')) AS primary_due,
        MIN(due_date) AS earliest_due
      FROM scoped GROUP BY order_no
    ), page AS (
      SELECT *,COUNT(*) OVER()::int AS total_orders,SUM(reminder_count) OVER()::int AS total_reminders
      FROM grouped ORDER BY ${sorting}
      LIMIT ? OFFSET ?
    )
    SELECT page.*
      ${desktopPreview ? ",u.display_name AS owner_name,o.version AS order_version,g.title AS latest_follow_up,g.progress_date AS latest_follow_up_date" : ""},
      (SELECT jsonb_agg(to_jsonb(scoped) ORDER BY
      CASE WHEN reminder_type IN ('FOLLOW_UP','TASK') THEN 1 ELSE 0 END,
      due_date,reminder_type,source_id) FROM scoped WHERE scoped.order_no=page.order_no) AS reminders
    FROM page
    ${desktopPreview ? `JOIN orders o ON o.order_no=page.order_no
      JOIN users u ON u.id=o.owner_user_id
      LEFT JOIN LATERAL (${latestFollowUpSql}) g ON TRUE` : ""}
    ORDER BY ${sorting.split(",").map((part) => "page." + part).join(",")}
  `).bind(day, ...values, size + 1, (page - 1) * size).all<GroupRow>();
  return {
    groups: result.results.slice(0, size).map(({ order_no, project_name, main_applicant, reminder_count, reminders, owner_name, order_version, latest_follow_up, latest_follow_up_date }) => ({
      order_no, project_name, main_applicant, reminder_count, reminders,
      ...(desktopPreview ? { owner_name, order_version, latest_follow_up, latest_follow_up_date } : {}),
    })),
    totalOrders: Number(result.results[0]?.total_orders ?? 0),
    totalItems: Number(result.results[0]?.total_reminders ?? 0),
    pagination: { page, pageSize: size, hasMore: result.results.length > size },
  };
}
