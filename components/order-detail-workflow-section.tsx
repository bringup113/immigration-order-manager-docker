"use client";

import {
  Ellipsis,
  ArrowDown,
  ArrowUp,
  CalendarClock,
  CheckCircle2,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { DropdownMenu } from "radix-ui";
import { EmptyState } from "@/components/data-state";
import type { Row } from "@/components/order-detail-ui";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { TabsContent } from "@/components/ui/tabs";

const menuItem = "flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-sm outline-none focus:bg-accent data-disabled:pointer-events-none data-disabled:opacity-40";

const stepLabel: Record<string, string> = {
  PENDING: "待开始",
  IN_PROGRESS: "进行中",
  COMPLETED: "已完成",
  SKIPPED: "已跳过",
};

const taskPriorityLabel: Record<string, string> = {
  LOW: "低",
  MEDIUM: "普通",
  HIGH: "高",
};

type Props = {
  loading: boolean;
  active: boolean;
  showOwners: boolean;
  steps: Row[];
  tasks: Row[];
  progress: Row[];
  historyPage: number;
  historyHasMore: boolean;
  today: string;
  canWriteOrders: boolean;
  canOverrideOrders: boolean;
  canReadTasks: boolean;
  canWriteTasks: boolean;
  onAddStep: () => void;
  onMoveStep: (row: Row, direction: "UP" | "DOWN") => void;
  onEditStep: (row: Row) => void;
  onDeleteStep: (row: Row) => void;
  onStepStatusChange: (row: Row, status: string) => void;
  onAddTask: () => void;
  onToggleTask: (row: Row, status: "OPEN" | "COMPLETED") => void;
  onEditTask: (row: Row) => void;
  onDeleteTask: (row: Row) => void;
  onCompleteFollowUp: (row: Row) => void;
  onHistoryPageChange: (page: number) => void;
};

export function OrderDetailWorkflowSection({
  loading,
  active,
  showOwners,
  steps,
  tasks,
  progress,
  historyPage,
  historyHasMore,
  today,
  canWriteOrders,
  canOverrideOrders,
  canReadTasks,
  canWriteTasks,
  onAddStep,
  onMoveStep,
  onEditStep,
  onDeleteStep,
  onStepStatusChange,
  onAddTask,
  onToggleTask,
  onEditTask,
  onDeleteTask,
  onCompleteFollowUp,
  onHistoryPageChange,
}: Props) {
  const currentStep = steps.find((step) => step.status === "IN_PROGRESS");
  return (
    <TabsContent value="workflow" className="m-0 p-4">
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(340px,2fr)]">
        <section className="min-w-0 rounded-xl border p-4">
          <div className="mb-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div>
              <h3 className="font-semibold">办理流程</h3>
              <p className="mt-1 text-sm text-slate-500 wrap-anywhere">
                {currentStep?.name
                  ? `当前 · ${currentStep.name}`
                  : `共 ${steps.length} 个步骤`}
              </p>
            </div>
            {canWriteOrders && (
              <Button variant="outline" onClick={onAddStep}>
                <Plus size={16} /> 增加步骤
              </Button>
            )}
          </div>

          {steps.length === 0 ? (
            <EmptyState
              title="暂无流程步骤"
              description="可以为这张订单添加专属步骤。"
            />
          ) : (
            <div className="space-y-1">
              {steps.map((row, index) => (
                <div
                  key={String(row.id)}
                  className={`grid gap-2 rounded-xl border px-3 py-3 md:grid-cols-[36px_minmax(0,1fr)_auto_108px] md:items-center ${
                    row.status === "IN_PROGRESS" ? "border-blue-200 bg-accent/60" : "border-transparent hover:bg-muted/50"
                  }`}
                >
                  <span
                    className={`grid size-8 place-items-center rounded-lg text-sm ${
                      row.status === "COMPLETED"
                        ? "bg-emerald-50 text-emerald-700"
                        : row.status === "IN_PROGRESS"
                          ? "bg-primary text-white"
                          : "bg-slate-100 text-slate-500"
                    }`}
                  >
                    {row.status === "COMPLETED" ? (
                      <CheckCircle2 size={19} />
                    ) : (
                      index + 1
                    )}
                  </span>
                  <div>
                    <b className="text-sm wrap-anywhere">{String(row.name)}</b>
                    <p className="mt-1 text-xs text-slate-500">
                      {Boolean(row.required) ? "必办" : "选办"}
                      {row.due_date ? ` · 预计 ${row.due_date}` : " · 未设日期"}
                    </p>
                  </div>
                  {canWriteOrders ? (
                    <>
                      <div className="flex items-center gap-1">
                        {active && row.status === "IN_PROGRESS" && (
                          <Button size="sm" disabled={loading} onClick={() => onStepStatusChange(row, "COMPLETED")}>
                            完成此步
                          </Button>
                        )}
                        <DropdownMenu.Root>
                          <DropdownMenu.Trigger asChild>
                            <Button variant="ghost" size="icon-sm" disabled={loading}
                              aria-label={`更多步骤操作 · ${row.name}`}>
                              <Ellipsis size={17} />
                            </Button>
                          </DropdownMenu.Trigger>
                          <DropdownMenu.Portal>
                            <DropdownMenu.Content align="end" sideOffset={4}
                              className="z-50 min-w-32 rounded-xl border bg-white p-1 shadow-lg">
                              <DropdownMenu.Item className={menuItem} onSelect={() => onEditStep(row)}>
                                <Pencil size={15} /> 修改
                              </DropdownMenu.Item>
                              <DropdownMenu.Item className={menuItem} disabled={index === 0} onSelect={() => onMoveStep(row, "UP")}>
                                <ArrowUp size={15} /> 上移
                              </DropdownMenu.Item>
                              <DropdownMenu.Item className={menuItem} disabled={index === steps.length - 1} onSelect={() => onMoveStep(row, "DOWN")}>
                                <ArrowDown size={15} /> 下移
                              </DropdownMenu.Item>
                              <DropdownMenu.Separator className="my-1 h-px bg-border" />
                              <DropdownMenu.Item className={menuItem + " text-rose-600"} onSelect={() => onDeleteStep(row)}>
                                <Trash2 size={15} /> 删除
                              </DropdownMenu.Item>
                            </DropdownMenu.Content>
                          </DropdownMenu.Portal>
                        </DropdownMenu.Root>
                      </div>
                      <Select
                        value={String(row.status)}
                        onValueChange={(status) =>
                          onStepStatusChange(row, status)
                        }
                      >
                        <SelectTrigger aria-label={`步骤状态 · ${row.name}`} className="w-full bg-white">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {Object.entries(stepLabel)
                            .filter(
                              ([value]) =>
                                value !== "SKIPPED" ||
                                !Boolean(row.required) ||
                                canOverrideOrders,
                            )
                            .map(([value, label]) => (
                              <SelectItem key={value} value={value}>
                                {label}
                              </SelectItem>
                            ))}
                        </SelectContent>
                      </Select>
                    </>
                  ) : (
                    <>
                      <span />
                      <Badge variant="outline">
                        {stepLabel[String(row.status)] || String(row.status)}
                      </Badge>
                    </>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        <div className="workflow-side-column min-w-0 space-y-4">
          {canReadTasks && (
            <section className="min-w-0 rounded-xl border p-4">
              <div className="mb-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                <div>
                  <h3 className="font-semibold">订单待办</h3>
                  <p className="mt-1 text-sm text-slate-500">
                    {tasks.filter((task) => task.status !== "COMPLETED").length} 项未完成
                  </p>
                </div>
                {canWriteTasks && (
                  <Button variant="outline" onClick={onAddTask}>
                    <Plus size={16} /> 新增待办
                  </Button>
                )}
              </div>
              {tasks.length === 0 ? (
                <p className="rounded-lg bg-muted/50 py-4 text-center text-sm text-muted-foreground">暂无订单待办</p>
              ) : (
                <div className="grid gap-3 lg:grid-cols-2">
                  {tasks.map((row) => {
                    const completed = row.status === "COMPLETED";
                    const overdue = !completed && String(row.due_date) < today;
                    return (
                      <div
                        key={String(row.id)}
                        className={`rounded-2xl border p-4 ${
                          completed
                            ? "bg-slate-50"
                            : overdue
                              ? "border-rose-200 bg-rose-50/40"
                              : ""
                        }`}
                      >
                        <div className="flex items-start gap-3">
                          <button
                            type="button"
                            disabled={!canWriteTasks}
                            onClick={() =>
                              onToggleTask(
                                row,
                                completed ? "OPEN" : "COMPLETED",
                              )
                            }
                            className={`mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg border ${
                              completed
                                ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                                : "border-slate-200 bg-white text-slate-400"
                            }`}
                            aria-label={completed ? "重新打开待办" : "完成待办"}
                          >
                            <CheckCircle2 size={17} />
                          </button>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <b
                                className={
                                  completed ? "wrap-anywhere text-slate-400 line-through" : "wrap-anywhere"
                                }
                              >
                                {String(row.title)}
                              </b>
                              <Badge
                                variant="outline"
                                className={
                                  row.priority === "HIGH"
                                    ? "border-rose-200 text-rose-700"
                                    : ""
                                }
                              >
                                {taskPriorityLabel[String(row.priority)] ||
                                  row.priority}
                              </Badge>
                            </div>
                            <p
                              className={`mt-1 text-xs ${
                                overdue
                                  ? "font-medium text-rose-700"
                                  : "text-slate-500"
                              }`}
                            >
                              {overdue
                                ? "已逾期"
                                : completed
                                  ? "已完成"
                                  : "截止"}{" "}
                              · {String(row.due_date)}{showOwners && ` · ${row.owner_name}`}
                            </p>
                            {row.related_type && (
                              <p className="mt-1 text-xs text-slate-400">
                                已关联订单资料
                              </p>
                            )}
                          </div>
                          {canWriteTasks && (
                            <>
                              <Button
                                variant="ghost"
                                size="icon-sm"
                                onClick={() => onEditTask(row)}
                                title="修改待办"
                              >
                                <Pencil size={15} />
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon-sm"
                                className="text-rose-600"
                                onClick={() => onDeleteTask(row)}
                                title="删除待办"
                              >
                                <Trash2 size={15} />
                              </Button>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          <section className="min-w-0 rounded-xl border p-4">
            <h3 className="mb-4 font-semibold">跟进记录</h3>
            {progress.length === 0 ? (
              <p className="rounded-lg bg-muted/50 py-4 text-center text-sm text-muted-foreground">暂无跟进记录</p>
            ) : (
              <div className="space-y-4">
                {progress.map((row) => {
                  const dueDate = String(row.follow_up_date || "");
                  const done = Boolean(row.follow_up_done);
                  const overdue = Boolean(dueDate) && !done && dueDate < today;
                  return (
                    <div key={String(row.id)} className="flex gap-4">
                      <span className="mt-1 grid size-9 shrink-0 place-items-center rounded-xl bg-accent text-primary">
                        <CalendarClock size={17} />
                      </span>
                      <div className="min-w-0 flex-1 border-b pb-4 wrap-anywhere">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-xs text-slate-400">
                            {String(row.progress_date)}
                            {Boolean(row.pinned) && " · 已置顶"}
                          </p>
                          {dueDate && (
                            <Badge
                              variant="outline"
                              className={`px-2 py-0 text-[11px] ${
                                done
                                  ? "border-slate-200 text-slate-500"
                                  : overdue
                                    ? "border-rose-200 bg-rose-50 text-rose-700"
                                    : "border-amber-200 bg-amber-50 text-amber-700"
                              }`}
                            >
                              {done
                                ? `跟进已完成 · ${dueDate}`
                                : overdue
                                  ? `跟进已逾期 · ${dueDate}`
                                  : `待跟进 · ${dueDate}`}
                            </Badge>
                          )}
                        </div>
                        <p className="mt-1 font-semibold">
                          {String(row.title)}
                        </p>
                        {row.details && (
                          <p className="mt-1 text-sm text-slate-500">
                            {String(row.details)}
                          </p>
                        )}
                        {row.next_action && (
                          <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
                            <p
                              className={`text-xs ${
                                done
                                  ? "text-slate-400 line-through"
                                  : overdue
                                    ? "text-rose-700"
                                    : "text-teal-700"
                              }`}
                            >
                              下一步：{String(row.next_action)}
                            </p>
                            {canWriteOrders && dueDate && !done && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => onCompleteFollowUp(row)}
                              >
                                <CheckCircle2 size={15} /> 完成跟进
                              </Button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            {(historyPage > 1 || historyHasMore) && (
              <div className="mt-4 flex flex-wrap items-center justify-end gap-2 text-xs">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={loading || historyPage === 1}
                  onClick={() => onHistoryPageChange(historyPage - 1)}
                >
                  上一页跟进
                </Button>
                <span>跟进第 {historyPage} 页</span>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={loading || !historyHasMore}
                  onClick={() => onHistoryPageChange(historyPage + 1)}
                >
                  下一页跟进
                </Button>
              </div>
            )}
          </section>
        </div>
      </div>
    </TabsContent>
  );
}
