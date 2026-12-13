"use client";

import { useState } from "react";
import { CashRefundDialog } from "@/components/cash-refund-dialog";
import { cashFilters, type CashFilter } from "@/lib/cash-refund";
import type { CurrencyOption } from "@/components/currency-select";
import type { CashDraft } from "@/components/order-detail-types";
import {
  Archive,
  History,
  Plus,
} from "lucide-react";
import {
  CashEntryTable,
  PlanGroup,
  type CashDirection,
  type Row,
} from "@/components/order-detail-ui";
import { EmptyState } from "@/components/data-state";
import { Button } from "@/components/ui/button";
import { TabsContent } from "@/components/ui/tabs";
import { formatMoney } from "@/lib/amount";

type Props = {
  orderNo: string;
  version: number;
  reloadRefunds: () => void;
  loading: boolean;
  currencies: CurrencyOption[];
  onRegister: (draft: CashDraft) => void;
  summary: {
    plannedReceivable: number;
    plannedPayable: number;
    received: number;
    paid: number;
    profit: number;
    closed: boolean;
  };
  cashDirection: CashFilter;
  onCashDirection: (direction: CashFilter) => void;
  plans: Row[];
  receivable: Row[];
  payable: Row[];
  cashEntries: Row[];
  activeCashEntries: Row[];
  cashHasMore: boolean;
  cashPage: number;
  showVoidedCash: boolean;
  canWrite: boolean;
  canRestore: boolean;
  onAddPlan: () => void;
  onMovePlan: (row: Row, direction: "UP" | "DOWN") => void;
  onEditPlan: (row: Row) => void;
  onDeletePlan: (row: Row) => void;
  onEditCash: (direction: CashDirection, row: Row) => void;
  onVoidCash: (row: Row) => void;
  onRestoreCash: (row: Row) => void;
  onToggleVoided: () => void;
  onCashPageChange: (page: number) => void;
};

export function OrderDetailFinanceSection({
  orderNo,
  version,
  reloadRefunds,
  loading,
  summary,
  cashDirection,
  onCashDirection,
  plans,
  receivable,
  payable,
  cashEntries,
  activeCashEntries,
  cashHasMore,
  cashPage,
  showVoidedCash,
  canWrite,
  canRestore,
  currencies,
  onRegister,
  onAddPlan,
  onMovePlan,
  onEditPlan,
  onDeletePlan,
  onEditCash,
  onVoidCash,
  onRestoreCash,
  onToggleVoided,
  onCashPageChange,
}: Props) {
  const [refund, setRefund] = useState<Row | null>(null);
  return (
    <TabsContent value="finance" className="m-0 p-4">
      <div className="grid gap-3 md:grid-cols-3">
        {([
          ["实收", summary.received, "计划", summary.plannedReceivable, receivable],
          ["实付", summary.paid, "计划", summary.plannedPayable, payable],
          [summary.closed ? "订单利润" : "当前订单利润", summary.profit, "预计", summary.plannedReceivable - summary.plannedPayable, []],
        ] as const).map(([label, actual, caption, estimate, entries]) => {
          const positivePlans = entries.filter((row) => Number(row.planned_amount_minor) > 0);
          const settled = positivePlans.length > 0 && positivePlans.every((row) => Number(row.allocated_minor) >= Number(row.planned_amount_minor));
          return <article className="rounded-xl border border-border bg-muted/40 p-3" key={label}>
            <p className="text-xs text-muted-foreground">{label}</p>
            <p className="mt-1 text-xl font-bold tabular-nums">{formatMoney("USD", actual)}</p>
            <div className="mt-1 flex flex-wrap items-center justify-between gap-1 text-xs text-muted-foreground">
              <span>{caption} {formatMoney("USD", estimate)}</span>
              {settled && <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-800">已结清</span>}
            </div>
          </article>;
        })}
      </div>
      <div className="mb-2 mt-4 flex items-center justify-between gap-2">
        <h3 className="font-semibold">收付款计划</h3>
        {canWrite && <Button variant="outline" size="sm" onClick={onAddPlan}><Plus size={15} /> 新增计划</Button>}
      </div>

      {plans.length === 0 ? (
        <EmptyState
          title="暂无收付款计划"
          description="可以按这张订单的实际约定添加应收或应付阶段。"
        />
      ) : (
        <div className={`grid gap-4 ${receivable.length && payable.length ? "xl:grid-cols-2" : ""}`}>
          {[receivable, payable]
            .filter((rows) => rows.length)
            .map((rows) => (
              <PlanGroup
                key={String(rows[0].plan_type)}
                rows={rows}
                canEdit={canWrite}
                currencies={currencies}
                disabled={loading}
                onRegister={onRegister}
                onMove={onMovePlan}
                onEdit={onEditPlan}
                onDelete={onDeletePlan}
              />
            ))}
        </div>
      )}

      <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
        <div className="flex flex-wrap items-center gap-3">
          <h3 className="font-semibold">实际流水</h3>
          <div aria-label="流水方向" className="flex gap-1 rounded-lg bg-secondary p-1">
            {cashFilters.map(([key, label]) =>
              <button key={key} type="button" aria-pressed={cashDirection === key} onClick={() => onCashDirection(key)}
                className="rounded-md px-2.5 py-1 text-xs font-semibold text-muted-foreground aria-pressed:bg-white aria-pressed:text-primary aria-pressed:shadow-sm">
                {label}
              </button>)}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="ghost" size="sm" onClick={onToggleVoided}>
            {showVoidedCash ? <Archive size={15} /> : <History size={15} />}
            {showVoidedCash ? "只看有效记录" : "包含作废记录"}
          </Button>
        </div>
      </div>

      {activeCashEntries.length === 0 && !showVoidedCash ? (
        <div className="mt-4">
          <EmptyState
            title="暂无有效收付款"
            description={canWrite ? "可在订单顶部登记收款或付款。" : "当前筛选下没有流水。"}
          />
        </div>
      ) : (
        <CashEntryTable
          rows={showVoidedCash ? cashEntries : activeCashEntries}
          canWrite={canWrite}
          canRestore={canRestore}
          onEdit={onEditCash}
          onRefund={setRefund}
          onVoid={onVoidCash}
          onRestore={onRestoreCash}
        />
      )}

      {(cashPage > 1 || cashHasMore) && (
        <div className="mt-4 flex items-center justify-end gap-3 text-sm">
          <Button
            variant="outline"
            disabled={loading || cashPage === 1}
            onClick={() => onCashPageChange(cashPage - 1)}
          >
            上一页流水
          </Button>
          <span>流水第 {cashPage} 页</span>
          <Button
            variant="outline"
            disabled={loading || !cashHasMore}
            onClick={() => onCashPageChange(cashPage + 1)}
          >
            下一页流水
          </Button>
        </div>
      )}
      {refund && <CashRefundDialog source={refund} currencies={currencies} orderNo={orderNo} version={version} loading={loading}
        onClose={() => setRefund(null)} onReload={reloadRefunds} />}
    </TabsContent>
  );
}
