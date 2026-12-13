import {
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
  MessageSquarePlus,
  RotateCcw,
} from "lucide-react";
import type { OrderDetailData } from "@/components/order-detail-types";
import { orderStatusLabel, type CashDirection } from "@/components/order-detail-ui";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

type Props = {
  data: OrderDetailData;
  can: (permission: string) => boolean;
  signedAt: string;
  signedDateNotice: string;
  orderNotes: string;
  notesNotice: string;
  changeSignedAt: (date: string) => void;
  saveSignedAt: () => void;
  changeOrderNotes: (notes: string) => void;
  saveOrderNotes: () => void;
  assignOwner: (id: string) => void;
  updateOrderStatus: (status: string) => void;
  openProgress: () => void;
  openCash: (direction: CashDirection) => void;
  openClosure: () => void;
  reopenClosedOrder: () => void;
};

export function OrderDetailHeader({
  data,
  can,
  signedAt,
  signedDateNotice,
  orderNotes,
  notesNotice,
  changeSignedAt,
  saveSignedAt,
  changeOrderNotes,
  saveOrderNotes,
  assignOwner,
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

  return (
    <section aria-label="订单摘要" className="panel overflow-hidden">
      <div className="flex flex-col gap-4 px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0 space-y-1.5">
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
        <div className="flex shrink-0 flex-wrap gap-2">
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
          {editable && (
            <Button onClick={openProgress}>
              <MessageSquarePlus /> 记录跟进
            </Button>
          )}
        </div>
      </div>
      <details className="group border-t border-border">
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
        <div className="space-y-4 border-t bg-muted/40 px-5 py-4">
          <div className="flex flex-wrap items-end gap-4">
            {can("orders.assign") && order.multiple_owners && (
              <div className="grid gap-2">
                <Label htmlFor="order-owner">负责人</Label>
                <Select value={String(order.owner_user_id)} onValueChange={assignOwner}>
                  <SelectTrigger id="order-owner" className="w-48 bg-white">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {data.assignableUsers.map((user) => (
                      <SelectItem key={String(user.id)} value={String(user.id)}>
                        {String(user.display_name)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            <div className="grid gap-2">
              <Label htmlFor="order-signed">签约日期</Label>
              <div className="flex gap-2">
                <Input id="order-signed" type="date" className="bg-white" disabled={!editable}
                  value={signedAt} onChange={(event) => changeSignedAt(event.target.value)} />
                {editable && (
                  <Button variant="outline" disabled={!signedAt || signedAt === String(order.signed_at || "")} onClick={saveSignedAt}>
                    保存
                  </Button>
                )}
              </div>
            </div>
            <p className="py-2 text-xs text-muted-foreground" role="status">
              {signedDateNotice || "修改签约日期不会改变订单编号。"}
            </p>
            {!closed && editable && (
              <Button className="sm:ml-auto" variant="outline" onClick={openClosure}>
                <CheckCircle2 /> 正式结案
              </Button>
            )}
            {closed && can("orders.override") && (
              <Button className="sm:ml-auto" variant="outline" onClick={reopenClosedOrder}>
                <RotateCcw /> 重新开启
              </Button>
            )}
          </div>
          <div className="flex items-center gap-3">
            <Label htmlFor="order-notes">订单备注</Label>
            <span role="status" className="text-xs text-emerald-700">{notesNotice}</span>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <Textarea
              id="order-notes"
              disabled={!editable}
              value={orderNotes}
              onChange={(event) => changeOrderNotes(event.target.value)}
              placeholder="填写合同或办理注意事项"
              className="min-h-16 min-w-48 flex-1 resize-y bg-white"
            />
            {editable && (
              <Button variant="outline" disabled={orderNotes === String(order.notes || "")} onClick={saveOrderNotes}>
                保存备注
              </Button>
            )}
          </div>
        </div>
      </details>
    </section>
  );
}
