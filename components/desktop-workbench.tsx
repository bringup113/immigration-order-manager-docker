"use client";

import { localDateKey } from "@/lib/calendar-date";
import Link from "next/link";
import { AlertCircle, ArrowRight, CalendarDays, MessageSquarePlus, Plus } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { AppShell } from "@/components/app-shell";
import { dueLabel } from "@/components/dashboard-reminders";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useOrderMutation } from "@/hooks/use-order-mutation";
import { formatMoney } from "@/lib/amount";
import type { DashboardSummary, ReminderOrderGroup } from "@/lib/dashboard-contracts";
import type { ReminderRange } from "@/lib/dashboard-query";
import { orderDetailHref } from "@/lib/order-navigation";
import { useDashboardData, useDashboardRange } from "@/lib/use-dashboard-data";

const ranges = [
  ["priority", "优先处理"],
  ["overdue", "逾期"],
  ["today", "今天"],
  ["week", "未来 7 天"],
] as const satisfies readonly [ReminderRange, string][];

function setQueueParam(name: "mine" | "focus", value: string) {
  const url = new URL(window.location.href);
  if (name === "mine" && (url.searchParams.get(name) ?? "") !== value) {
    url.searchParams.delete("focus");
  }
  if (value) url.searchParams.set(name, value);
  else url.searchParams.delete(name);
  window.history.replaceState(null, "", url.pathname + url.search + url.hash);
}

function workHref(group: ReminderOrderGroup, returnUrl: string) {
  return orderDetailHref(group.order_no, "workflow") + "?returnTo=" + encodeURIComponent(returnUrl);
}

function DateBadge({ date, today }: { date: string; today: string }) {
  if (!date) return null;
  const late = Boolean(today && date < today);
  return <span className={`inline-flex w-fit rounded-full px-2 py-1 text-[11px] font-semibold ${late ? "bg-rose-50 text-rose-800" : date === today ? "bg-amber-50 text-amber-800" : "bg-accent text-accent-foreground"}`}>
    {dueLabel(date, today)}
  </span>;
}

function QuickFollowUp({ group, blocked, reload }: {
  group: ReminderOrderGroup;
  blocked: boolean;
  reload: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const mutation = useOrderMutation(group.order_no, Number(group.order_version), blocked, reload);

  return <>
    <Button variant="outline" disabled={mutation.disabled} onClick={() => {
      mutation.clearFeedback();
      setNote("");
      setOpen(true);
    }}><MessageSquarePlus size={16} /> 记录跟进</Button>
    {!open && mutation.notice && <p className="basis-full text-xs text-emerald-700" role="status">{mutation.notice}</p>}
    {!open && mutation.error && <p className="basis-full text-xs text-rose-700" role="alert">{mutation.error}</p>}
    {!open && mutation.uncertain && !blocked && <button type="button" className="text-xs text-primary underline" onClick={mutation.acknowledge}>已核对最新内容</button>}
    <Dialog open={open} onOpenChange={(next) => { if (!mutation.pending) setOpen(next); }}>
      <DialogContent showCloseButton={!mutation.pending}>
        <DialogHeader>
          <DialogTitle>记录跟进</DialogTitle>
          <DialogDescription>{group.main_applicant || group.order_no} · {group.project_name}</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={(event) => {
          event.preventDefault();
          if (note.trim()) void mutation.submit({ action: "progress", title: note.trim(), progressDate: localDateKey() }, {
            successMessage: "跟进已保存。",
            onSuccess: () => setOpen(false),
            onConflict: () => setOpen(false),
          });
        }}>
          <div className="space-y-2"><Label htmlFor="workbench-note">本次跟进内容</Label>
            <Textarea id="workbench-note" autoFocus required maxLength={200} value={note} onChange={(event) => setNote(event.target.value)} />
          </div>
          {mutation.error && <p role="alert" className="text-sm text-rose-700">{mutation.error}</p>}
          {mutation.uncertain && !blocked && <button type="button" className="text-xs text-primary underline" onClick={mutation.acknowledge}>已核对最新内容</button>}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={mutation.pending} onClick={() => setOpen(false)}>取消</Button>
            <Button type="submit" disabled={mutation.disabled || !note.trim()}>{mutation.pending ? "正在保存…" : "保存跟进"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  </>;
}

function FinanceSummary({ summary }: { summary: DashboardSummary }) {
  const peak = Math.max(1, ...summary.trend.flatMap((item) => [Math.abs(Number(item.income_minor)), Math.abs(Number(item.expense_minor))]));
  return <article className="panel p-4">
    <div className="flex items-center justify-between gap-2"><h2 className="section-title">收支概况</h2><span className="text-xs text-muted-foreground">USD</span></div>
    <dl className="mt-3 grid grid-cols-2 gap-2">
      {([["待收款", summary.receivableMinor], ["待付款", summary.payableMinor]] as const).map(([name, value]) => <div className="rounded-xl bg-muted p-3" key={name}>
        <dt className="text-xs text-muted-foreground">{name}</dt>
        <dd className="mt-1 text-sm font-semibold tabular-nums sm:text-base">{formatMoney("USD", value)}</dd>
      </div>)}
    </dl>
    <details className="mt-3 border-t border-border pt-3">
      <summary className="cursor-pointer text-xs font-semibold text-primary">近 6 个月收支趋势</summary>
      {summary.trend.length ? <div className="mt-3 grid gap-3">
        {summary.trend.map(({ month, income_minor, expense_minor }) => <div key={month} className="text-[11px] text-muted-foreground">
          <p>{month} · 净收 {formatMoney("USD", income_minor)} · 净付 {formatMoney("USD", expense_minor)}</p>
          <div className="mt-1 space-y-1" aria-hidden="true">
            {[income_minor, expense_minor].map((value, index) => (
              <div key={index}
                className={`h-1 rounded ${value < 0 ? "bg-rose-400" : index === 0 ? "bg-primary/70" : "bg-indigo-200"}`}
                style={{ width: (Math.abs(Number(value)) / peak) * 100 + "%" }} />
            ))}
          </div>
        </div>)}
      </div> : <p className="mt-2 text-xs text-muted-foreground">暂无实际收付款。</p>}
    </details>
  </article>;
}

export function DesktopWorkbench() {
  const params = useSearchParams();
  const { range, selectRange } = useDashboardRange("desktop");
  const mine = params.get("mine") === "1";
  const { data, summary, loading, error, retry, refresh, loadMore } = useDashboardData(range, "desktop", true, mine);
  const groups = data?.reminderGroups ?? [];
  const selected = groups.find((group) => group.order_no === params.get("focus")) ?? groups[0];
  const day = data?.reminderCounts?.todayKey ?? "";
  const counts = data?.reminderCounts;
  const showOwners = counts?.multipleOwners;
  const returnUrl = params.size ? "/?" + params.toString() : "/";
  const item = selected?.reminders.find((reminder) => reminder.reminder_type === "STEP") ?? selected?.reminders[0];

  return <AppShell>
    <PageHeader title="工作台" action={summary?.access.ordersWrite ? <Button asChild><Link href="/orders/new"><Plus size={16} /> 新建订单</Link></Button> : undefined} />
    <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(270px,29%)]">
      <section id="reminders" aria-label="订单提醒" className="panel min-w-0 scroll-mt-20 overflow-hidden" aria-busy={loading}>
        <div className="flex flex-wrap items-center justify-between gap-2 p-4 pb-3">
          <h2 className="section-title">办理队列</h2>
          {data && <p className="text-xs text-muted-foreground">涉及 {data.reminderOrderTotal ?? 0} 张订单，共 {data.reminderItemTotal ?? 0} 项提醒</p>}
          <div className="flex w-full flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1 rounded-xl bg-secondary p-1" aria-label="提醒日期范围">
              {ranges.map(([key, label]) => <button key={key} type="button" aria-pressed={range === key} onClick={() => selectRange(key)}
                className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-600 aria-pressed:bg-white aria-pressed:text-primary aria-pressed:shadow-sm">
                {label} <span className={key === "overdue" && counts?.overdue ? "text-rose-700" : "text-muted-foreground"}>{counts ? key === "priority" ? counts.overdue + counts.today : counts[key] : "—"}</span>
              </button>)}
            </div>
            {showOwners && <div className="flex gap-1 rounded-xl bg-secondary p-1" aria-label="负责人范围">
              {([["", "全部可见"], ["1", "我负责的"]] as const).map(([value, label]) => <button key={label} type="button"
                onClick={() => setQueueParam("mine", value)} aria-pressed={mine === Boolean(value)}
                className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-600 aria-pressed:bg-white aria-pressed:text-primary aria-pressed:shadow-sm">{label}</button>)}
            </div>}
          </div>
        </div>
        {error && <p className="border-t border-border p-4 text-sm text-rose-700" role="alert">{error} <button className="underline" onClick={retry}>重试</button></p>}
        {!data && loading && <p role="status" className="border-t border-border p-4 text-sm text-muted-foreground">正在读取提醒…</p>}
        {data && !groups.length && <p className="border-t border-border p-4 text-sm text-muted-foreground">当前范围内没有待处理事项。</p>}
        {groups.length > 0 && <div className="overflow-x-auto"><table className="w-full min-w-[600px] text-sm">
          <thead><tr className="table-head"><th>申请人 / 项目</th><th>当前事项</th><th>到期情况</th>{showOwners && <th>负责人</th>}<th><span className="sr-only">操作</span></th></tr></thead>
          <tbody>{groups.map((group) => {
            const step = group.reminders.find((row) => row.reminder_type === "STEP");
            const remaining = group.reminders.filter((row) => row.reminder_type !== "STEP");
            const due = step?.due_date ?? remaining[0]?.due_date ?? "";
            const overdueExtras = remaining.filter((row) => row.due_date < day).length;
            const Marker = day && due < day ? AlertCircle : CalendarDays;
            const active = selected?.order_no === group.order_no;
            const selectOrder = () => setQueueParam("focus", group.order_no);
            return <tr
              key={group.order_no}
              className="table-row queue-row cursor-pointer"
              data-selected={active}
              onClick={(event) => {
                if (event.target instanceof Element && event.target.closest("a, button, details")) return;
                selectOrder();
              }}
            >
              <td><button type="button" aria-pressed={active} onClick={selectOrder}
                className="flex items-center gap-2 text-left">
                <span className={`grid size-8 shrink-0 place-items-center rounded-xl ${day && due < day ? "bg-rose-100 text-rose-700" : "bg-accent text-primary"}`}><Marker size={16} /></span>
                <span><strong className="block">{group.main_applicant || group.order_no}</strong><span className="block text-xs text-muted-foreground">{group.project_name}</span></span>
              </button></td>
              <td>
                {step && <p className="font-medium">{step.title}</p>}
                {remaining.length > 0 && <details className="mt-0.5 text-xs">
                  <summary className="cursor-pointer font-medium text-primary">跟进与手动待办 · {remaining.length} 项
                    {overdueExtras > 0 && <span className="ml-2 text-rose-700">{overdueExtras} 项逾期</span>}
                  </summary>
                  <ul className="mt-1 space-y-1 text-muted-foreground">{remaining.map((row) => <li key={row.source_id}>
                    <Link href={workHref(group, returnUrl)} className="hover:underline">{row.title}</Link> · {row.due_date}
                  </li>)}</ul>
                </details>}
              </td>
              <td><DateBadge date={due} today={day} /></td>
              {showOwners && <td className="text-xs text-muted-foreground">{group.owner_name || "—"}</td>}
              <td><Link href={workHref(group, returnUrl)} className="inline-flex items-center gap-1 whitespace-nowrap text-xs font-semibold text-primary">打开办理 <ArrowRight size={13} /></Link></td>
            </tr>;
          })}</tbody>
        </table></div>}
        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-2 text-xs text-muted-foreground">
          <span>按到期时间排序</span>
          {data?.reminderPagination?.hasMore && <Button variant="outline" size="sm" type="button" disabled={loading || Boolean(error)} onClick={loadMore}>继续查看提醒</Button>}
          {summary?.access.orders && <Link href="/orders" className="inline-flex items-center gap-1 py-2 font-semibold text-primary">查看订单列表 <ArrowRight size={13} /></Link>}
        </footer>
      </section>

      <aside className="grid min-w-0 gap-3">
        {selected && <article data-reminder-preview className="panel space-y-3 p-4">
          <div className="flex items-center justify-between gap-2"><h2 className="section-title">订单速览</h2><span className="break-all text-xs text-muted-foreground">{selected.order_no}</span></div>
          <div className="mobile-focus rounded-xl border px-3 py-2.5">
            <p className="text-xs text-muted-foreground">{selected.project_name}</p>
            <p className="text-lg font-semibold">{selected.main_applicant || selected.order_no}</p>
            {showOwners && <p className="text-xs text-muted-foreground">{selected.owner_name}</p>}
          </div>
          {item && <div className="space-y-2 border-b border-border pb-3 text-sm">
            <div className="flex justify-between gap-3"><span className="shrink-0 text-muted-foreground">{item.source}</span><b className="text-right font-medium">{item.title}</b></div>
            <div className="flex justify-between gap-2"><span className="text-muted-foreground">到期</span><DateBadge today={day} date={item.due_date} /></div>
          </div>}
          {summary?.access.orders && <div>
            <p className="text-xs text-muted-foreground">最近跟进 {selected.latest_follow_up_date}</p>
            <p className="mt-1 break-words text-sm">{selected.latest_follow_up || "暂无跟进记录"}</p>
          </div>}
          <div className="flex flex-wrap gap-2">
            <Button asChild><Link href={workHref(selected, returnUrl)}>打开办理 <ArrowRight size={15} /></Link></Button>
            {summary?.access.ordersWrite && selected.order_version != null && <QuickFollowUp key={selected.order_no} group={selected} blocked={loading || Boolean(error)} reload={refresh} />}
          </div>
        </article>}
        {summary?.access.finance && <FinanceSummary summary={summary} />}
      </aside>
    </div>
  </AppShell>;
}
