"use client";

import { localDateKey } from "@/lib/calendar-date";
import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import type { Dashboard, DashboardSummary } from "@/lib/dashboard-contracts";
import type { ReminderRange } from "@/lib/dashboard-query";
import { fetchApiJson, isAbortError } from "@/lib/api-client";

export function dashboardRange(value: string | null): ReminderRange {
  return value === "overdue" || value === "week" ? value : "today";
}

export function useDashboardRange(surface: "mobile" | "desktop" = "mobile") {
  const params = useSearchParams();
  const configured = params.get("range");
  const defaultRange = surface === "desktop" ? "priority" : "today";
  const range = configured === null ? defaultRange : dashboardRange(configured);
  const selectRange = useCallback((nextRange: ReminderRange) => {
    const url = new URL(window.location.href);
    if (surface === "desktop" && nextRange !== range) url.searchParams.delete("focus");
    if (nextRange === defaultRange) url.searchParams.delete("range");
    else url.searchParams.set("range", nextRange);
    window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
  }, [defaultRange, range, surface]);
  return { range, selectRange };
}

export function useDashboardData(
  range: ReminderRange,
  surface: "mobile" | "desktop",
  enabled = true,
  mine = false,
) {
  const scopeKey = `${range}:${mine}`;
  const [paging, setPaging] = useState({ scopeKey, page: 1 });
  if (paging.scopeKey !== scopeKey) setPaging({ scopeKey, page: 1 });
  const page = paging.scopeKey === scopeKey ? paging.page : 1;
  const [revision, setRevision] = useState(0);
  const [summaryRevision, setSummaryRevision] = useState(0);
  const loadedSummaryRevision = useRef(-1);
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [result, setResult] = useState<{
    scopeKey: string;
    data: Dashboard;
  } | null>(null);
  const [error, setError] = useState("");
  const [settledKey, setSettledKey] = useState("");
  const requestKey = `${scopeKey}:${page}:${revision}:${summaryRevision}`;

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    const includeSummary = page === 1 && loadedSummaryRevision.current !== summaryRevision;
    const query = new URLSearchParams({
      range,
      page: String(page),
      pageSize: "5",
      surface,
      day: localDateKey(),
      view: "orders",
      summary: includeSummary ? "1" : "0",
    });
    if (mine) query.set("mine", "1");
    fetchApiJson<Dashboard>(`/api/data/dashboard?${query}`, { cache: "no-store", signal: controller.signal })
      .then((data) => {
        if (controller.signal.aborted) return;
        if (includeSummary) {
          loadedSummaryRevision.current = summaryRevision;
          setSummary({
            recentFollowUps: data.recentFollowUps,
            activeOrders: data.activeOrders,
            totalOrders: data.totalOrders,
            effectiveOrders: data.effectiveOrders,
            expectedProfitMinor: data.expectedProfitMinor,
            receiptsMinor: data.receiptsMinor,
            paymentsMinor: data.paymentsMinor,
            receivableMinor: data.receivableMinor,
            payableMinor: data.payableMinor,
            balanceMinor: data.balanceMinor,
            trend: data.trend,
            access: data.access,
          });
        }
        setResult((current) => {
          if (page === 1 || !current || current.scopeKey !== scopeKey) return { scopeKey, data };
          const groups = new Map(current.data.reminderGroups?.map((group) => [group.order_no, group]));
          for (const group of data.reminderGroups ?? []) groups.set(group.order_no, group);
          return {
            scopeKey,
            data: {
              ...current.data,
              reminderGroups: [...groups.values()],
              reminderPagination: data.reminderPagination,
              reminderOrderTotal: data.reminderOrderTotal ?? current.data.reminderOrderTotal,
              reminderItemTotal: data.reminderItemTotal ?? current.data.reminderItemTotal,
            },
          };
        });
        setError("");
      })
      .catch((reason) => {
        if (!controller.signal.aborted && !isAbortError(reason)) {
          setError(reason instanceof Error ? reason.message : "读取提醒失败");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setSettledKey(requestKey);
      });
    return () => controller.abort();
  }, [enabled, mine, page, range, requestKey, scopeKey, summaryRevision, surface]);

  const refresh = useCallback(() => {
    setPaging({ scopeKey, page: 1 });
    setSummaryRevision((value) => value + 1);
  }, [scopeKey]);
  const retry = useCallback(() => setRevision((value) => value + 1), []);
  const loadMore = useCallback(() => setPaging({ scopeKey, page: page + 1 }), [page, scopeKey]);

  return {
    summary,
    data: result?.scopeKey === scopeKey ? result.data : null,
    loading: enabled && settledKey !== requestKey,
    error: settledKey === requestKey ? error : "",
    refresh,
    retry,
    loadMore,
  };
}
