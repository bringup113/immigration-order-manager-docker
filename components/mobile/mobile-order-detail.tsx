"use client";
/* eslint-disable react-hooks/set-state-in-effect -- Route changes reset the cancellable detail request and browser back target. */

import Link from "next/link";
import type { CashFilter } from "@/lib/cash-refund";
import { useEffect, useState } from "react";
import { MobileMessage, MobilePermission } from "@/components/mobile/mobile-states";
import { MobileShell } from "@/components/mobile/mobile-shell";
import { MobileWorkflowSection } from "@/components/mobile/mobile-workflow-section";
import { MobileFinanceSection } from "@/components/mobile/mobile-finance-section";
import { MobileMaterials } from "@/components/mobile/mobile-materials";
import { useCurrentUser } from "@/components/current-user-provider";
import type { OrderDetailData } from "@/components/order-detail-types";
import type { Row } from "@/components/order-detail-ui";
import type { OrderDetailTab } from "@/lib/api-contracts";
import { fetchApiJson, isAbortError } from "@/lib/api-client";
import { orderDetailHref } from "@/lib/order-navigation";

const tabs: Array<{
  value: OrderDetailTab;
  label: string;
  shortLabel: string;
  permission: string;
}> = [
  { value: "workflow", label: "办理与跟进", shortLabel: "办理", permission: "orders.read" },
  { value: "finance", label: "订单收支", shortLabel: "收支", permission: "finance.read" },
  { value: "people", label: "申请人与材料", shortLabel: "申请材料", permission: "orders.read" },
  { value: "common", label: "合同与付款", shortLabel: "合同付款", permission: "materials.read" },
];

const statusLabel: Record<string, string> = {
  DRAFT: "草稿",
  ACTIVE: "办理中",
  PAUSED: "暂停",
  COMPLETED: "已完成",
  CANCELLED: "已取消",
  REFUNDED: "已退款",
};
function value(row: Row, key: string) {
  return String(row[key] ?? "");
}

function number(row: Row, key: string) {
  return Number(row[key] ?? 0);
}

export function MobileOrderDetail({
  orderNo,
  requestedTab,
  source,
  dashboardRange,
}: {
  orderNo: string;
  requestedTab: OrderDetailTab;
  source?: "search" | "dashboard";
  dashboardRange?: "overdue" | "today" | "week";
}) {
  const { user } = useCurrentUser();
  const can = (permission: string) =>
    user.permissions.includes("*") || user.permissions.includes(permission);
  const tab: OrderDetailTab =
    (requestedTab === "finance" && !can("finance.read")) ||
    (requestedTab === "common" && !can("materials.read"))
      ? "workflow"
      : requestedTab;
  const [data, setData] = useState<OrderDetailData | null>(null);
  const [dataSection, setDataSection] = useState<OrderDetailTab | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [historyPage, setHistoryPage] = useState(1);
  const [cashPage, setCashPage] = useState(1);
  const [cashDirection, setCashDirection] = useState<CashFilter>("");
  const [backHref, setBackHref] = useState(
    source === "search" ? "/m/search" : source === "dashboard" && dashboardRange ? `/m?range=${dashboardRange}` : source === "dashboard" ? "/m" : "/m/orders",
  );
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    if (source) return;
    const saved = sessionStorage.getItem("migra-mobile-order-scroll");
    if (!saved) return;
    try {
      const path = (JSON.parse(saved) as { path?: string }).path;
      if (path?.startsWith("/m/orders?") || path === "/m/orders") setBackHref(path);
    } catch {
      // Ignore stale browser state.
    }
  }, [source]);

  useEffect(() => {
    if (!can("orders.read")) return;
    const controller = new AbortController();
    const params = new URLSearchParams({
      section: tab,
      surface: "mobile",
      historyPage: String(historyPage),
      cashPage: String(cashPage),
      cashStatus: "active",
    });
    if (tab === "finance" && cashDirection) params.set("cashDirection", cashDirection);
    setLoading(true);
    setError("");
    fetchApiJson<OrderDetailData>(
      `/api/orders/${encodeURIComponent(orderNo)}?${params}`,
      { cache: "no-store", signal: controller.signal },
    )
      .then((result) => {
        setData(result);
        setDataSection(tab);
      })
      .catch((reason) => {
        if (!isAbortError(reason)) {
          setError(reason instanceof Error ? reason.message : "读取订单失败");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
    // The API independently checks permission and order scope.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderNo, tab, historyPage, cashPage, cashDirection, revision]);

  const order = data?.order;
  const sectionReady = Boolean(data && dataSection === tab);
  const mainApplicant = data?.applicants.find((item) => item.applicant_type === "MAIN");
  const showWorkflowActions = Boolean(sectionReady && tab === "workflow" && can("orders.write"));
  const showFinanceActions = Boolean(sectionReady && tab === "finance" && can("finance.write"));
  const hasBottomActions = showWorkflowActions || showFinanceActions;
  const visibleTabs = tabs.filter((item) => can(item.permission));

  const mobileTabHref = (nextTab: OrderDetailTab) => {
    const target = orderDetailHref(orderNo, nextTab, "mobile");
    if (!source) return target;
    const context = new URLSearchParams({ from: source });
    if (source === "dashboard" && dashboardRange) context.set("range", dashboardRange);
    return `${target}${target.includes("?") ? "&" : "?"}${context}`;
  };

  return (
    <MobileShell title={source === "dashboard" ? "工作台" : source === "search" ? "搜索" : "订单"}
      backHref={backHref} hideNavigation action={<span className="ios-serial truncate">{orderNo}</span>}>
      {!can("orders.read") ? (
        <MobilePermission />
      ) : (
        <div className="-mx-4">
          {error && !data && (
            <div className="p-4">
              <MobileMessage tone="error">
                {error}{" "}
                <button
                  onClick={() => setRevision((current) => current + 1)}
                  className="ml-2 font-semibold underline"
                >
                  重试
                </button>
              </MobileMessage>
            </div>
          )}
          {loading && !data && (
            <div className="p-4">
              <MobileMessage>正在读取订单…</MobileMessage>
            </div>
          )}
          {order && (
            <>
              <section className="ios-detail-heading">
                <div className="ios-between">
                  <h2 className="truncate">{value(mainApplicant ?? {}, "name") || "未填写主申请人"}</h2>
                  <span className={`ios-tag ${order.status === "ACTIVE" ? "ios-blue" : ""}`}>
                    {statusLabel[value(order, "status")] || value(order, "status")}
                  </span>
                </div>
                <p className="truncate">
                  {value(order, "project_name_snapshot")}{order.multiple_owners && ` · ${value(order, "owner_name")}`}
                </p>
              </section>
              <div className="ios-tabs-wrap sticky z-10">
                <nav aria-label="订单详情模块" className="ios-segment">
                  {visibleTabs.map((item) => (
                    <Link
                      key={item.value}
                      href={mobileTabHref(item.value)}
                      aria-label={item.label}
                      aria-current={tab === item.value ? "page" : undefined}
                    >
                      {item.shortLabel}
                    </Link>
                  ))}
                </nav>
              </div>
              <div className={`px-4 ${hasBottomActions ? "pb-[calc(90px+env(safe-area-inset-bottom))]" : "pb-5"}`}>
                {error && (
                  <MobileMessage tone="error">
                    {error}{" "}
                    <button
                      onClick={() => setRevision((current) => current + 1)}
                      className="ml-2 font-semibold underline"
                    >
                      重试
                    </button>
                  </MobileMessage>
                )}
                {loading && sectionReady && (
                  <p role="status" className="sr-only">
                    正在更新模块…
                  </p>
                )}
                {loading && !sectionReady && <MobileMessage>正在读取当前模块…</MobileMessage>}

                {!error && sectionReady && data && tab === "workflow" && (
                  <MobileWorkflowSection
                    orderNo={orderNo}
                    data={data}
                    page={historyPage}
                    onPage={setHistoryPage}
                    canWrite={showWorkflowActions}
                    canReadTasks={can("tasks.read")}
                    readPending={loading}
                    onReload={() => {
                      setHistoryPage(1);
                      setRevision((current) => current + 1);
                    }}
                  />
                )}

                {!error && sectionReady && data && tab === "finance" && can("finance.read") && (
                  <MobileFinanceSection
                    data={data} orderNo={orderNo} canWrite={can("finance.write")} readPending={loading}
                    direction={cashDirection} page={cashPage} onPage={setCashPage}
                    onFilter={(direction) => { setCashPage(1); setCashDirection(direction); }}
                    onReload={() => { setCashPage(1); setRevision((current) => current + 1); }}
                  />
                )}

                {!error && sectionReady && data && tab === "people" &&
                  (can("materials.read") ? (
                    <MobileMaterials
                      orderNo={orderNo}
                      version={number(order, "version")}
                      applicants={data.applicants}
                      materials={data.materials}
                      files={data.materialFiles}
                      canWrite={can("materials.write")}
                      canMrz={can("applicants.mrz")}
                      readPending={loading || Boolean(error)}
                      onReload={() => setRevision((current) => current + 1)}
                    />
                  ) : (
                    <section className="overflow-hidden rounded-2xl bg-white">
                      {data.applicants.map((applicant) => (
                        <div key={value(applicant, "id")} className="border-t border-slate-100 px-4 py-4 first:border-0">
                          <p className="font-semibold">{value(applicant, "name")}</p>
                          <p className="mt-2 text-xs text-slate-500">当前账号无材料查看权限。</p>
                        </div>
                      ))}
                    </section>
                  ))}

                {!error && sectionReady && data && tab === "common" && can("materials.read") && (
                  <MobileMaterials
                    orderNo={orderNo}
                    version={number(order, "version")}
                    applicants={data.applicants}
                    materials={data.materials}
                    files={data.materialFiles}
                    canWrite={can("materials.write")}
                    canMrz={false}
                    readPending={loading || Boolean(error)}
                    onReload={() => setRevision((current) => current + 1)}
                    common
                  />
                )}
              </div>
            </>
          )}
        </div>
      )}
    </MobileShell>
  );
}
