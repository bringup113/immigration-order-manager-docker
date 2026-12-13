"use client";

import { useState } from "react";
import { Check, ChevronRight, Circle, Dot, MessageCircle } from "lucide-react";
import type { OrderDetailData } from "@/components/order-detail-types";
import { MobileWorkflowActions } from "@/components/mobile/mobile-workflow-actions";

const statusLabel: Record<string, string> = {
  NOT_STARTED: "待开始",
  PENDING: "待开始",
  IN_PROGRESS: "当前步骤",
  COMPLETED: "已完成",
  SKIPPED: "已跳过",
};

type Props = {
  data: OrderDetailData;
  orderNo: string;
  canWrite: boolean;
  canReadTasks: boolean;
  readPending: boolean;
  onReload: () => void;
  page: number;
  onPage: (page: number) => void;
};

export function MobileWorkflowSection({
  data, orderNo, canWrite, canReadTasks, readPending, onReload, page, onPage,
}: Props) {
  const [history, setHistory] = useState(page > 1);
  const [expanded, setExpanded] = useState(false);
  const { steps, tasks, order, progress } = data;
  const visibleNotes = history ? progress : progress.filter((item) => !item.is_creation).slice(0, 1);
  const current = steps.find((item) => item.status === "IN_PROGRESS");
  const next = current ?? steps.find((item) => item.status === "PENDING" || item.status === "NOT_STARTED");
  const position = next ? steps.indexOf(next) : steps.length - 1;
  const start = Math.max(0, position - 1);
  const visible = expanded ? steps : steps.slice(start, start + 2);
  const openTasks = tasks.filter((task) => task.status === "OPEN").length;
  const caption = current ? "当前步骤" : next ? "下一步骤" : "流程进度";
  const title = next?.name || (steps.length ? "全部办理步骤已完成" : "尚未设置流程");

  return (
    <>
      <article className="ios-focus">
        <p className="ios-label"><Dot size={14} strokeWidth={6} />{caption}</p>
        <h3>{title}</h3>
        {next && (
          <p className="ios-due">
            {order.status === "PAUSED" ? "订单已暂停" : next.due_date
              ? <time dateTime={String(next.due_date)}>预计完成 · {String(next.due_date).slice(5)}</time>
              : "未设预计日期"}
          </p>
        )}
        {canWrite && (
          <MobileWorkflowActions orderNo={orderNo} order={order} steps={steps}
            readPending={readPending} onReload={onReload} />
        )}
      </article>
      <div className="ios-section-head">
        <h2>{history ? "跟进记录" : "最近跟进"}</h2>
        {(progress.length > 0 || page > 1) && (
          <button type="button" aria-expanded={history} onClick={() => {
            if (history && page > 1) onPage(1);
            setHistory(!history);
          }}>{history ? "收起" : "查看记录"}</button>
        )}
      </div>
      <div className="ios-group">
        {visibleNotes.length ? visibleNotes.map((entry) => (
          <div key={String(entry.id)} className="ios-row">
            <span className="ios-icon-tile"><MessageCircle size={16} /></span>
            <div className="ios-row-body">
              <strong className={history ? "" : "truncate"}>{entry.title}</strong>
              {history && entry.details && <p className="whitespace-pre-wrap">{entry.details}</p>}
              {history && entry.next_action && (
                <p>下一步 · {entry.next_action} {entry.follow_up_date}</p>
              )}
            </div>
            <time className="ios-helper shrink-0" dateTime={String(entry.progress_date)}>
              {String(entry.progress_date).slice(history ? 0 : 5)}
            </time>
          </div>
        )) : <p className="ios-empty">暂无跟进记录</p>}
        {history && (data.historyHasMore || page > 1) && (
          <div className="flex justify-between border-t px-3 text-xs text-primary">
            <button className="min-h-11 disabled:opacity-40" disabled={page <= 1 || readPending} onClick={() => onPage(page - 1)}>上一页跟进</button>
            <button className="min-h-11 disabled:opacity-40" disabled={!data.historyHasMore || readPending} onClick={() => onPage(page + 1)}>下一页跟进</button>
          </div>
        )}
      </div>
      <div className="ios-section-head">
        <h2>办理流程</h2>
        {steps.length > 0 && (
          <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
            {expanded ? "收起" : "全部步骤"}
          </button>
        )}
      </div>
      <ol className="ios-group ios-timeline">
        {!steps.length && <li className="ios-empty">暂无流程步骤</li>}
        {visible.map((step) => {
          const state = String(step.status);
          const done = state === "COMPLETED" || state === "SKIPPED";
          const active = state === "IN_PROGRESS";
          const Icon = done ? Check : active ? Dot : Circle;
          return (
            <li className="ios-row" key={String(step.id)}>
              <span className={`ios-icon-tile ${done ? "ios-in" : active ? "" : "ios-waiting"}`}>
                <Icon size={active ? 19 : 13} strokeWidth={active ? 6 : 2} />
              </span>
              <div className="ios-row-body">
                <strong>{step.name}</strong>
                {expanded && step.due_date && <p>预计 {step.due_date}</p>}
              </div>
              <span className={`ios-tag ${done ? "ios-green" : active ? "ios-blue" : ""}`}>
                {statusLabel[state] || state}
              </span>
            </li>
          );
        })}
      </ol>
      {canReadTasks && (
        <details className="ios-group mt-3">
          <summary className="ios-row cursor-pointer list-none">
            <span className="ios-icon-tile"><Check size={15} /></span>
            <span className="ios-row-body"><strong>订单待办</strong></span>
            <span className="ios-tag">{openTasks} 项待处理</span>
            <ChevronRight className="ios-chev" size={13} />
          </summary>
          {!tasks.length && <p className="ios-empty">暂无待办</p>}
          {tasks.map((task) => (
            <div key={String(task.id)} className="ios-row">
              <div className="ios-row-body">
                <strong>{task.title}</strong>
                <p>{task.due_date}{order.multiple_owners && ` · ${task.owner_name}`}</p>
              </div>
              <span className="ios-tag">{task.status === "COMPLETED" ? "已完成" : "待处理"}</span>
            </div>
          ))}
        </details>
      )}
    </>
  );
}
