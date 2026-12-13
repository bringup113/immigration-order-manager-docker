"use client";

import Link from "next/link";
import { Plus, Search } from "lucide-react";
import {
  Fragment,
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  usePathname,
  useRouter,
  useSearchParams,
} from "next/navigation";
import { AppShell } from "@/components/app-shell";
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from "@/components/data-state";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatAmount, formatMoney } from "@/lib/amount";
import type { OrderListRow } from "@/lib/api-contracts";
import { useApiPage } from "@/lib/use-api";
import { usePermissions } from "@/lib/use-permissions";
import {
  DEFAULT_ORDER_SORT,
  orderSortOptions,
} from "@/lib/order-sort";

const statusLabel: Record<string, string> = {
  DRAFT: "草稿",
  ACTIVE: "办理中",
  PAUSED: "暂停",
  COMPLETED: "已完成",
  CANCELLED: "已取消",
  REFUNDED: "已退款",
};

function readPage(value: string | null) {
  const parsed = Number(value);

  if (!Number.isInteger(parsed) || parsed < 1) {
    return 1;
  }

  return parsed;
}

function readSort(value: string | null) {
  if (
    value &&
    orderSortOptions.some((option) => option.value === value)
  ) {
    return value;
  }

  return DEFAULT_ORDER_SORT;
}

function CurrentStep({ order }: { order: OrderListRow }) {
  if (!order.current_step) {
    return (
      <div>
        <b>
          {order.total_steps
            ? "办理流程已结束"
            : "尚未设置流程"}
        </b>

        <p className="mt-1 text-xs text-slate-400">
          {order.total_steps
            ? "所有步骤均已处理"
            : "可在订单详情中增加步骤"}
        </p>
      </div>
    );
  }

  const active = order.current_step_status === "IN_PROGRESS";

  const extra =
    active && Number(order.in_progress_steps) > 1
      ? `等 ${order.in_progress_steps} 项进行中`
      : active
        ? "进行中"
        : "下一步";

  return (
    <div className="max-w-xs">
      <b>{order.current_step}</b>

      <p
        className={`mt-1 text-xs ${
          active ? "text-blue-600" : "text-slate-500"
        }`}
      >
        {extra}

        {order.current_step_due_date
          ? ` · 预计 ${order.current_step_due_date}`
          : " · 未设日期"}
      </p>
    </div>
  );
}

export default function OrdersPage() {
  return (
    <Suspense fallback={<LoadingState />}>
      <OrdersPageContent />
    </Suspense>
  );
}

function OrdersPageContent() {
  const can = usePermissions();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  /*
   * 订单列表状态直接从 URL 初始化。
   *
   * 这样无论：
   * - 从订单详情返回
   * - 浏览器刷新
   * - 浏览器前进/后退
   *
   * 都能够恢复当前分页与筛选条件。
   */
  const initialSearch = searchParams.get("q") || "";
  const [related, setRelated] = useState(() => ({
    agentId: searchParams.get("agentId") || "",
    projectId: searchParams.get("projectId") || "",
    label: (searchParams.get("relatedLabel") || "").slice(0, 120),
  }));

  const [query, setQuery] = useState(initialSearch);
  const [search, setSearch] = useState(initialSearch);
  const [owner, setOwner] = useState(
    searchParams.get("owner") || "ALL",
  );
  const [sort, setSort] = useState(
    readSort(searchParams.get("sort")),
  );
  const [page, setPage] = useState(
    readPage(searchParams.get("page")),
  );

  /*
   * 首次进入页面时不要执行“搜索内容变化 → 回第一页”。
   *
   * 否则从：
   *
   * /orders?page=5&q=王小明
   *
   * 返回以后会因为初始化 query 而再次被重置到第 1 页。
   */
  const firstQueryEffect = useRef(true);

  useEffect(() => {
    if (firstQueryEffect.current) {
      firstQueryEffect.current = false;
      return;
    }

    const timer = window.setTimeout(() => {
      setSearch(query);
      setPage(1);
    }, 300);

    return () => window.clearTimeout(timer);
  }, [query]);

  /*
   * URL 中保存真正的列表状态。
   *
   * page   当前页
   * q      搜索词
   * sort   排序
   * owner  负责人
   */
  const listParams = useMemo(() => {
    const params = new URLSearchParams();

    params.set("page", String(page));
    params.set("sort", sort);

    if (search) {
      params.set("q", search);
    }

    if (owner !== "ALL") {
      params.set("owner", owner);
    }

    if (related.agentId) params.set("agentId", related.agentId);
    if (related.projectId) params.set("projectId", related.projectId);
    if (related.label) params.set("relatedLabel", related.label);
    return params;
  }, [page, search, sort, owner, related]);

  const listQuery = listParams.toString();

  const listHref = listQuery
    ? `${pathname}?${listQuery}`
    : pathname;

  /*
   * 当前列表状态同步到浏览器地址栏。
   *
   * 使用 replace 而不是 push，
   * 避免翻页、排序时产生大量浏览器历史记录。
   */
  useEffect(() => {
    const currentQuery = searchParams.toString();

    if (currentQuery !== listQuery) {
      router.replace(listHref, {
        scroll: false,
      });
    }
  }, [
    listHref,
    listQuery,
    router,
    searchParams,
  ]);

  /*
   * API 查询参数。
   *
   * URL 保存的是页面状态；
   * API 另外固定 pageSize=10。
   */
  const apiParams = useMemo(() => {
    const params = new URLSearchParams({
      page: String(page),
      pageSize: "10",
      q: search,
      sort,
      ...(owner === "ALL" ? {} : { owner }),
      ...(related.agentId ? { agentId: related.agentId } : {}),
      ...(related.projectId ? { projectId: related.projectId } : {}),
    });

    return params;
  }, [page, search, sort, owner, related]);

  const {
    rows,
    loading,
    error,
    hasMore,
    owners,
    totalPages,
    total,
  } = useApiPage<OrderListRow>(`orders?${apiParams}`);

  /*
   * 极端情况下：
   *
   * 原本在第 6 页，
   * 其他用户删除订单后只剩 5 页，
   *
   * 自动回到最后一个有效页面。
   */
  useEffect(() => {
    if (
      !loading &&
      totalPages > 0 &&
      page > totalPages
    ) {
      // The valid upper bound comes from the server response, so it cannot be
      // derived before this request completes.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setPage(totalPages);
    }
  }, [loading, page, totalPages]);

  const visible = rows;
  const showOwner = owners.length > 1 || owner !== "ALL";

  return (
    <AppShell>
      <PageHeader
        title="订单管理"
        description="查看每张订单的当前办理进度和最近跟进"
        action={
          can("orders.write") ? (
            <Button
              asChild
              className="bg-primary"
            >
              <Link href="/orders/new">
                <Plus size={16} />
                新增订单
              </Link>
            </Button>
          ) : undefined
        }
      />

      {error && <ErrorState message={error} />}

      {(related.agentId || related.projectId) && (
        <div className="mb-3 flex items-center justify-between gap-2 rounded-xl bg-accent px-4 py-2 text-sm text-accent-foreground">
          <span>关联订单{related.label && " · " + related.label}</span>
          <Button type="button" size="sm" variant="ghost" onClick={() => {
            setRelated({ agentId: "", projectId: "", label: "" });
            setPage(1);
          }}>清除</Button>
        </div>
      )}
      <section className="panel overflow-hidden">
        <div className="flex flex-wrap items-center gap-3 border-b p-5">
          <div className="relative max-w-sm flex-1">
            <Search
              size={17}
              className="absolute left-3 top-2.5 text-slate-400"
            />

            <Input
              value={query}
              onChange={(event) =>
                setQuery(event.target.value)
              }
              placeholder="搜索订单、代理、项目、负责人、办理或跟进"
              className="h-10 bg-slate-50 pl-9"
            />
          </div>

          <Select
            value={sort}
            onValueChange={(value) => {
              setSort(value);
              setPage(1);
            }}
          >
            <SelectTrigger
              className="w-[210px]"
              aria-label="订单排序"
            >
              <SelectValue />
            </SelectTrigger>

            <SelectContent>
              {orderSortOptions.map((option) => (
                <SelectItem
                  key={option.value}
                  value={option.value}
                >
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {showOwner && (
            <Select
              value={owner}
              onValueChange={(value) => {
                setOwner(value);
                setPage(1);
              }}
            >
              <SelectTrigger className="w-[180px]">
                <SelectValue placeholder="全部负责人" />
              </SelectTrigger>

              <SelectContent>
                <SelectItem value="ALL">
                  全部负责人
                </SelectItem>

                {owners.map((item) => (
                  <SelectItem
                    key={item.id}
                    value={item.id}
                  >
                    {item.name} ({item.username})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}

          <Badge
            variant="outline"
            className="ml-auto"
          >
            总计：{total} 张订单
          </Badge>
        </div>

        {loading && <LoadingState />}

        {!loading && rows.length === 0 && (
          <EmptyState
            title="没有符合条件的订单"
            description="请调整筛选条件或新增订单。"
          />
        )}

        <div className="overflow-x-auto">
          <table
            className={`w-full text-sm ${
              can("finance.read")
                ? showOwner ? "min-w-[1360px]" : "min-w-[1240px]"
                : showOwner ? "min-w-[1000px]" : "min-w-[880px]"
            }`}
          >
            <thead>
              <tr className="table-head">
                <th>订单 / 代理</th>
                <th>项目 / 主申请人</th>
                <th>当前办理</th>
                <th>最近跟进</th>
                <th>订单状态</th>

                {can("finance.read") && (
                  <>
                    <th>
                      订单收支（USD）
                      <span aria-hidden="true" className="ml-2 font-normal">计划 → 实际</span>
                    </th>
                    <th>订单利润（USD）</th>
                  </>
                )}

                {showOwner && <th>负责人</th>}
              </tr>
            </thead>

            <tbody>
              {visible.map((row) => {
                const profit =
                  Number(row.received_base_minor) -
                  Number(row.paid_base_minor);

                const expectedProfit =
                  Number(row.receivable_base_minor) -
                  Number(row.payable_base_minor);

                /*
                 * 进入订单详情时，把当前完整列表地址带过去。
                 *
                 * 例如：
                 *
                 * /orders?page=5&q=王小明&sort=signed_desc
                 *
                 * 会作为 returnTo 保存。
                 */
                const detailHref =
                  `/orders/${encodeURIComponent(
                    row.order_no,
                  )}?returnTo=${encodeURIComponent(
                    listHref,
                  )}`;

                return (
                  <tr
                    className="table-row"
                    key={row.id}
                  >
                    <td>
                      <Link
                        href={detailHref}
                        className="font-semibold text-primary hover:underline"
                      >
                        {row.order_no}
                      </Link>

                      <p className="mt-1 text-xs text-slate-500">
                        {row.signed_at ? row.signed_at + " 签约 · " : ""}{row.agent_name}
                      </p>
                    </td>

                    <td>
                      <Link href={detailHref} className="font-semibold hover:text-primary hover:underline">
                        {row.main_applicant || "未填写主申请人"}
                      </Link>
                      <p className="mt-1 text-xs text-slate-500">{row.project_name}</p>
                    </td>

                    <td>
                      <Link href={detailHref} className="block rounded-lg hover:text-primary">
                        <CurrentStep order={row} />
                      </Link>
                    </td>

                    <td>
                      {row.latest_follow_up ? (
                        <div className="max-w-56">
                          <p className="truncate text-slate-700" title={row.latest_follow_up}>
                            {row.latest_follow_up}
                          </p>
                          <p className="mt-1 text-xs text-slate-500">{row.latest_follow_up_date}</p>
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400">暂无跟进记录</span>
                      )}
                    </td>

                    <td>
                      <Badge
                        variant="outline"
                        className={`status ${
                          row.status === "ACTIVE"
                            ? "blue"
                            : row.status ===
                                "COMPLETED"
                              ? "green"
                              : "amber"
                        }`}
                      >
                        {statusLabel[row.status] ||
                          row.status}
                      </Badge>
                    </td>

                    {can("finance.read") && (
                      <>
                        <td>
                          <Link href={detailHref + "&tab=finance"} aria-label={`查看 ${row.order_no} 的收支`} className="block w-fit rounded-lg p-1 hover:bg-accent">
                            <OrderCashSummary order={row} />
                          </Link>
                        </td>

                        <td>
                          <MoneyPair
                            firstLabel="预计"
                            firstValue={
                              expectedProfit
                            }
                            secondLabel={
                              row.status ===
                              "COMPLETED"
                                ? "实际"
                                : "当前"
                            }
                            secondValue={profit}
                          />
                        </td>
                      </>
                    )}

                    {showOwner && <td><b>{row.owner_name}</b></td>}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="flex items-center justify-end gap-3 border-t p-4">
          <Button
            variant="outline"
            disabled={loading || page === 1}
            onClick={() =>
              setPage((current) =>
                Math.max(1, current - 1),
              )
            }
          >
            上一页
          </Button>

          <span className="text-sm">
            第 {page} / {totalPages} 页
          </span>

          <Button
            variant="outline"
            disabled={loading || !hasMore}
            onClick={() =>
              setPage((current) => current + 1)
            }
          >
            下一页
          </Button>
        </div>
      </section>
    </AppShell>
  );
}

function OrderCashSummary({ order }: { order: OrderListRow }) {
  const entries = [
    {
      label: "收款",
      planned: order.receivable_base_minor,
      actual: order.received_base_minor,
      settled: order.receivable_settled,
    },
    {
      label: "付款",
      planned: order.payable_base_minor,
      actual: order.paid_base_minor,
      settled: order.payable_settled,
    },
  ];

  return (
    <div className="grid w-max grid-cols-[auto_auto_auto_auto_2em] items-center gap-x-2 gap-y-1 whitespace-nowrap tabular-nums">
      {entries.map(({ label, planned, actual, settled }) => (
        <Fragment key={label}>
          <span className="text-xs text-slate-500">{label}</span>
          <span className="text-right font-semibold">
            <span className="sr-only">计划 </span>{formatAmount(planned)}
          </span>
          <span aria-hidden="true" className="text-slate-400">→</span>
          <span className="text-right">
            <span className="sr-only">实际 </span>{formatAmount(actual)}
          </span>
          <span className="text-xs font-medium text-emerald-800">{settled && <span className="rounded-full bg-emerald-50 px-1.5 py-0.5">已结清</span>}</span>
        </Fragment>
      ))}
    </div>
  );
}

function MoneyPair({
  firstLabel,
  firstValue,
  secondLabel,
  secondValue,
}: {
  firstLabel: string;
  firstValue?: number | string;
  secondLabel: string;
  secondValue?: number | string;
}) {
  return (
    <div className="space-y-1 whitespace-nowrap">
      <p>
        <span className="mr-2 text-xs text-slate-400">
          {firstLabel}
        </span>

        <b>{formatMoney("USD", firstValue)}</b>
      </p>

      <p>
        <span className="mr-2 text-xs text-slate-400">
          {secondLabel}
        </span>

        <span>
          {formatMoney("USD", secondValue)}
        </span>
      </p>
    </div>
  );
}
