"use client";

import Link from "next/link";
import { Suspense } from "react";
import { ChevronRight, MessageCircle, UserRound } from "lucide-react";
import { MobileMessage, MobilePermission } from "@/components/mobile/mobile-states";
import { MobileShell } from "@/components/mobile/mobile-shell";
import { DashboardReminders } from "@/components/dashboard-reminders";
import { usePermissions } from "@/lib/use-permissions";
import { useDashboardData, useDashboardRange } from "@/lib/use-dashboard-data";
import { orderDetailHref } from "@/lib/order-navigation";
import { formatMoney } from "@/lib/amount";

function MobileHomeContent() {
  const can = usePermissions();
  const { range, selectRange } = useDashboardRange();
  const canReadDashboard = can("dashboard.read");
  const { data, summary, loading, error, refresh, retry, loadMore } =
    useDashboardData(range, "mobile", canReadDashboard);
  const today = data?.reminderCounts?.todayKey;
  const date = today ? new Intl.DateTimeFormat("zh-CN", {
    month: "long", day: "numeric", weekday: "short", timeZone: "UTC",
  }).format(new Date(today)).replace("周", " · 周") : "办理日程";

  return (
    <MobileShell title="工作台" subtitle={date}
      action={<Link href="/m/me" aria-label="我的账户" className="ios-round ios-avatar"><UserRound size={20} /></Link>}>
      {!canReadDashboard ? <MobilePermission /> : (
        <>
          <DashboardReminders data={data} range={range} loading={loading} error={error}
            onRangeChange={selectRange} onLoadMore={loadMore} onRetry={retry} onRefresh={refresh} />
          {summary?.access.orders && can("orders.read") && (
            <section>
              <div className="ios-section-head">
                <h2>最近跟进</h2>
                <Link href="/m/orders">查看订单 <ChevronRight size={13} /></Link>
              </div>
              <div className="ios-group">
                {summary.recentFollowUps?.length ? summary.recentFollowUps.map((entry) => (
                  <Link key={entry.order_no} className="ios-row"
                    href={`${orderDetailHref(entry.order_no, "workflow", "mobile")}&from=dashboard&range=${range}`}>
                    <span className="ios-icon-tile"><MessageCircle size={15} /></span>
                    <div className="ios-row-body">
                      <strong className="truncate">{entry.main_applicant || entry.order_no}</strong>
                      <p className="truncate">{entry.title}</p>
                    </div>
                    <time className="ios-helper" dateTime={entry.progress_date}>{entry.progress_date.slice(5)}</time>
                    <ChevronRight size={13} className="ios-chev" />
                  </Link>
                )) : <p className="ios-empty">暂无跟进记录</p>}
              </div>
            </section>
          )}
          {summary && (summary.access.orders || summary.access.finance) && (
            <details className="mt-4 px-1 text-xs text-muted-foreground">
              <summary className="w-fit cursor-pointer py-3">订单概况</summary>
              <div className="space-y-2 pb-2">
                {summary.access.orders && <p>在办订单：{summary.activeOrders}</p>}
                {summary.access.finance && <>
                  <p>待收款：折合 {formatMoney("USD", summary.receivableMinor)}</p>
                  <p>待付款：折合 {formatMoney("USD", summary.payableMinor)}</p>
                </>}
              </div>
            </details>
          )}
        </>
      )}
    </MobileShell>
  );
}

export default function MobileHome() {
  return <Suspense fallback={<MobileShell title="工作台"><MobileMessage>正在读取提醒…</MobileMessage></MobileShell>}><MobileHomeContent /></Suspense>;
}
