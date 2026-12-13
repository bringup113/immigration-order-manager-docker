/* eslint-disable react-hooks/set-state-in-effect */
"use client";

import { localDateKey as today } from "@/lib/calendar-date";
import { OrderDetailHeader } from "@/components/order-detail-header";
import type { CashFilter } from "@/lib/cash-refund";
import { useCallback, useEffect, useRef, useState } from "react";
import { useCurrentUser } from "@/components/current-user-provider";
import { ApiRequestError } from "@/lib/api-client";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { BlockingOperationOverlay } from "@/components/blocking-operation-overlay";
import { ErrorState, LoadingState } from "@/components/data-state";
import { ImagePreview } from "@/components/image-preview";
import { OrderDetailFinanceSection } from "@/components/order-detail-finance-section";
import { OrderDetailFinanceDialogs } from "@/components/order-detail-finance-dialogs";
import { OrderDetailClosureDialog } from "@/components/order-detail-closure-dialog";
import { OrderDetailPeopleSection } from "@/components/order-detail-people-section";
import { OrderDetailCommonSection } from "@/components/order-detail-common-section";
import { OrderDetailWorkflowSection } from "@/components/order-detail-workflow-section";
import { OrderDetailWorkflowDialogs } from "@/components/order-detail-workflow-dialogs";
import { OrderDetailPeopleDialogs } from "@/components/order-detail-people-dialogs";
import {
  type OrderDetailConfirmation,
  type OrderDetailData,
  type OrderDetailDialog,
} from "@/components/order-detail-types";
import {
  formatFileSize,
  type Row,
} from "@/components/order-detail-ui";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { OrderDetailTab } from "@/lib/api-contracts";
import { useOrderPeopleMaterials } from "@/hooks/use-order-people-materials";
import { useOrderWorkflowActions } from "@/hooks/use-order-workflow-actions";
import { useOrderFinanceActions } from "@/hooks/use-order-finance-actions";
import { useOrderLifecycleActions } from "@/hooks/use-order-lifecycle-actions";

export function OrderDetail({ orderNo, initialTab = "workflow" }: { orderNo: string; initialTab?: OrderDetailTab }) {
  const [data, setData] = useState<OrderDetailData | null>(null);
  const currencies = data?.availableCurrencies ?? [];
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [dialog, setDialog] = useState<OrderDetailDialog>(null);
  const [loadedTab, setLoadedTab] = useState("");
  const [activeTab, setActiveTab] = useState<string>(initialTab);
  const [selectedApplicantId, setSelectedApplicantId] = useState("");
  const [message, setMessage] = useState("");
  const [previewFile, setPreviewFile] = useState<Row | null>(null);
  const { user } = useCurrentUser();
  const permissions = user.permissions;
  const permissionsLoaded = true;
  const [confirmation, setConfirmation] =
    useState<OrderDetailConfirmation | null>(null);
  const [confirmationReason, setConfirmationReason] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [showVoidedCash, setShowVoidedCash] = useState(false);

  const [historyPage, setHistoryPage] = useState(1);
  const [cashPage, setCashPage] = useState(1);
  const [cashDirection, setCashDirection] = useState<CashFilter>("");
  const {
    orderNotes,
    notesNotice,
    signedAt,
    signedDateNotice,
    closure,
    setClosure,
    syncOrderDrafts,
    changeOrderNotes,
    changeSignedAt,
    saveOrderNotes,
    saveSignedAt,
    updateOrderStatus,
    openClosure,
    saveClosure,
    reopenClosedOrder,
  } = useOrderLifecycleActions({
    data,
    today,
    act,
    run,
    setDialog,
    setMessage,
    askConfirmation,
  });
  const readController = useRef<AbortController | null>(null);
  const needsClosure = dialog === "close";
  const load = useCallback(async () => {
    readController.current?.abort();
    const controller = new AbortController();
    readController.current = controller;
    setLoading(true);
    setError("");
    try {
      const response = await fetch(
        `/api/orders/${encodeURIComponent(orderNo)}?${new URLSearchParams({ section: activeTab, closure: needsClosure ? "1" : "0", historyPage: String(historyPage), cashPage: String(cashPage), cashDirection, cashStatus: showVoidedCash ? "all" : "active" })}`,
        { cache: "no-store", signal: controller.signal },
      );
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "读取失败");
      if (controller.signal.aborted) return;
      setData(result);
      setLoadedTab(activeTab);
      syncOrderDrafts(result.order);
      setSelectedApplicantId((current) =>
        result.applicants.some((item: Row) => item.id === current)
          ? current
          : String(
              result.applicants.find(
                (item: Row) => item.applicant_type === "MAIN",
              )?.id ||
                result.applicants[0]?.id ||
                "",
            ),
      );
    } catch (reason) {
      if (!controller.signal.aborted)
        setError(reason instanceof Error ? reason.message : "读取失败");
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [
    orderNo,
    activeTab,
    needsClosure,
    historyPage,
    cashPage,
    cashDirection,
    showVoidedCash,
    syncOrderDrafts,
  ]);
  useEffect(() => {
    void load();
    return () => readController.current?.abort();
  }, [load]);
  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab, orderNo]);
  useEffect(() => {
    if (
      permissionsLoaded &&
      activeTab === "finance" &&
      !permissions.includes("*") &&
      !permissions.includes("finance.read")
    )
      setActiveTab("workflow");
  }, [activeTab, permissions, permissionsLoaded]);

  async function act(payload: unknown) {
    setMessage("");
    const response = await fetch(`/api/orders/${encodeURIComponent(orderNo)}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        ...(payload as Record<string, unknown>),
        expectedVersion: Number(data?.order.version || 1),
      }),
    });
    const result = await response.json();
    if (!response.ok) {
      if (response.status === 409) await load();
      throw new ApiRequestError(result.error || "保存失败", response.status);
    }
    await load();
  }
  async function run(payload: unknown, close = false) {
    try {
      await act(payload);
      if (close) setDialog(null);
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : "保存失败");
    }
  }
  function askConfirmation(value: OrderDetailConfirmation) {
    setConfirmationReason("");
    setMessage("");
    setConfirmation(value);
  }

  async function confirmAction() {
    if (!confirmation) return;
    setConfirming(true);
    try {
      await confirmation.onConfirm(confirmationReason.trim());
      setConfirmation(null);
      setConfirmationReason("");
    } catch (reason) {
      if (reason instanceof ApiRequestError && reason.status === 422) {
        setConfirmation({
          ...confirmation,
          confirmLabel: "按原金额恢复",
          onConfirm: (text) => confirmation.onConfirm(text, true),
        });
      }
      setMessage(reason instanceof Error ? reason.message : "操作失败");
    } finally {
      setConfirming(false);
    }
  }

  const {
    selectedApplicant,
    fileNotice,
    uploadingMaterialId,
    editingMaterialId,
    setEditingMaterialId,
    editingApplicantId,
    setEditingApplicantId,
    material,
    setMaterial,
    applicant,
    setApplicant,
    mrzReview,
    setMrzReview,
    scanningPassport,
    passportProgress,
    uploadMaterialFile,
    replaceMaterialFile,
    changeMaterialFileStatus,
    addMaterial,
    editMaterial,
    removeMaterial,
    saveMaterial,
    openApplicant,
    scanCurrentPassport,
    confirmMrzReview,
    saveApplicant,
    removeApplicant,
  } = useOrderPeopleMaterials({
    orderNo,
    data,
    selectedApplicantId,
    permissions,
    act,
    load,
    setDialog,
    setMessage,
    askConfirmation,
  });

  const {
    editingStepId,
    setEditingStepId,
    editingTaskId,
    setEditingTaskId,
    progress,
    setProgress,
    step,
    setStep,
    task,
    setTask,
    taskRelatedItems,
    openProgress,
    saveProgress,
    openStep,
    saveStep,
    removeStep,
    updateStepStatus,
    moveStep,
    openTask,
    saveTask,
    removeTask,
    toggleTask,
    completeFollowUp,
  } = useOrderWorkflowActions({
    data,
    permissions,
    today,
    act,
    run,
    setDialog,
    setMessage,
    askConfirmation,
  });

  const {
    editingPlanId,
    setEditingPlanId,
    editingCashId,
    setEditingCashId,
    plan,
    setPlan,
    cash,
    setCash,
    matchingPlans,
    cashValuesValid,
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
  } = useOrderFinanceActions({
    data,
    currencies: currencies,
    act,
    run,
    setActiveTab,
    setDialog,
    setMessage,
    askConfirmation,
  });

  if (error) return <ErrorState message={error} />;
  if (!data) return <LoadingState />;
  const order = data.order;
  const can = (permission: string) =>
    permissions.includes("*") || permissions.includes(permission);
  const receivable = data.plans.filter(
    (item) => item.plan_type === "RECEIVABLE",
  );
  const payable = data.plans.filter((item) => item.plan_type === "PAYABLE");
  const applicantMaterials = data.materials.filter(
    (item) => item.applicant_id === selectedApplicant?.id,
  );
  const commonMaterials = data.materials.filter((item) => !item.applicant_id);
  const activeCashEntries = data.cashEntries.filter(
    (item) => item.status !== "VOIDED",
  );

  const switchingTab = loadedTab !== activeTab;
  return (
    <>
      <OrderDetailHeader
        data={data}
        can={can}
        signedAt={signedAt}
        signedDateNotice={signedDateNotice}
        orderNotes={orderNotes}
        notesNotice={notesNotice}
        changeSignedAt={changeSignedAt}
        saveSignedAt={saveSignedAt}
        changeOrderNotes={changeOrderNotes}
        saveOrderNotes={saveOrderNotes}
        assignOwner={(ownerUserId) => void run({ action: "assignOwner", ownerUserId })}
        updateOrderStatus={updateOrderStatus}
        openProgress={openProgress}
        openCash={openCash}
        openClosure={openClosure}
        reopenClosedOrder={reopenClosedOrder}
      />
      {message && (
        <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          {message}
        </div>
      )}

      <section className="panel mt-4 overflow-hidden" aria-busy={loading || switchingTab}>
        <Tabs value={activeTab} onValueChange={setActiveTab} className="gap-0">
          <div className="detail-tabs-nav overflow-x-auto overflow-y-hidden p-4 pb-0 md:overflow-visible">
            <TabsList
              className="detail-tabs-list grid w-full min-w-[540px] md:min-w-0"
              style={{
                gridTemplateColumns: `repeat(${can("finance.read") ? 4 : 3}, minmax(0, 1fr))`,
              }}
            >
              <TabsTrigger className="tab-trigger" value="workflow">
                办理与跟进
              </TabsTrigger>
              {can("finance.read") && (
                <TabsTrigger className="tab-trigger" value="finance">
                  订单收支
                </TabsTrigger>
              )}
              <TabsTrigger className="tab-trigger" value="people">
                申请人与材料
              </TabsTrigger>
              <TabsTrigger className="tab-trigger" value="common">
                合同与付款
              </TabsTrigger>
            </TabsList>
          </div>
          <div className="relative mx-4 h-0">
            {loading && (
              <span role="status" className="absolute inset-x-0 top-1 h-0.5 animate-pulse bg-primary/40">
                <span className="sr-only">正在加载订单明细</span>
              </span>
            )}
          </div>
          {switchingTab ? (
            <div className="min-h-64 p-4"><LoadingState /></div>
          ) : (
            <>
              <OrderDetailWorkflowSection
                loading={loading}
                steps={data.steps}
                tasks={data.tasks}
                progress={data.progress}
                historyPage={historyPage}
                historyHasMore={data.historyHasMore}
                today={today()}
                active={order.status === "ACTIVE"}
                showOwners={Boolean(order.multiple_owners)}
                canWriteOrders={can("orders.write")}
                canOverrideOrders={can("orders.override")}
                canReadTasks={can("tasks.read")}
                canWriteTasks={can("tasks.write")}
                onAddStep={() => openStep()}
                onMoveStep={moveStep}
                onEditStep={openStep}
                onDeleteStep={(row) => void removeStep(row)}
                onStepStatusChange={(row, status) =>
                  void updateStepStatus(row, status)
                }
                onAddTask={() => openTask()}
                onToggleTask={toggleTask}
                onEditTask={openTask}
                onDeleteTask={(row) => void removeTask(row)}
                onCompleteFollowUp={completeFollowUp}
                onHistoryPageChange={setHistoryPage}
              />

              {can("finance.read") && (
                <OrderDetailFinanceSection
                  orderNo={orderNo}
                  version={Number(order.version)}
                  reloadRefunds={() => {
                    if (cashDirection || cashPage !== 1) {
                      setCashDirection("");
                      setCashPage(1);
                    } else {
                      void load();
                    }
                  }}
                  loading={loading}
                  summary={{
                    plannedReceivable: data.plannedReceivableBaseMinor,
                    plannedPayable: data.plannedPayableBaseMinor,
                    received: data.receivedBaseMinor,
                    paid: data.paidBaseMinor,
                    profit: data.balanceBaseMinor,
                    closed: order.status === "COMPLETED",
                  }}
                  cashDirection={cashDirection}
                  onCashDirection={(direction) => { setCashDirection(direction); setCashPage(1); }}
                  plans={data.plans}
                  receivable={receivable}
                  payable={payable}
                  cashEntries={data.cashEntries}
                  activeCashEntries={activeCashEntries}
                  cashHasMore={data.cashHasMore}
                  cashPage={cashPage}
                  showVoidedCash={showVoidedCash}
                  canWrite={can("finance.write")}
                  canRestore={can("finance.restore")}
                  onAddPlan={() => openPlan()}
                  onMovePlan={(row, direction) =>
                    void run({ action: "movePlan", planId: row.id, direction })
                  }
                  onEditPlan={openPlan}
                  onDeletePlan={(row) => void removePlan(row)}
                  currencies={currencies}
                  onRegister={openCashDraft}
                  onEditCash={openCash}
                  onVoidCash={(row) => void voidCash(row)}
                  onRestoreCash={(row) => void restoreCash(row)}
                  onToggleVoided={() => {
                    setShowVoidedCash((value) => !value);
                    setCashPage(1);
                  }}
                  onCashPageChange={setCashPage}
                />
              )}

              <OrderDetailPeopleSection
                applicants={data.applicants}
                selectedApplicant={selectedApplicant}
                applicantMaterials={applicantMaterials}
                materialFiles={data.materialFiles}
                uploadingMaterialId={uploadingMaterialId}
                fileNotice={fileNotice}
                scanningPassport={scanningPassport}
                canWriteApplicants={can("applicants.write")}
                canScanMrz={can("applicants.mrz")}
                canReadMaterials={can("materials.read")}
                canWriteMaterials={can("materials.write")}
                canDownloadMaterials={can("materials.download")}
                onAddApplicant={() => openApplicant()}
                onSelectApplicant={setSelectedApplicantId}
                onEditApplicant={openApplicant}
                onDeleteApplicant={(row) => void removeApplicant(row)}
                onScanPassport={() => void scanCurrentPassport()}
                materialHandlers={{
                  onAdd: () => addMaterial(String(selectedApplicant?.id || "")),
                  onEdit: editMaterial,
                  onDelete: (row) => void removeMaterial(row),
                  onUpload: (materialId, file) =>
                    void uploadMaterialFile(materialId, file),
                  onReplace: replaceMaterialFile,
                  onPreview: setPreviewFile,
                  onVoidFile: (fileId, fileName, version) =>
                    changeMaterialFileStatus(fileId, fileName, version, "VOID"),
                }}
              />

              <OrderDetailCommonSection
                canRead={can("materials.read")}
                canEdit={can("materials.write")}
                canDownload={can("materials.download")}
                notice={fileNotice}
                materials={commonMaterials}
                files={data.materialFiles}
                uploadingMaterialId={uploadingMaterialId}
                onAdd={() => addMaterial("")}
                onEdit={editMaterial}
                onDelete={(row) => void removeMaterial(row)}
                onUpload={(materialId, file) =>
                  void uploadMaterialFile(materialId, file)
                }
                onReplace={replaceMaterialFile}
                onPreview={setPreviewFile}
                onVoidFile={(fileId, fileName, version) =>
                  changeMaterialFileStatus(fileId, fileName, version, "VOID")
                }
              />
            </>
          )}
        </Tabs>
      </section>

      <ConfirmDialog
        open={Boolean(confirmation)}
        onOpenChange={(open) => {
          if (!open && !confirming) {
            setConfirmation(null);
            setConfirmationReason("");
          }
        }}
        title={confirmation?.title || "确认操作"}
        description={confirmation?.description || ""}
        confirmLabel={confirmation?.confirmLabel}
        pendingLabel={confirmation?.pendingLabel}
        pending={confirming}
        destructive={confirmation?.destructive}
        reasonLabel={confirmation?.reasonLabel}
        reasonPlaceholder={confirmation?.reasonPlaceholder}
        reasonValue={confirmationReason}
        onReasonChange={setConfirmationReason}
        error={message || undefined}
        onConfirm={() => void confirmAction()}
      />

      <Dialog
        open={Boolean(previewFile)}
        onOpenChange={(open) => !open && setPreviewFile(null)}
      >
        <DialogContent className="h-[90vh] grid-rows-[auto_minmax(0,1fr)] overflow-hidden sm:max-w-5xl">
          <DialogHeader>
            <DialogTitle className="pr-8">文件预览</DialogTitle>
            <DialogDescription className="truncate">
              {previewFile
                ? `${String(previewFile.stored_name)} · ${formatFileSize(Number(previewFile.size_bytes))}`
                : ""}
            </DialogDescription>
          </DialogHeader>
          <div className="min-h-0 overflow-hidden rounded-xl border bg-slate-100">
            {previewFile &&
              (String(previewFile.mime_type).startsWith("image/") ? (
                <ImagePreview
                  key={String(previewFile.id)}
                  src={`/api/material-files/${encodeURIComponent(String(previewFile.id))}`}
                  alt={String(previewFile.stored_name)}
                />
              ) : (
                <iframe
                  key={String(previewFile.id)}
                  src={`/api/material-files/${encodeURIComponent(String(previewFile.id))}`}
                  title={`预览 ${String(previewFile.stored_name)}`}
                  className="h-full w-full bg-white"
                />
              ))}
          </div>
        </DialogContent>
      </Dialog>

      <OrderDetailClosureDialog
        activeDialog={dialog}
        closureCheck={data.closureCheck}
        closure={closure}
        onClosureChange={setClosure}
        canReadFinance={can("finance.read")}
        canOverride={can("orders.override")}
        loading={loading}
        message={message}
        onClose={() => setDialog(null)}
        onSave={saveClosure}
      />

      <OrderDetailFinanceDialogs
        activeDialog={switchingTab ? null : dialog}
        message={message}
        currencies={currencies}
        currenciesLoading={loading}
        editingCashId={editingCashId}
        cash={cash}
        matchingPlans={matchingPlans}
        cashValuesValid={cashValuesValid}
        onCashChange={setCash}
        onCashValueChange={changeCashValue}
        onCashCurrencyChange={changeCashCurrency}
        onCloseCash={() => {
          setDialog(null);
          setEditingCashId("");
        }}
        onSaveCash={saveCashEntry}
        editingPlanId={editingPlanId}
        plan={plan}
        onPlanChange={setPlan}
        onClosePlan={() => {
          setDialog(null);
          setEditingPlanId("");
        }}
        onSavePlan={savePlan}
      />

      <OrderDetailPeopleDialogs
        activeDialog={dialog}
        applicants={data.applicants}
        editingMaterialId={editingMaterialId}
        material={material}
        onMaterialChange={setMaterial}
        onCloseMaterial={() => {
          setDialog(null);
          setEditingMaterialId("");
        }}
        onSaveMaterial={saveMaterial}
        editingApplicantId={editingApplicantId}
        applicant={applicant}
        onApplicantChange={setApplicant}
        onCloseApplicant={() => {
          setDialog(null);
          setEditingApplicantId("");
        }}
        onSaveApplicant={saveApplicant}
        mrzReview={mrzReview}
        onMrzReviewChange={setMrzReview}
        onCloseMrz={() => {
          setDialog(null);
          setMrzReview(null);
        }}
        onConfirmMrz={confirmMrzReview}
        message={message}
      />
      <OrderDetailWorkflowDialogs
        activeDialog={dialog}
        message={message}
        progress={progress}
        onProgressChange={setProgress}
        onCloseProgress={() => setDialog(null)}
        onSaveProgress={saveProgress}
        editingStepId={editingStepId}
        step={step}
        onStepChange={setStep}
        onCloseStep={() => {
          setDialog(null);
          setEditingStepId("");
        }}
        onSaveStep={saveStep}
        editingTaskId={editingTaskId}
        task={task}
        onTaskChange={setTask}
        assignableUsers={data.assignableUsers}
        taskRelatedItems={taskRelatedItems}
        onCloseTask={() => {
          setDialog(null);
          setEditingTaskId("");
        }}
        onSaveTask={saveTask}
      />
      <BlockingOperationOverlay
        progress={passportProgress ?? (uploadingMaterialId ? { stage: "archiving", uploadOnly: true } : null)}
      />
    </>
  );
}
