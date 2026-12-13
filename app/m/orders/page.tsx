"use client";

import Link from "next/link";
import { Suspense, useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Search, ChevronRight, ListFilter } from "lucide-react";
import { MobileMessage, MobilePermission } from "@/components/mobile/mobile-states";
import { MobileShell } from "@/components/mobile/mobile-shell";
import type { OrderListRow } from "@/lib/api-contracts";
import { orderDetailHref } from "@/lib/order-navigation";
import { DEFAULT_ORDER_SORT, orderSortOptions } from "@/lib/order-sort";
import { useApiPage } from "@/lib/use-api";
import { usePermissions } from "@/lib/use-permissions";

const statusLabel: Record<string, string> = {
  DRAFT: "草稿", ACTIVE: "办理中", PAUSED: "暂停", COMPLETED: "已完成", CANCELLED: "已取消", REFUNDED: "已退款",
};

function MobileOrdersContent() {
  const router = useRouter();
  const params = useSearchParams();
  const can = usePermissions();
  const canReadOrders = can("orders.read");
  const q = params.get("q") || "";
  const requestedPage = Number(params.get("page") || 1);
  const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? Math.min(requestedPage, 100000) : 1;
  const requestedSort = params.get("sort") || DEFAULT_ORDER_SORT;
  const sort = orderSortOptions.some((option) => option.value === requestedSort) ? requestedSort : DEFAULT_ORDER_SORT;
  const requestedStatus = params.get("status") || "";
  const status = requestedStatus in statusLabel ? requestedStatus : "";
  const projectId = params.get("projectId") || "";
  const agentId = params.get("agentId") || "";
  const relatedLabel = (params.get("relatedLabel") || "").slice(0, 120);
  const restored = useRef("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const query = new URLSearchParams({ page: String(page), pageSize: "10", q, sort, surface: "mobile" });
  if (status) query.set("status", status);
  if (projectId) query.set("projectId", projectId);
  if (agentId) query.set("agentId", agentId);
  const { rows, loading, error, total, totalPages, hasMore, reload } = useApiPage<OrderListRow>(`orders?${query}`, canReadOrders);
  const currentPath = `/m/orders${params.size ? `?${params}` : ""}`;

  useEffect(() => {
    if (loading || restored.current === currentPath) return;
    restored.current = currentPath;
    const saved = sessionStorage.getItem("migra-mobile-order-scroll");
    if (!saved) return;
    try {
      const value = JSON.parse(saved) as { path: string; top: number };
      if (value.path === currentPath && Number.isFinite(value.top)) requestAnimationFrame(() => window.scrollTo(0, value.top));
    } catch { /* Old browser storage is not navigation state. */ }
  }, [currentPath, loading]);

  function navigate(patch: Record<string, string>) {
    const next = new URLSearchParams(params.toString());
    Object.entries(patch).forEach(([key, value]) => {
      if (value) next.set(key, value);
      else next.delete(key);
    });
    sessionStorage.removeItem("migra-mobile-order-scroll");
    router.push(`/m/orders?${next}`, { scroll: true });
  }

  const subtitle = sort === "created_desc" ? "按创建日期浏览"
    : sort === "updated_desc" ? "按更新日期浏览" : "按签约日期浏览";
  return <MobileShell title="订单" subtitle={subtitle}>
    {!canReadOrders ? <MobilePermission /> : <div>
      {(projectId || agentId) && <div className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-accent px-4 py-3 text-sm text-accent-foreground">
        <span className="min-w-0 truncate">关联订单{relatedLabel ? ` · ${relatedLabel}` : ""}</span>
        <button type="button" onClick={() => navigate({ projectId: "", agentId: "", relatedLabel: "", page: "1" })}
          className="min-h-11 shrink-0 px-2 text-xs font-semibold text-primary">清除</button>
      </div>}
      <OrderSearchForm key={q} initialQuery={q} onSubmit={(value) => navigate({ q: value, page: "1" })} />
      <div className="ios-list-controls">
        <p className="text-xs text-muted-foreground">{loading ? "正在更新…" : `${total} 个订单`}</p>
        <button type="button" aria-expanded={filtersOpen} className="ios-text-button" onClick={() => setFiltersOpen((open) => !open)}>
          <ListFilter size={15} /> 筛选与排序
        </button>
      </div>
      {filtersOpen && <div className="mb-3 space-y-2">
        <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label="订单状态筛选">
          {([["", "全部"], ["ACTIVE", "办理中"], ["PAUSED", "暂停"], ["DRAFT", "草稿"], ["COMPLETED", "已完成"]] as const).map(([value, label]) =>
            <button key={value} type="button" onClick={() => navigate({ status: value, page: "1" })} aria-pressed={status === value}
              className="min-h-10 shrink-0 rounded-full bg-white px-3 text-xs font-semibold text-slate-600 aria-pressed:bg-primary aria-pressed:text-white">{label}</button>)}
        </div>
        <select aria-label="订单排序" value={sort} onChange={(event) => navigate({ sort: event.target.value, page: "1" })} className="rounded-xl border border-border bg-white px-2 py-2 text-xs">
          {orderSortOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
      </div>}
      {error && <MobileMessage tone="error">{error} <button onClick={() => void reload()} className="ml-2 font-semibold underline">重试</button></MobileMessage>}
      {loading && rows.length === 0 && <MobileMessage>正在读取订单…</MobileMessage>}
      {!loading && !error && rows.length === 0 && <MobileMessage>没有符合条件的订单。</MobileMessage>}
      {!loading && !error && rows.length > 0 && <div className="ios-orders">
        {rows.map((order) => {
          return (
            <Link key={order.id} className="ios-order-row" href={orderDetailHref(order.order_no, undefined, "mobile")}
              onClick={() => sessionStorage.setItem("migra-mobile-order-scroll", JSON.stringify({ path: currentPath, top: window.scrollY }))}>
              <div className="ios-order-head">
                <div>
                  <strong className="block truncate">{order.main_applicant || "未填写主申请人"}</strong>
                  <p className="truncate">{order.project_name} · {order.order_no}</p>
                </div>
                <span className={`ios-tag ${order.status === "ACTIVE" ? "ios-blue" : ""}`}>
                  {statusLabel[order.status] || order.status}
                </span>
              </div>
              <div className="ios-order-body">
                <div className="ios-step-line">
                  <span className="truncate">{order.current_step || (Number(order.total_steps) ? "办理步骤已完成" : "尚未设置流程")}</span>
                  <time dateTime={order.current_step_due_date || undefined}>
                    {order.current_step_due_date && `预计 ${order.current_step_due_date.slice(5)}`}
                    <ChevronRight size={13} className="ios-chev" />
                  </time>
                </div>
                {order.latest_follow_up && (
                  <p className="ios-follow truncate" title={order.latest_follow_up}>
                    {order.latest_follow_up_date && `${order.latest_follow_up_date.slice(5)} · `}{order.latest_follow_up}
                  </p>
                )}
                {can("finance.read") && (order.receivable_settled || order.payable_settled) && (
                  <div className="ios-tags">
                    {order.receivable_settled && <span className="ios-tag ios-green">收款 已结清</span>}
                    {order.payable_settled && <span className="ios-tag ios-green">付款 已结清</span>}
                  </div>
                )}
              </div>
            </Link>
          );
        })}
      </div>}
      {totalPages > 1 && <div className="mt-3 flex items-center justify-between gap-3 pb-2">
        <button disabled={loading || page <= 1} onClick={() => navigate({ page: String(page - 1) })} className="min-h-11 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm disabled:opacity-40">上一页</button>
        <span className="text-xs text-slate-500">{page} / {totalPages}</span>
        <button disabled={loading || !hasMore} onClick={() => navigate({ page: String(page + 1) })} className="min-h-11 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm disabled:opacity-40">下一页</button>
      </div>}
    </div>}
  </MobileShell>;
}

function OrderSearchForm({ initialQuery, onSubmit }: { initialQuery: string; onSubmit: (query: string) => void }) {
  const [draft, setDraft] = useState(initialQuery);
  function submit(event: FormEvent) { event.preventDefault(); onSubmit(draft.trim()); }
  return <form onSubmit={submit} className="ios-searchbar">
    <button type="submit" aria-label="搜索" className="grid min-h-10 w-6 place-items-center"><Search size={17} /></button>
    <input type="search" aria-label="搜索订单" enterKeyHint="search" value={draft}
      onChange={(event) => {
        setDraft(event.target.value);
        if (!event.target.value && initialQuery) onSubmit("");
      }}
      placeholder="姓名、项目或订单号" />
  </form>;
}

export default function MobileOrdersPage() {
  return <Suspense fallback={<MobileShell title="订单"><MobileMessage>正在读取订单…</MobileMessage></MobileShell>}><MobileOrdersContent /></Suspense>;
}
