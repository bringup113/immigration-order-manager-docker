import { useState } from "react";
import type { OrderDetailData } from "@/components/order-detail-types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useApiPage } from "@/lib/use-api";

type Props = {
  data: OrderDetailData;
  open: boolean;
  can: (permission: string) => boolean;
  onSave: (payload: unknown) => Promise<void>;
  saving: boolean;
};

export function OrderSettings({ data, open, can, onSave, saving }: Props) {
  const { order } = data;
  const editable = can("orders.write");
  const assignable = can("orders.assign") && Boolean(order.multiple_owners);
  const agents = useApiPage<{ id: string; name: string }>("catalogs?only=agents", open && editable);
  const original = {
    agentId: String(order.agent_id),
    ownerUserId: String(order.owner_user_id),
    signedAt: String(order.signed_at || ""),
    notes: String(order.notes || ""),
  };
  const [draft, setDraft] = useState<Partial<typeof original>>({});
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const values = { ...original, ...draft };
  const activeAgent = agents.rows.some((item) => item.id === values.agentId);
  const dirty = Object.keys(draft).length > 0;
  const invalid = draft.signedAt === "" || (draft.agentId !== undefined && !activeAgent);

  function change(field: keyof typeof original, value: string) {
    setDraft((previous) => {
      const next = { ...previous, [field]: value };
      if (value === original[field]) delete next[field];
      return next;
    });
    setNotice("");
    setError("");
  }

  async function save() {
    if (saving || !dirty || invalid) return;
    setError("");
    try {
      await onSave({ action: editable ? "updateSettings" : "assignOwner", ...draft });
      setDraft({});
      setNotice("已保存");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "保存失败，请重试。");
      if (draft.agentId) void agents.reload();
    }
  }

  return (
    <div className="space-y-4 border-t bg-muted/40 px-5 py-4">
      <div className="@container flex flex-wrap items-end gap-x-4 gap-y-2">
        {editable && (
          <div className="grid gap-2">
            <Label htmlFor="order-agent">代理来源</Label>
            <Select value={activeAgent ? values.agentId : ""} disabled={saving || agents.loading || !agents.rows.length}
              onValueChange={(id) => change("agentId", id)}>
              <SelectTrigger id="order-agent" className="w-48 bg-white">
                <SelectValue placeholder={agents.loading ? "加载中…" : "请选择代理来源"} />
              </SelectTrigger>
              <SelectContent>
                {agents.rows.map((agent) => (
                  <SelectItem key={agent.id} value={agent.id}>{agent.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
        {assignable && (
          <div className="grid gap-2">
            <Label htmlFor="order-owner">负责人</Label>
            <Select value={values.ownerUserId} disabled={saving} onValueChange={(id) => change("ownerUserId", id)}>
              <SelectTrigger id="order-owner" className="w-48 bg-white">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {data.assignableUsers.map((user) => (
                  <SelectItem key={String(user.id)} value={String(user.id)}>{String(user.display_name)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
        <div className="grid gap-2">
          <Label htmlFor="order-signed">签约日期</Label>
          <Input id="order-signed" type="date" className="w-48 bg-white" disabled={!editable || saving}
            value={values.signedAt} onChange={(event) => change("signedAt", event.target.value)} />
        </div>
        <p className="order-last basis-full text-xs text-muted-foreground @min-[52rem]:order-none @min-[52rem]:flex-1 @min-[52rem]:py-2">修改签约日期不会改变订单编号。</p>
        {(editable || assignable) && (
          <div className="ml-auto grid gap-2">
            <span role="status" className="h-3 text-center text-xs leading-none text-emerald-700">
              {notice}
            </span>
            <Button className="w-24" disabled={saving || !dirty || invalid} onClick={save}>
              {saving ? "保存中…" : "保存"}
            </Button>
          </div>
        )}
      </div>
      {(error || agents.error) && (
        <div role="alert" className="flex flex-wrap items-center gap-3 text-xs text-destructive">
          {error || agents.error}
          {agents.error && <Button variant="outline" onClick={agents.reload}>重试加载代理</Button>}
        </div>
      )}
      <div className="grid gap-2">
        <Label htmlFor="order-notes">订单备注</Label>
        <Textarea id="order-notes" disabled={!editable || saving} value={values.notes}
          onChange={(event) => change("notes", event.target.value)}
          placeholder="填写合同或办理注意事项" className="h-16 resize-y bg-white" />
      </div>
    </div>
  );
}
