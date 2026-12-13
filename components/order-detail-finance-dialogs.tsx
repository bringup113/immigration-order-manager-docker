import { CashPlanAmount } from "@/components/cash-plan-amount";
import { CashAmountFields } from "@/components/cash-amount-fields";
import {
  CurrencySelect,
  type CurrencyOption,
} from "@/components/currency-select";
import {
  Choose,
  Field,
  directionLabel,
  planLabel,
  type CashDirection,
  type Row,
} from "@/components/order-detail-ui";
import type {
  CashDraft,
  OrderDetailDialog,
  PlanDraft,
} from "@/components/order-detail-types";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { formatMoney } from "@/lib/amount";
import { selectCashPlan } from "@/lib/cash-plan-description";

type Props = {
  activeDialog: OrderDetailDialog;
  message: string;
  currencies: CurrencyOption[];
  currenciesLoading: boolean;
  editingCashId: string;
  cash: CashDraft;
  matchingPlans: Row[];
  cashValuesValid: boolean;
  onCashChange: (value: CashDraft) => void;
  onCashValueChange: (
    field: "amount" | "baseAmount" | "ratePerUsd",
    value: string,
  ) => void;
  onCashCurrencyChange: (currency: string) => void;
  onCloseCash: () => void;
  onSaveCash: () => Promise<void>;
  editingPlanId: string;
  plan: PlanDraft;
  onPlanChange: (value: PlanDraft) => void;
  onClosePlan: () => void;
  onSavePlan: () => Promise<void>;
};

export function OrderDetailFinanceDialogs({
  activeDialog,
  message,
  currencies,
  currenciesLoading,
  editingCashId,
  cash,
  matchingPlans,
  cashValuesValid,
  onCashChange,
  onCashValueChange,
  onCashCurrencyChange,
  onCloseCash,
  onSaveCash,
  editingPlanId,
  plan,
  onPlanChange,
  onClosePlan,
  onSavePlan,
}: Props) {
  return (
    <>
      <Dialog
        open={activeDialog === "cash"}
        onOpenChange={(open) => !open && onCloseCash()}
      >
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>
              {editingCashId
                ? `修改${directionLabel[cash.direction]}记录`
                : `登记${directionLabel[cash.direction]}`}
            </DialogTitle>
            <DialogDescription>
              {cash.currency === "USD" ? "美元按原金额入账。" : "原币金额、美元金额和汇率任选两项填写，第三项自动计算。"}
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="类型">
              <Choose
                value={cash.direction}
                onChange={(direction) =>
                  onCashChange({
                    ...selectCashPlan(cash, "", ""),
                    direction: direction as CashDirection,
                    orderPlanId: "",
                  })
                }
                items={Object.entries(directionLabel)}
              />
            </Field>
            <Field label="日期">
              <Input
                className="mt-2"
                type="date"
                value={cash.entryDate}
                onChange={(event) =>
                  onCashChange({ ...cash, entryDate: event.target.value })
                }
              />
            </Field>
            <div className="sm:col-span-2">
              <Field label="收付款说明">
                <Input
                  className="mt-2"
                  value={cash.description}
                  onChange={(event) =>
                    onCashChange({ ...cash, description: event.target.value, autoDescription: null })
                  }
                  placeholder={
                    cash.direction === "RECEIPT"
                      ? "例如：签约首款"
                      : "例如：项目方申请费 / 代理佣金"
                  }
                />
              </Field>
            </div>
            <CashAmountFields cash={cash} currencies={currencies}
              onCashValueChange={onCashValueChange} onCashCurrencyChange={onCashCurrencyChange}>
              <Field label="关联计划（可选）">
                <Choose
                  value={cash.orderPlanId || "NONE"}
                  onChange={(value) =>
                    onCashChange(selectCashPlan(
                      cash,
                      value === "NONE" ? "" : value,
                      String(matchingPlans.find((row) => String(row.id) === value)?.name || ""),
                    ))
                  }
                  items={[
                    ["NONE", "不关联具体计划"],
                    ...matchingPlans.map((row) => [
                      String(row.id),
                      `${String(row.name)} · ${formatMoney(String(row.currency), row.planned_amount_minor)}`,
                    ]),
                  ]}
                />
              </Field>
            </CashAmountFields>
            <CashPlanAmount cash={cash} plan={matchingPlans.find((plan) => plan.id === cash.orderPlanId)}
              onChange={(planAmount) => onCashChange({ ...cash, planAmount })} />
            <div className="sm:col-span-2">
              <Field label="备注（可选）">
                <Textarea
                  className="mt-2"
                  value={cash.notes}
                  onChange={(event) =>
                    onCashChange({ ...cash, notes: event.target.value })
                  }
                />
              </Field>
            </div>
          </div>
          {message && <p className="text-sm text-rose-700">{message}</p>}
          <DialogFooter>
            <Button variant="outline" onClick={onCloseCash}>
              取消
            </Button>
            <Button
              disabled={
                !cash.description.trim() || !cash.entryDate || !cashValuesValid
              }
              onClick={() => void onSaveCash()}
              className="bg-primary"
            >
              {editingCashId
                ? "保存修改"
                : `保存${directionLabel[cash.direction]}`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={activeDialog === "plan"}
        onOpenChange={(open) => !open && onClosePlan()}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {editingPlanId ? "修改订单计划" : "新增订单计划"}
            </DialogTitle>
            <DialogDescription>
              这是订单专属计划，不会写回项目模板。已有实际记录后，类型和币种将不能修改。
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="类型">
              <Choose
                value={plan.planType}
                onChange={(planType) => onPlanChange({ ...plan, planType })}
                items={Object.entries(planLabel)}
              />
            </Field>
            <Field label="阶段名称">
              <Input
                className="mt-2"
                value={plan.name}
                onChange={(event) =>
                  onPlanChange({ ...plan, name: event.target.value })
                }
              />
            </Field>
            <Field label="币种">
              <CurrencySelect
                value={plan.currency}
                onChange={(currency) => onPlanChange({ ...plan, currency })}
                currencies={currencies}
              />
            </Field>
            <Field label="计划金额">
              <Input
                type="number"
                min="0.01"
                step="0.01"
                className="mt-2"
                value={plan.amount}
                onChange={(event) =>
                  onPlanChange({ ...plan, amount: event.target.value })
                }
              />
            </Field>
            <div className="sm:col-span-2">
              <Field label="备注">
                <Textarea
                  className="mt-2"
                  value={plan.notes}
                  onChange={(event) =>
                    onPlanChange({ ...plan, notes: event.target.value })
                  }
                />
              </Field>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={onClosePlan}>
              取消
            </Button>
            <Button
              disabled={
                !plan.name.trim() ||
                Number(plan.amount) <= 0 ||
                currenciesLoading
              }
              onClick={() => void onSavePlan()}
              className="bg-primary"
            >
              {editingPlanId ? "保存修改" : "保存计划"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
