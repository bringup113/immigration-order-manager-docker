"use client";

import { localDateKey } from "@/lib/calendar-date";
import { useState } from "react";
import { Check, MessageCircle } from "lucide-react";
import { ConfirmDialog } from "@/components/confirm-dialog";
import type { Row } from "@/components/order-detail-ui";
import {
  Dialog, DialogContent, DialogDescription, DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useOrderMutation } from "@/hooks/use-order-mutation";

type ProgressForm = {
  title: string;
  progressDate: string;
  details: string;
};

function blankProgress(): ProgressForm {
  return { title: "", progressDate: localDateKey(), details: "" };
}

export function MobileWorkflowActions({
  orderNo, order, steps, readPending, onReload,
}: {
  orderNo: string;
  order: Row;
  steps: Row[];
  readPending: boolean;
  onReload: () => void;
}) {
  const currentStep = steps.find((item) => item.status === "IN_PROGRESS");
  const [confirmStep, setConfirmStep] = useState(false);
  const [progressOpen, setProgressOpen] = useState(false);
  const [discardProgress, setDiscardProgress] = useState(false);
  const [form, setForm] = useState<ProgressForm>(blankProgress);
  const { pending, disabled, needsRefresh, uncertain, error, notice, submit, clearFeedback, acknowledge } =
    useOrderMutation(orderNo, Number(order.version), readPending, onReload);
  const progressDirty = Boolean(form.title || form.details || form.progressDate !== localDateKey());

  function openProgress() {
    setForm(blankProgress());
    clearFeedback();
    setProgressOpen(true);
  }

  function closeProgress() {
    if (pending) return;
    if (progressDirty) setDiscardProgress(true);
    else setProgressOpen(false);
  }

  return <>
    {order.status === "ACTIVE" && currentStep && (
      <button type="button" disabled={disabled} onClick={() => { clearFeedback(); setConfirmStep(true); }}
        className="ios-button ios-contrast disabled:opacity-50">
        <Check size={15} /> 完成此步
      </button>
    )}
    <section aria-label="办理操作"
      className="mobile-order-dock fixed inset-x-0 bottom-0 z-20 mx-auto max-w-[520px] border-t border-border bg-white/95 px-4 pt-2 backdrop-blur">
      <button disabled={disabled} onClick={openProgress} className="ios-button ios-subtle w-full disabled:opacity-50">
        <MessageCircle size={16} /> 记录跟进
      </button>
    {needsRefresh && <p role="status" className="mt-3 text-xs text-slate-500">正在确认最新订单状态…</p>}
    {notice && <p role="status" className="mt-3 text-xs text-primary">{notice}</p>}
    {error && !progressOpen && !confirmStep && <p role="alert" className="mt-3 text-xs text-rose-700">{error}</p>}
    {uncertain && !readPending && !progressOpen && <button onClick={acknowledge} className="mt-2 text-xs font-semibold text-primary">已核对订单，继续操作</button>}

    </section>

    <ConfirmDialog
      open={confirmStep}
      onOpenChange={setConfirmStep}
      title="完成当前步骤"
      description={<>确认完成“{String(currentStep?.name || "")}”吗？如有下一步待开始，系统会自动将其设为进行中。</>}
      confirmLabel="确认完成"
      pendingLabel="正在完成…"
      pending={disabled}
      destructive={false}
      error={error}
      onConfirm={() => {
        if (currentStep) void submit({ action: "step", stepId: currentStep.id, status: "COMPLETED" }, {
          successMessage: "步骤已完成。", onSuccess: () => setConfirmStep(false), onConflict: () => setConfirmStep(false),
        });
      }}
    />

    <Dialog open={progressOpen} onOpenChange={(open) => { if (open) setProgressOpen(true); else closeProgress(); }}>
      <DialogContent className="mobile-sheet !translate-x-0 !translate-y-0 !animate-none"
        showCloseButton={false} onOpenAutoFocus={(event) => {
          event.preventDefault();
          document.getElementById("mobile-progress-title")?.focus();
        }}>
        <div className="ios-handle" />
        <div className="ios-sheet-header">
          <button type="button" disabled={pending} onClick={closeProgress}>取消</button>
          <DialogTitle>记录跟进</DialogTitle>
          <button type="submit" form="mobile-progress" aria-label="保存跟进" disabled={disabled || !form.title.trim()}>{pending ? "保存中" : "保存"}</button>
        </div>
        <DialogDescription className="sr-only">记录本次沟通或事件。</DialogDescription>
        <form id="mobile-progress" onSubmit={(event) => {
          event.preventDefault();
          if (form.title.trim()) void submit({ action: "progress", ...form }, {
            successMessage: "跟进已保存。", onSuccess: () => { setProgressOpen(false); setForm(blankProgress()); },
          });
        }} className="ios-sheet-content space-y-4">
          <div className="space-y-2"><Label htmlFor="mobile-progress-title">本次跟进内容</Label><Textarea id="mobile-progress-title" required maxLength={200} value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} placeholder="例如：已电话联系客户，确认补交材料时间" /></div>
          <div className="space-y-2"><Label htmlFor="mobile-progress-date">记录日期</Label><Input id="mobile-progress-date" type="date" required value={form.progressDate} onChange={(event) => setForm({ ...form, progressDate: event.target.value })} /></div>
          <details className="space-y-2">
            <summary className="cursor-pointer text-sm text-muted-foreground">详细说明（可选）</summary>
            <Textarea aria-label="详细说明（可选）" maxLength={8000} value={form.details}
              onChange={(event) => setForm({ ...form, details: event.target.value })} />
          </details>
          {error && <p role="alert" className="text-xs text-rose-700">{error}</p>}
          {uncertain && !readPending && <button type="button" onClick={acknowledge} className="text-xs font-semibold text-primary">已核对订单，继续操作</button>}
        </form>
      </DialogContent>
    </Dialog>
    <ConfirmDialog open={discardProgress} onOpenChange={setDiscardProgress}
      title="放弃未保存的跟进？" description="当前填写内容尚未保存，关闭后将无法恢复。"
      confirmLabel="放弃并关闭" destructive pending={false}
      onConfirm={() => { setDiscardProgress(false); setProgressOpen(false); setForm(blankProgress()); }} />
  </>;
}
