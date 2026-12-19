import {
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
  MessageSquarePlus,
  RotateCcw,
} from "lucide-react";
import { useState } from "react";
import { OrderSettings } from "@/components/order-settings";
import type { OrderDetailData } from "@/components/order-detail-types";
import { orderStatusLabel, type CashDirection } from "@/components/order-detail-ui";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type Props = {
  data: OrderDetailData;
  can: (permission: string) => boolean;
  saveSettings: (payload: unknown) => Promise<void>;
  updateOrderStatus: (status: string) => void;
  openProgress: () => void;
  openCash: (direction: CashDirection) => void;
  openClosure: () => void;
  reopenClosedOrder: () => void;
};

export function OrderDetailHeader({
  data,
  can,
  saveSettings,
  updateOrderStatus,
  openProgress,
  openCash,
  openClosure,
  reopenClosedOrder,
}: Props) {
  const { order, workflowCompletedSteps: completed, workflowTotalSteps: total } = data;
  const percent = total ? Math.round((completed / total) * 100) : 0;
  const applicant = data.applicants.find((item) => item.applicant_type === "MAIN");
  const mainApplicant = String(applicant?.name || "未填写主申请人");
  const status = String(order.status);
  const closed = status === "COMPLETED";
  const editable = can("orders.write");
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [saving, setSaving] = useState(false);

  async function handleSave(payload: unknown) {
    setSaving(true);
    try {
      await saveSettings(payload);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section aria-label="订单摘要" className="panel overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4">
        <div className="min-w-0 flex-[1_1_24rem] space-y-1.5">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-bold tracking-tight wrap-anywhere">
              {mainApplicant}
            </h1>
            {editable && !closed ? (
              <Select value={status} onValueChange={updateOrderStatus}>
                <SelectTrigger aria-label="订单状态" size="sm" className="rounded-full border-0 bg-accent text-xs font-semibold text-primary shadow-none">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(orderStatusLabel)
                    .filter(([value]) => value !== "COMPLETED")
                    .map(([value, label]) => (
                      <SelectItem key={value} value={value}>{label}</SelectItem>
                    ))}
                </SelectContent>
              </Select>
            ) : (
              <Badge variant="outline" className={closed ? "status green" : "status blue"}>
                {orderStatusLabel[status] || status}
                {closed && order.closed_on ? ` · ${order.closed_on}` : ""}
              </Badge>
            )}
            <span className="text-sm font-medium wrap-anywhere">{String(order.project_name_snapshot)}</span>
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground wrap-anywhere">
            <span className="font-mono">{String(order.order_no)}</span>
            {order.signed_at && <span>签约 {String(order.signed_at)}</span>}
            <span>代理 {String(order.agent_name)}</span>
            {order.multiple_owners && <span>负责人 {String(order.owner_name)}</span>}
          </div>
        </div>
        <div role="group" aria-label="订单操作" className="flex max-w-full flex-wrap gap-2">
          {can("finance.write") && (
            <>
              <Button variant="outline" onClick={() => openCash("RECEIPT")}>
                <ArrowDownLeft /> 登记收款
              </Button>
              <Button variant="outline" onClick={() => openCash("PAYMENT")}>
                <ArrowUpRight /> 登记付款
              </Button>
            </>
          )}
          {!closed && editable && (
            <Button variant="outline" onClick={openClosure} disabled={saving}>
              <CheckCircle2 /> 正式结案
            </Button>
          )}
          {closed && can("orders.override") && (
            <Button variant="outline" onClick={reopenClosedOrder} disabled={saving}>
              <RotateCcw /> 重新开启
            </Button>
          )}
          {editable && (
            <Button onClick={openProgress}>
              <MessageSquarePlus /> 记录跟进
            </Button>
          )}
        </div>
      </div>
      <details className="group border-t border-border" onToggle={(event) => setSettingsOpen(event.currentTarget.open)}>
        <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-x-6 gap-y-3 px-5 py-3 text-xs [&::-webkit-details-marker]:hidden">
          <span className="flex min-w-48 flex-1 items-center gap-3 whitespace-nowrap text-muted-foreground">
            办理进度
            <span role="progressbar" aria-label="办理进度" aria-valuenow={percent}
              aria-valuetext={total ? `${completed} / ${total} 步` : "暂无步骤"}
              className="h-2.5 flex-1 overflow-hidden rounded-full bg-secondary">
              <span className="block h-full rounded-full bg-primary motion-safe:transition-[width] motion-safe:duration-300" style={{ width: `${percent}%` }} />
            </span>
            <b className="tabular-nums text-foreground">{total ? `${completed} / ${total} 步` : "暂无步骤"}</b>
          </span>
          <span className="ml-auto flex items-center gap-1 font-semibold text-primary">
            订单设置与备注 <ChevronDown size={14} className="group-open:rotate-180" />
          </span>
        </summary>
        <OrderSettings
          data={data}
          open={settingsOpen}
          can={can}
          onSave={handleSave}
          saving={saving}
        />
      </details>
    </section>
  );
}
