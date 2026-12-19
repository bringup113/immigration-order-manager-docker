import { refundLabel } from "@/lib/cash-refund";
import { useState } from "react";
import { cashEntryPayload, cashDraftFromEntry, newCashDraft } from "@/lib/cash-entry-draft";
import type { CurrencyOption } from "@/components/currency-select";
import {
  directionLabel,
  type CashDirection,
  type Row,
} from "@/components/order-detail-ui";
import type {
  CashDraft,
  OrderDetailConfirmation,
  OrderDetailData,
  OrderDetailDialog,
  PlanDraft,
} from "@/components/order-detail-types";
import {
  calculateCashValues,
  defaultCashRate,
  withCashEntryInput,
  withCashCurrency,
} from "@/lib/cash-calculation";

type UseOrderFinanceActionsOptions = {
  data: OrderDetailData | null;
  currencies: CurrencyOption[];
  act: (payload: unknown) => Promise<void>;
  run: (payload: unknown, close?: boolean) => Promise<void>;
  setActiveTab: (tab: string) => void;
  setDialog: (dialog: OrderDetailDialog) => void;
  setMessage: (message: string) => void;
  askConfirmation: (confirmation: OrderDetailConfirmation) => void;
};

export function useOrderFinanceActions({
  data,
  currencies,
  act,
  run,
  setActiveTab,
  setDialog,
  setMessage,
  askConfirmation,
}: UseOrderFinanceActionsOptions) {
  const [editingPlanId, setEditingPlanId] = useState("");
  const [editingCashId, setEditingCashId] = useState("");
  const [plan, setPlan] = useState<PlanDraft>({
    planType: "RECEIVABLE",
    name: "",
    currency: "USD",
    amount: "",
    notes: "",
  });
  const [cash, setCash] = useState<CashDraft>(() => newCashDraft("RECEIPT", [], currencies));

  function rateFor(currency: string) {
    return defaultCashRate(currency, currencies);
  }

  function changeCashValue(
    field: "amount" | "baseAmount" | "ratePerUsd",
    value: string,
  ) {
    setCash((current) => withCashEntryInput(current, field, value, Boolean(editingCashId)));
  }

  function changeCashCurrency(currency: string) {
    setCash((current) => withCashCurrency(current, currency, rateFor(currency)));
  }

  function openPlan(row?: Row) {
    setEditingPlanId(row ? String(row.id) : "");
    const defaultCurrency = String(
      data?.plans.find((item) => item.plan_type === "RECEIVABLE")?.currency ||
        "USD",
    );
    setPlan(
      row
        ? {
            planType: String(row.plan_type),
            name: String(row.name),
            currency: String(row.currency),
            amount: String(Number(row.planned_amount_minor) / 100),
            notes: String(row.notes || ""),
          }
        : {
            planType: "RECEIVABLE",
            name: "",
            currency: defaultCurrency,
            amount: "",
            notes: "",
          },
    );
    setMessage("");
    setDialog("plan");
  }

  function openCash(direction: CashDirection, row?: Row) {
    const draft = row ? cashDraftFromEntry(row) : newCashDraft(direction, data?.plans ?? [], currencies);
    openCashDraft(draft, row ? String(row.id) : "");
  }

  function openCashDraft(draft: CashDraft, entryId = "") {
    setEditingCashId(entryId);
    setCash(draft);
    setMessage("");
    setActiveTab("finance");
    setDialog("cash");
  }

  function savePlan() {
    return run(
      {
        action: editingPlanId ? "updatePlan" : "plan",
        planId: editingPlanId || undefined,
        ...plan,
      },
      true,
    );
  }

  function saveCashEntry() {
    const payload = cashEntryPayload(cash);
    return run(
      {
        action: "saveCashEntry",
        entryId: editingCashId || undefined,
        ...payload,
      },
      true,
    );
  }

  function removePlan(row: Row) {
    askConfirmation({
      title: "删除收付款计划",
      description: `确定删除“${String(row.name)}”吗？计划删除后无法恢复。已作废的流水会保留，恢复时不再关联此计划。`,
      confirmLabel: "确认删除",
      pendingLabel: "正在删除…",
      onConfirm: async () => {
        await act({ action: "deletePlan", planId: row.id });
      },
    });
  }

  function voidCash(row: Row) {
    const direction = row.refund_of_id ? refundLabel(row) : directionLabel[String(row.direction) as CashDirection];
    askConfirmation({
      title: `作废${direction}记录`,
      description: `确定作废“${String(row.description)}”吗？作废后不再参与计划进度、实际收付和利润计算，并可由具有恢复权限的用户恢复。`,
      confirmLabel: "确认作废",
      pendingLabel: "正在作废…",
      reasonLabel: "作废原因",
      reasonPlaceholder: "请填写这笔记录需要作废的原因",
      onConfirm: async (reason) => {
        await act({ action: "voidCashEntry", entryId: row.id, reason });
      },
    });
  }

  function restoreCash(row: Row) {
    const effect = row.plan_deleted
      ? "原计划已删除。恢复后将作为未关联计划的流水计入实际收支和利润。"
      : row.order_plan_id
        ? "恢复后会重新计入原计划、实际收支和利润。"
        : "恢复后会重新计入实际收支和利润，不关联计划。";
    askConfirmation({
      title: row.refund_of_id ? "恢复退款记录" : "恢复收付款记录",
      description: `确定恢复“${String(row.description)}”吗？${effect}`,
      confirmLabel: "确认恢复",
      pendingLabel: "正在恢复…",
      destructive: false,
      reasonLabel: "恢复原因",
      reasonPlaceholder: "请填写恢复这笔记录的原因",
      onConfirm: async (reason, confirmAllocation) => {
        await act({ action: "restoreCashEntry", entryId: row.id, reason, confirmAllocation });
      },
    });
  }

  const matchingPlans =
    data?.plans.filter(
      (item) =>
        item.plan_type ===
        (cash.direction === "RECEIPT" ? "RECEIVABLE" : "PAYABLE"),
    ) || [];

  return {
    editingPlanId,
    setEditingPlanId,
    editingCashId,
    setEditingCashId,
    plan,
    setPlan,
    cash,
    setCash,
    matchingPlans,
    cashValuesValid: Boolean(calculateCashValues(cash)),
    changeCashValue,
    changeCashCurrency,
    openPlan,
    openCash,
    openCashDraft,
    savePlan,
    saveCashEntry,
    removePlan,
    voidCash,
    restoreCash,
  };
}
