import { formatAmount, formatMoney } from "@/lib/amount";
import type { DashboardSummary } from "@/lib/dashboard-contracts";

type SummaryCard = {
  label: string;
  value: number | string;
  detail: string;
  secondary: number | string;
  color?: string;
  secondaryColor?: string;
};

function profitColor(amount: number) {
  return amount < 0 ? "text-rose-700" : amount > 0 ? "text-emerald-700" : "";
}

export function BusinessSummary({ summary }: { summary: DashboardSummary }) {
  const peak = Math.max(1, ...summary.trend.flatMap((item) => [Math.abs(Number(item.income_minor)), Math.abs(Number(item.expense_minor))]));
  const cards: SummaryCard[] = [];
  if (summary.access.orders) {
    cards.push({
      label: "实际订单", value: summary.effectiveOrders,
      detail: "总订单", secondary: summary.totalOrders,
    });
  }
  if (summary.access.finance) {
    cards.push(
      {
        label: "实际利润", value: formatAmount(summary.balanceMinor), color: profitColor(summary.balanceMinor),
        detail: "预计利润", secondary: formatAmount(summary.expectedProfitMinor),
        secondaryColor: profitColor(summary.expectedProfitMinor),
      },
      {
        label: "总收款", value: formatAmount(summary.receiptsMinor),
        detail: "待收", secondary: formatAmount(summary.receivableMinor),
      },
      {
        label: "总支付", value: formatAmount(summary.paymentsMinor),
        detail: "待付", secondary: formatAmount(summary.payableMinor),
      },
    );
  }

  return <article aria-label="经营概况" className="panel @container p-4">
    <div className="flex items-center justify-between gap-2">
      <h2 className="section-title">经营概况</h2>
      {summary.access.finance && <span className="text-xs text-muted-foreground">累计 · USD</span>}
    </div>
    <dl className="mt-3 grid grid-cols-2 gap-2 tabular-nums">
      {cards.map((card, index) => (
        <div className={`min-w-0 rounded-xl bg-muted p-2 wrap-anywhere @min-[18rem]:p-3 ${index === 0 && cards.length % 2 ? "col-span-2" : ""}`} key={card.label}>
          <dt className="text-xs text-muted-foreground">{card.label}</dt>
          <dd className={`mt-1 text-sm font-semibold @min-[18rem]:text-base ${card.color ?? ""}`}>{card.value}</dd>
          <dd className="mt-1 flex flex-wrap gap-x-1 text-xs text-muted-foreground">
            <span>{card.detail}</span>
            <span className={card.secondaryColor}>{card.secondary}</span>
          </dd>
        </div>
      ))}
    </dl>
    {summary.access.finance && <details className="mt-3 border-t border-border pt-3">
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
    </details>}
  </article>;
}
