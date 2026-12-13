"use client";

import { useState } from "react";
import { CashRefundDialog } from "@/components/cash-refund-dialog";
import { cashFilters, refundableBaseMinor, refundLabel, type CashFilter } from "@/lib/cash-refund";
import { ArrowDownLeft, ArrowUpRight, Pencil, Undo2 } from "lucide-react";
import { MobileCashActions } from "@/components/mobile/mobile-cash-actions";
import { PlanBalance } from "@/components/plan-balance";
import { planRemaining } from "@/lib/cash-entry-draft";
import type { CashDraft, OrderDetailData } from "@/components/order-detail-types";
import type { Row } from "@/components/order-detail-ui";
import { formatAmount, formatMoney } from "@/lib/amount";

export function MobileFinanceSection({
  data, orderNo, canWrite, readPending, direction, page, onFilter, onPage, onReload,
}: {
  data: OrderDetailData;
  orderNo: string;
  canWrite: boolean;
  readPending: boolean;
  direction: CashFilter;
  page: number;
  onFilter: (direction: CashFilter) => void;
  onPage: (page: number) => void;
  onReload: () => void;
}) {
  const [refund, setRefund] = useState<Row | null>(null);
  function renderLedger(
    edit?: (row: Row) => void,
    disabled = false,
    register?: (draft: CashDraft) => void,
    clearFeedback?: () => void,
  ) {
    return <section aria-busy={readPending}>
      {data.plans.length > 0 && <details className="ios-group mt-3">
        <summary className="cursor-pointer p-3.5 text-sm font-semibold">收付款计划 · {data.plans.length} 项</summary>
        {data.plans.map((plan) => (
          <div key={String(plan.id)} className="border-t border-border px-4 py-2 text-sm">
            <div className="flex justify-between gap-3">
              <span className="min-w-0 wrap-anywhere font-medium">
                {plan.plan_type === "RECEIVABLE" ? "应收" : "应付"} · {String(plan.name)}
              </span>
              <span className="shrink-0 tabular-nums">{formatMoney(String(plan.currency), plan.planned_amount_minor)}</span>
            </div>
            {planRemaining(plan) > 0 ? (
              <PlanBalance plan={plan} currencies={data.availableCurrencies ?? []}
                disabled={disabled} onRegister={register} />
            ) : <span className="text-xs text-emerald-700">计划已结清</span>}
          </div>
        ))}
      </details>}
      <div className="ios-section-head ios-cash-head">
        <h2>实际流水</h2><span>{page > 1 || data.cashHasMore ? "本页 " : ""}{data.cashEntries.length} 笔</span>
      </div>
      <div role="group" aria-label="流水方向" className="ios-segment ios-ledger-filter">
        {cashFilters.map(([key, title]) => (
          <button key={key} type="button" aria-pressed={key === direction} onClick={() => onFilter(key)}>
            {title}
          </button>
        ))}
      </div>
      <div className="ios-ledger">
        {data.cashEntries.map((row) => {
          const isRefund = Boolean(row.refund_of_id);
          const receipt = row.direction === "RECEIPT";
          const income = receipt !== isRefund;
          const Icon = income ? ArrowDownLeft : ArrowUpRight;
          const refunded = Number(row.refund_count) > 0;
          const available = refundableBaseMinor(row);
          const action = receipt ? "退款" : "收回退款";
          const currency = String(row.currency);
          return <article key={String(row.id)} className="ios-txn">
            <span className={`ios-icon-tile ${income ? "ios-in" : "ios-out"}`}><Icon size={16} /></span>
            <div className="ios-row-body">
              <strong className="truncate" title={String(row.description)}>{String(row.description)}</strong>
              <p className="truncate">
                <time dateTime={String(row.entry_date)}>{String(row.entry_date).slice(5)}</time>
                {" · "}{isRefund ? refundLabel(row) : receipt ? "收款" : "付款"}
                {row.plan_name && row.plan_name !== row.description ? " · " + String(row.plan_name) : ""}
              </p>
              {refunded && <p>{available ? "已退 " + formatMoney("USD", row.refunded_base_minor) : "已全额退款"}</p>}
              {isRefund && <p>原流水 {String(row.original_date)} · {formatMoney(String(row.original_currency), row.original_minor)}</p>}
              {row.plan_amount_minor != null && (isRefund || currency !== row.plan_currency) && (
                <p>{isRefund ? "冲回" : "核销"} {formatMoney(String(row.plan_currency), Math.abs(Number(row.plan_amount_minor)))}</p>
              )}
              {isRefund && row.notes && <p className="wrap-anywhere">{String(row.notes)}</p>}
            </div>
            <div className="ios-txn-amount">
              <strong>{formatMoney(currency, row.amount_minor)}</strong>
              {currency !== "USD" && <small>折 {formatMoney("USD", row.base_amount_minor)}</small>}
            </div>
            {edit && !refunded && !isRefund && <button type="button" className="disabled:opacity-50"
              aria-label={`修改${String(row.description)}`} disabled={disabled} onClick={() => edit(row)}>
              <Pencil size={13} /> 修改
            </button>}
            {canWrite && available > 0 && <button type="button" className="disabled:opacity-50"
              aria-label={`${action} · ${row.description}`} disabled={disabled} onClick={() => {
                clearFeedback?.();
                setRefund(row);
              }}>
              <Undo2 size={13} /> {action}
            </button>}
          </article>;
        })}
        {!data.cashEntries.length && <p className="ios-empty">暂无收付款记录。</p>}
      </div>
      {(page > 1 || data.cashHasMore) && <div className="flex justify-between border-t border-border px-3 text-xs font-semibold text-primary">
        <button type="button" className="min-h-11 disabled:opacity-40" disabled={page <= 1 || readPending} onClick={() => onPage(page - 1)}>上一页收付</button>
        <button type="button" className="min-h-11 disabled:opacity-40" disabled={!data.cashHasMore || readPending} onClick={() => onPage(page + 1)}>下一页收付</button>
      </div>}
    </section>;
  }

  const main = data.applicants.find((applicant) => applicant.applicant_type === "MAIN");
  return <>
    {refund && <CashRefundDialog mobile source={refund} currencies={data.availableCurrencies ?? []} orderNo={orderNo}
      version={Number(data.order.version)} loading={readPending} onClose={() => setRefund(null)}
      onReload={() => { onFilter(""); onReload(); }} />}
    <div className="ios-finance-summary">
      {([
        ["实收", "RECEIVABLE", data.receivedBaseMinor],
        ["实付", "PAYABLE", data.paidBaseMinor],
      ] as const).map(([label, type, amount]) => {
        const plans = data.plans.filter((plan) => plan.plan_type === type);
        const payablePlans = plans.filter((plan) => Number(plan.planned_amount_minor) > 0);
        const settled = payablePlans.length > 0 && payablePlans.every((plan) => planRemaining(plan) === 0);
        const total = plans.reduce((sum, plan) => sum + Number(plan.planned_base_minor ?? 0), 0);
        const Icon = type === "RECEIVABLE" ? ArrowDownLeft : ArrowUpRight;
        return <article key={type} className="ios-balance">
          <div className="ios-type"><Icon size={14} />{label} · USD</div>
          <strong>{formatAmount(amount)}</strong>
          <p className="ios-plan">计划 {formatAmount(total)}</p>
          {settled && <span className="ios-tag ios-green">已结清</span>}
        </article>;
      })}
    </div>
    {canWrite ? <MobileCashActions
      orderContext={[main?.name, data.order.project_name_snapshot].filter(Boolean).join(" · ") || orderNo}
      orderNo={orderNo} version={Number(data.order.version)} plans={data.plans}
      currencies={data.availableCurrencies ?? []} readPending={readPending} onReload={onReload}
      renderLedger={renderLedger}
    /> : renderLedger()}
  </>;
}
