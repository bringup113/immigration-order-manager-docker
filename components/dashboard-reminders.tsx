"use client";

import Link from "next/link";
import { CalendarDays, Check, ChevronRight, MessageCircle } from "lucide-react";
import type { Dashboard, DashboardReminder, ReminderOrderGroup, ReminderType } from "@/lib/dashboard-contracts";
import type { ReminderRange } from "@/lib/dashboard-query";
import { orderDetailHref } from "@/lib/order-navigation";

const appearances = {
  STEP: { icon: CalendarDays, label: "当前流程" },
  FOLLOW_UP: { icon: MessageCircle, label: "待跟进" },
  TASK: { icon: Check, label: "订单待办" },
} satisfies Record<ReminderType, { icon: typeof CalendarDays; label: string }>;

export function dueLabel(dueDate: string, todayKey: string) {
  if (!todayKey) return dueDate;
  const days = Math.round((Date.parse(`${dueDate}T00:00:00Z`) - Date.parse(`${todayKey}T00:00:00Z`)) / 86400000);
  if (days < 0) return `已逾期 ${-days} 天 · ${dueDate}`;
  if (days === 0) return "今天到期";
  return `${days} 天后到期 · ${dueDate}`;
}

function OrderReminderCard({ group, todayKey, range }: {
  group: ReminderOrderGroup;
  todayKey: string;
  range: ReminderRange;
}) {
  const steps = group.reminders.filter((item) => item.reminder_type === "STEP");
  const others = group.reminders.filter((item) => item.reminder_type !== "STEP");
  const sourceParams = new URLSearchParams({ from: "dashboard" });
  sourceParams.set("range", range);

  function row(item: DashboardReminder) {
    const { icon: Icon, label } = appearances[item.reminder_type];
    const due = dueLabel(item.due_date, todayKey);
    const tone = range === "overdue" ? "ios-red" : range === "today" ? "ios-amber" : "ios-blue";
    return (
      <Link className="ios-row" key={`${item.reminder_type}:${item.source_id}`}
        href={`${orderDetailHref(item.order_no, item.target_tab, "mobile")}&${sourceParams}`}>
        <span className={`ios-icon-tile ${range === "overdue" ? "ios-reminder" : ""}`}><Icon size={16} /></span>
        <div className="ios-row-body">
          <strong>{item.title}</strong>
          <p>{label}</p>
        </div>
        <time className={`ios-tag ${tone}`} dateTime={item.due_date} title={due}>
          {due.split(" · ")[0]}
        </time>
        <ChevronRight className="ios-chev" size={13} />
      </Link>
    );
  }

  return (
    <article aria-label={`${group.main_applicant || group.order_no}的提醒`} className="ios-task-cluster">
      <div className="ios-task-order">
        <strong>{group.main_applicant || group.order_no}</strong>
        <span>{group.project_name}</span>
      </div>
      {steps.map(row)}
      {others.length > 1 ? (
        <details>
          <summary className="cursor-pointer px-3 py-3 text-xs text-muted-foreground">
            跟进与手动待办 · {others.length} 项
          </summary>
          {others.map(row)}
        </details>
      ) : others.map(row)}
    </article>
  );
}

type Props = {
  data: Dashboard | null;
  range: ReminderRange;
  loading: boolean;
  error: string;
  onRangeChange: (range: ReminderRange) => void;
  onLoadMore: () => void;
  onRetry: () => void;
  onRefresh: () => void;
};

export function DashboardReminders({ data, range, loading, error, onRangeChange, onLoadMore, onRetry, onRefresh }: Props) {
  const groups = data?.reminderGroups ?? [];
  const title = range === "overdue" ? "逾期提醒" : range === "week" ? "未来 7 天" : "今天要处理";
  return (
    <section id="reminders" aria-label="订单提醒">
      <div className="ios-hero">
        <div className="ios-hero-top">
          <h2>办理提醒</h2>
          <button aria-label="刷新提醒" title="刷新提醒" disabled={loading} onClick={onRefresh} className="ios-hero-symbol">
            <CalendarDays size={18} />
          </button>
        </div>
        <div className="ios-metrics" aria-label="提醒日期范围">
          {([["overdue", "逾期"], ["today", "今天"], ["week", "未来 7 天"]] as const).map(([key, label]) => {
            const count = data?.reminderCounts?.[key] ?? "—";
            return (
              <button key={key} type="button" onClick={() => onRangeChange(key)}
                aria-label={`${label} ${count}`} aria-pressed={range === key}
                className={`ios-metric ${key === "overdue" && count ? "ios-warn" : ""}`}>
                <strong>{count}</strong>
                <small>{label}</small>
              </button>
            );
          })}
        </div>
      </div>
      <div className="ios-section-head">
        <h2>{title}</h2>
        {data && <span>{data.reminderOrderTotal ?? 0} 个订单 · {data.reminderItemTotal ?? 0} 项</span>}
      </div>
      {error && <p role="alert" className="mb-3 rounded-xl bg-rose-50 px-3 text-sm text-rose-800">
        {error} <button type="button" onClick={onRetry} className="ml-2 min-h-11 underline">重试</button>
      </p>}
      {!data && loading ? <p role="status" className="ios-empty">正在读取提醒…</p> : data && (
        <div className="ios-group" aria-busy={loading}>
          {groups.length ? groups.map((group) => (
            <OrderReminderCard key={`${range}:${group.order_no}`} group={group}
              todayKey={data.reminderCounts?.todayKey ?? ""} range={range} />
          )) : <p className="ios-empty">这段时间暂无提醒</p>}
        </div>
      )}
      {data?.reminderPagination?.hasMore && (
        <button type="button" disabled={loading || !!error} onClick={onLoadMore}
          className="mt-2 min-h-11 w-full text-xs font-semibold text-primary disabled:opacity-50">
          {loading ? "正在加载…" : "继续查看提醒"}
        </button>
      )}
    </section>
  );
}
