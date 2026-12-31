import { MediaEnlarge } from "../../shared/MediaEnlarge";
import { isWorkspaceNameConflict } from "../../shared/stage-http";
import { searchHint } from "../../i18n/search-hints";
import { RobotLoading } from "../../shared/RobotRunner";
import { randomRequestId } from "../../shared/browser-crypto";
import {
  Archive,
  CircleAlert,
  FileCheck2,
  ImageOff,
  Search,
  Trash2,
  CircleX,
} from "lucide-react";
import { SegmentedControl } from "../../shared/SegmentedControl";
import { queuePreviewImage } from "./queue-client";
import { TaskRobot } from "./TaskCenter";
import { issueCopy } from "../../shared/issue-copy";
import { useEffect, useMemo, useState, useRef, useCallback } from "react";
import { locale, t } from "../../i18n/locale";
import {
  queueClient,
  queuePhases,
  activeCount,
  type QueuePhase,
  QueueRequestError,
  type QueueJob,
  type QueuePage,
  type QueueSummary,
  type QueueSource,
} from "./queue-client";
import { TASK_POLL_MS } from "./task-polling";
import type { PageSize } from "../../shared/types";
import { Pager, Modal } from "../../shared/components";
import { ModelNameField } from "../../shared/ModelNameField";
import { nameSuffix } from "./media";
import { QueueSixViews } from "./QueueSixViews";
import { availablePreviewViews } from "../../shared/preview-views";
import { schemaCopy } from "../../i18n/workbench-schema";
import { taskActionCopy } from "../../i18n/task-actions";
import "./task-center.css";
const phaseLabels: Record<QueuePhase, string> = {
  uploading: "上傳中",
  upload_failed: "上傳失敗",
  queued: "排隊中",
  running: "產生中",
  pending_review: "待儲存",
  failed: "失敗",
  saved: "已儲存",
  discarded: "已廢棄",
};
function jobLabel(job: QueueJob) {
  if (job.errorCode === "QUEUE_CANCELLED") return t("已取消");
  if (job.paused && job.phase === "queued") return schemaCopy("paused");
  if (job.executionState === "dispatching") return schemaCopy("dispatching");
  if (job.executionState === "verifying") return schemaCopy("verifying");
  return t(phaseLabels[job.phase]);
}
const phaseIsActive = (phase: QueuePhase) =>
  ["uploading", "queued", "running"].includes(phase);
const keepPagePoll = (data: QueuePage) => activeCount(data.summary) > 0;
const keepSummaryPoll = (data: QueueSummary) => data.active > 0;
const keepDetailPoll = (data: QueueJob) => phaseIsActive(data.phase);
function issueFor(cause: unknown) {
  return cause instanceof QueueRequestError
    ? cause
    : new QueueRequestError(
        cause instanceof Error ? cause.message : "Request failed.",
        "error",
      );
}
const sourceLabels = {
  image: "圖片",
  video: "影片",
  text: "文字",
  image_video: "圖片／影片",
} as const;

function statusStyle(phase: QueuePhase) {
  return phase === "pending_review"
    ? "ready"
    : phase === "uploading"
      ? "running"
      : phase === "upload_failed"
        ? "failed"
        : phase;
}
function jobStatusStyle(job: QueueJob) {
  return job.errorCode === "QUEUE_CANCELLED"
    ? "discarded"
    : statusStyle(job.phase);
}
function QueueTaskThumb({
  job,
  teamId,
  expectedTeamId,
}: {
  job: QueueJob;
  teamId?: string;
  expectedTeamId?: string;
}) {
  const host = useRef<HTMLSpanElement>(null);
  const [visible, setVisible] = useState(false);
  const [entry, setEntry] = useState<{ key: string; url: string }>();
  const previewView = availablePreviewViews(job.availableViews)[0]?.[0];
  const previewKey = JSON.stringify([
    teamId,
    expectedTeamId,
    job.jobId,
    job.attemptNo,
    job.phase,
    previewView,
  ]);
  useEffect(() => {
    if (!host.current) return;
    if (!("IntersectionObserver" in window)) {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: "100px" },
    );
    observer.observe(host.current);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (
      !visible ||
      !previewView ||
      !["pending_review", "saved"].includes(job.phase)
    )
      return;
    const ctrl = new AbortController();
    let next: string | undefined;
    void queuePreviewImage(
      job.jobId,
      job.attemptNo,
      previewView,
      teamId,
      ctrl.signal,
      expectedTeamId,
    )
      .then((blob) => {
        if (!ctrl.signal.aborted) {
          next = URL.createObjectURL(blob);
          setEntry({ key: previewKey, url: next });
        }
      })
      .catch(() => {});
    return () => {
      ctrl.abort();
      if (next) URL.revokeObjectURL(next);
    };
  }, [
    visible,
    job.jobId,
    job.attemptNo,
    job.phase,
    teamId,
    expectedTeamId,
    previewView,
    previewKey,
  ]);
  const phase = jobStatusStyle(job);
  return (
    <span ref={host} className="task-center-thumb" data-status={phase}>
      {previewView && entry?.key === previewKey ? (
        <MediaEnlarge src={entry.url} label={job.name} thumbnail />
      ) : phase === "queued" || phase === "running" ? (
        <TaskRobot running compact />
      ) : phase === "saved" ? (
        <FileCheck2 />
      ) : phase === "discarded" ? (
        <Archive />
      ) : phase === "failed" ? (
        <CircleAlert />
      ) : (
        <ImageOff />
      )}
    </span>
  );
}
type Reader<T> = (signal: AbortSignal) => Promise<T>;
function useQueueRead<T>(
  read: Reader<T>,
  enabled: boolean,
  keepPolling: (data: T) => boolean,
  interval = TASK_POLL_MS,
) {
  const [state, setState] = useState<{
    read: Reader<T>;
    data?: T;
    issue?: QueueRequestError;
  }>();
  useEffect(() => {
    if (!enabled) return;
    let timer: ReturnType<typeof setTimeout>;
    let inFlight: AbortController | undefined;
    let stopped = false;
    let last: T | undefined;
    async function refresh() {
      if (stopped || document.hidden || inFlight) return;
      const controller = new AbortController();
      inFlight = controller;
      try {
        const data = await read(controller.signal);
        if (!stopped && !controller.signal.aborted) {
          last = data;
          setState({ read, data });
        }
      } catch (cause) {
        if (!stopped && !controller.signal.aborted)
          setState({ read, data: last, issue: issueFor(cause) });
      } finally {
        if (inFlight !== controller) return;
        inFlight = undefined;
        if (!stopped && !document.hidden && (!last || keepPolling(last)))
          timer = setTimeout(refresh, interval);
      }
    }
    const visibility = () => {
      clearTimeout(timer);
      if (document.hidden) {
        inFlight?.abort();
        inFlight = undefined;
      } else void refresh();
    };
    document.addEventListener("visibilitychange", visibility);
    void refresh();
    return () => {
      stopped = true;
      clearTimeout(timer);
      inFlight?.abort();
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [read, enabled, keepPolling, interval]);
  return enabled && state?.read === read ? state : undefined;
}
export function useQueueSummary(
  teamId: string | undefined,
  enabled: boolean,
  refresh = 0,
  expectedTeamId?: string,
) {
  const read = useMemo(
    () => queueClient(teamId, expectedTeamId).summary,
    [teamId, expectedTeamId, refresh],
  );
  return useQueueRead(read, enabled, keepSummaryPoll);
}
export function QueueIssue({ issue }: { issue?: QueueRequestError }) {
  return issue ? (
    <p
      role={issue.severity === "error" ? "alert" : "status"}
      data-severity={issue.severity}
    >
      {issueCopy(issue)}
    </p>
  ) : null;
}
export function QueuePreview({
  teamId,
  expectedTeamId,
  initialJobId,
  canWrite = teamId === undefined,
  onOpenJob,
  onCloseJob,
  onCalibrate,
  onBusyChange,
}: {
  teamId?: string;
  expectedTeamId?: string;
  initialJobId?: string;
  canWrite?: boolean;
  onOpenJob?: (id: string) => void;
  onCloseJob?: () => void;
  onCalibrate?: (assetId: string) => void;
  onBusyChange?: (busy: boolean) => void;
}) {
  const client = useMemo(
    () => queueClient(teamId, expectedTeamId),
    [teamId, expectedTeamId],
  );
  const [refresh, reload] = useState(0);
  const [keyword, setKeyword] = useState("");
  const [query, setQuery] = useState("");
  const [phase, setPhase] = useState<QueuePhase>();
  const [source, setSource] = useState<QueueSource>();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<PageSize>(9);
  const [chosen, choose] = useState(initialJobId);
  const [actionTarget, setActionTarget] = useState<{
    job: QueueJob;
    action: "delete" | "cancel";
  }>();
  const [actionBusy, setActionBusy] = useState(false);
  const [actionIssue, setActionIssue] = useState<QueueRequestError>();
  const actionActive = useRef<AbortController>();
  useEffect(() => {
    setActionTarget(undefined);
    setActionIssue(undefined);
    setActionBusy(false);
    return () => actionActive.current?.abort();
  }, [teamId, expectedTeamId]);
  useEffect(() => {
    if (!actionBusy) return;
    onBusyChange?.(true);
    return () => onBusyChange?.(false);
  }, [actionBusy, onBusyChange]);
  async function confirmAction() {
    if (
      !actionTarget ||
      !canWrite ||
      actionActive.current ||
      actionIssue?.code === 409
    )
      return;
    const controller = new AbortController();
    actionActive.current = controller;
    setActionBusy(true);
    setActionIssue(undefined);
    try {
      await client.remove(
        actionTarget.job.jobId,
        actionTarget.job.attemptNo,
        actionTarget.action,
        actionTarget.job.phase,
        controller.signal,
      );
      if (controller.signal.aborted) return;
      setActionTarget(undefined);
      if (actionTarget.action === "delete") setPage(1);
      reload((n) => n + 1);
    } catch (cause) {
      if (!controller.signal.aborted) {
        setActionIssue(issueFor(cause));
        // Refresh the authoritative list on conflicts or a lost response.
        reload((n) => n + 1);
      }
    } finally {
      if (actionActive.current === controller) {
        actionActive.current = undefined;
        if (!controller.signal.aborted) setActionBusy(false);
      }
    }
  }

  useEffect(() => choose(initialJobId), [initialJobId]);
  const read = useMemo<Reader<QueuePage>>(
    () => (signal) =>
      client.list(
        {
          page,
          pageSize,
          keyword: query || undefined,
          phase,
          sourceType: source,
        },
        signal,
      ),
    [client, page, pageSize, query, phase, source, refresh],
  );
  const state = useQueueRead(read, true, keepPagePoll);
  const readDetail = useMemo(
    () => (signal: AbortSignal) => client.status(chosen!, signal),
    [client, chosen, refresh],
  );
  const detail = useQueueRead(readDetail, !!chosen, keepDetailPoll, 5000);
  const close = () => {
    choose(undefined);
    onCloseJob?.();
  };
  function open(id: string) {
    choose(id);
    onOpenJob?.(id);
  }
  const totals = state?.data?.summary;
  return (
    <div className="stage-task-page">
      <div className="workshop-page-head">
        <h1>{t("任務中心")}</h1>
        <p>{t("在這裡看進度；看到「待儲存」，就可以開啟核對。")}</p>
      </div>
      <section
        className="workspace-panel task-center"
        aria-label={t("任務中心")}
      >
        <div className="task-center-toolbar">
          <div
            className="task-center-filters"
            role="group"
            aria-label={t("任務狀態")}
          >
            {([undefined, ...queuePhases] as const).map((value) => (
              <button
                type="button"
                key={value ?? "all"}
                className="task-center-filter"
                data-status={value ? statusStyle(value) : "all"}
                aria-pressed={phase === value}
                onClick={() => {
                  setPhase(value);
                  setPage(1);
                }}
              >
                {value ? t(phaseLabels[value]) : t("全部")}
                {totals && (
                  <span>
                    {value
                      ? totals[value]
                      : Object.values(totals).reduce((a, b) => a + b, 0)}
                  </span>
                )}
              </button>
            ))}
          </div>
          <form
            className="task-center-query-tools"
            onSubmit={(e) => {
              e.preventDefault();
              setQuery(keyword.trim());
              setPage(1);
            }}
          >
            <label className="workspace-search task-center-search">
              <input
                type="search"
                aria-label={searchHint("model")}
                placeholder={searchHint("model")}
                title={searchHint("model")}
                maxLength={128}
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
              />
            </label>
            <button
              type="submit"
              className="task-center-search-submit"
              aria-label={t("搜尋")}
              title={t("搜尋")}
            >
              <Search aria-hidden="true" />
            </button>
            <SegmentedControl<"all" | "image_video" | "text">
              className="task-center-sources"
              label={t("來源")}
              options={[
                { value: "all", label: t("全部") },
                { value: "image_video", label: "Image / Video" },
                { value: "text", label: "Text" },
              ]}
              value={
                source === "text" ? "text" : source ? "image_video" : "all"
              }
              onChange={(value) => {
                setSource(value === "all" ? undefined : value);
                setPage(1);
              }}
            />
          </form>
        </div>
        <QueueIssue issue={state?.issue} />
        {!state?.data || state.data.items.length === 0 ? (
          <div className="task-center-empty" role="status">
            <TaskRobot running={!state?.data} />
            <p>{t(!state?.data ? "載入中…" : "暫無此狀態的任務")}</p>
          </div>
        ) : (
          <>
            <div className="task-table">
              <table>
                <thead>
                  <tr>
                    {["模型名稱", "來源", "狀態", "操作"].map((x) => (
                      <th key={x}>{t(x)}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {state.data.items.map((job) => (
                    <tr key={job.jobId}>
                      <td>
                        <div className="task-center-model">
                          <QueueTaskThumb
                            key={
                              job.jobId + ":" + job.attemptNo + ":" + job.phase
                            }
                            job={job}
                            teamId={teamId}
                            expectedTeamId={expectedTeamId}
                          />
                          <strong className="task-center-name">
                            {job.name}
                          </strong>
                        </div>
                      </td>
                      <td>{t(sourceLabels[job.sourceType])}</td>
                      <td>
                        <span
                          className="task-center-status"
                          data-status={jobStatusStyle(job)}
                        >
                          <span />
                          {jobLabel(job)}
                        </span>
                        {job.errorCode &&
                          job.errorCode !== "QUEUE_CANCELLED" && (
                            <small className="task-center-error">
                              {job.errorCode}
                            </small>
                          )}
                      </td>
                      <td>
                        <div className="task-center-row-actions">
                          <button
                            type="button"
                            className="task-center-review"
                            onClick={() => open(job.jobId)}
                          >
                            {t(
                              job.phase === "pending_review" ||
                                job.phase === "saved"
                                ? "檢視結果"
                                : "檢視",
                            )}
                          </button>
                          {canWrite &&
                            (job.canCancel === true ||
                              job.canDelete === true) && (
                              <button
                                type="button"
                                className="task-center-danger-icon"
                                title={taskActionCopy(
                                  job.canCancel === true ? "cancel" : "delete",
                                )}
                                aria-label={
                                  taskActionCopy(
                                    job.canCancel === true
                                      ? "cancel"
                                      : "delete",
                                  ) +
                                  ": " +
                                  job.name
                                }
                                onClick={() => {
                                  setActionIssue(undefined);
                                  setActionTarget({
                                    job,
                                    action:
                                      job.canCancel === true
                                        ? "cancel"
                                        : "delete",
                                  });
                                }}
                              >
                                {job.canCancel === true ? (
                                  <CircleX size={17} aria-hidden="true" />
                                ) : (
                                  <Trash2 size={17} aria-hidden="true" />
                                )}
                              </button>
                            )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pager
              page={page}
              total={state.data.total}
              pageSize={pageSize}
              turn={setPage}
              onPageSize={(size) => {
                setPageSize(size);
                setPage(1);
              }}
            />
          </>
        )}
        {actionTarget && canWrite && (
          <Modal
            title={taskActionCopy(actionTarget.action)}
            className="queue-discard-modal queue-task-action-modal"
            initialFocus="cancel"
            closeDisabled={actionBusy}
            close={() => setActionTarget(undefined)}
          >
            <p className="queue-task-action-name">{actionTarget.job.name}</p>
            <p className="queue-task-action-warning">
              {taskActionCopy(
                actionTarget.action === "cancel"
                  ? "cancelWarning"
                  : actionTarget.job.phase === "saved"
                    ? "savedWarning"
                    : "deleteWarning",
              )}
            </p>
            <QueueIssue issue={actionIssue} />
            {actionBusy && <RobotLoading compact label={t("處理中")} />}
            <div className="queue-discard-actions">
              <button
                type="button"
                data-modal-cancel
                disabled={actionBusy}
                onClick={() => setActionTarget(undefined)}
              >
                {t("取消")}
              </button>
              <button
                type="button"
                className="queue-discard-confirm"
                data-testid="queue-task-action-confirm"
                disabled={actionBusy || actionIssue?.code === 409}
                onClick={() => void confirmAction()}
              >
                {actionTarget.action === "cancel"
                  ? taskActionCopy("confirmCancel")
                  : taskActionCopy("delete")}
              </button>
            </div>
          </Modal>
        )}
        {chosen && (
          <Modal
            title={detail?.data?.name ?? t("任務中心")}
            close={close}
            className={
              detail?.data &&
              ["pending_review", "saved"].includes(detail.data.phase)
                ? "asset-six-modal queue-result-modal"
                : "queue-status-modal"
            }
          >
            <QueueIssue issue={detail?.issue} />
            {detail?.data ? (
              <QueueReview
                key={`${teamId ?? ""}:${detail.data.jobId}:${detail.data.attemptNo}:${detail.data.phase}:${availablePreviewViews(
                  detail.data.availableViews,
                )
                  .map(([id]) => id)
                  .join(",")}`}
                job={detail.data}
                teamId={teamId}
                expectedTeamId={expectedTeamId}
                canWrite={canWrite}
                onBusyChange={onBusyChange}
                onDecided={(assetId) => {
                  if (assetId && onCalibrate) {
                    onCalibrate(assetId);
                    return;
                  }
                  reload((n) => n + 1);
                }}
              />
            ) : (
              <RobotLoading label={t("載入中…")} />
            )}
          </Modal>
        )}
      </section>
    </div>
  );
}
function QueueReview({
  job,
  teamId,
  expectedTeamId,
  canWrite,
  onDecided,
  onBusyChange,
}: {
  job: QueueJob;
  teamId?: string;
  expectedTeamId?: string;
  canWrite: boolean;
  onDecided: (assetId?: string) => void;
  onBusyChange?: (busy: boolean) => void;
}) {
  const viewKey = availablePreviewViews(job.availableViews)
    .map(([id]) => id)
    .join(",");
  const [readyKey, setReadyKey] = useState("");
  const ready = !!viewKey && readyKey === viewKey;
  const [busy, setBusy] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  useEffect(() => {
    onBusyChange?.(busy);
    return () => onBusyChange?.(false);
  }, [busy, onBusyChange]);
  const [issue, setIssue] = useState<QueueRequestError>();
  const [name, setName] = useState(job.name.replace(/^SINGLE-/u, ""));
  const [nameIssue, setNameIssue] = useState("");
  const reviewName = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (nameIssue && !busy) reviewName.current?.focus();
  }, [nameIssue, busy]);
  const active = useRef<AbortController>();
  const requestKey = useRef<{ key: string; id: string }>();
  const markReady = useCallback(() => setReadyKey(viewKey), [viewKey]);
  useEffect(() => () => active.current?.abort(), []);
  const showActions =
    canWrite && job.phase === "pending_review" && job.attemptNo > 0;
  async function decide(action: "save" | "discard" | "retry") {
    if (
      active.current ||
      (action === "retry"
        ? !(canWrite && job.canRetry)
        : !showActions || !ready)
    )
      return;
    let named: string | undefined;
    if (action === "save") {
      try {
        named = nameSuffix(name);
        setNameIssue("");
      } catch (error) {
        setNameIssue(
          error instanceof QueueRequestError
            ? issueCopy(error)
            : t("請填寫模型名稱。"),
        );
        reviewName.current?.focus();
        return;
      }
    }
    const c = new AbortController();
    active.current = c;
    setBusy(true);
    setIssue(undefined);
    try {
      const key = JSON.stringify([job.jobId, job.attemptNo, action, named]);
      if (requestKey.current?.key !== key)
        requestKey.current = { key, id: randomRequestId() };
      const client = queueClient(teamId, expectedTeamId);
      if (action === "retry")
        await client.retry(
          job.jobId,
          job.attemptNo,
          requestKey.current.id,
          c.signal,
        );
      else {
        const receipt = await client.decide(
          job.jobId,
          job.attemptNo,
          action,
          requestKey.current.id,
          c.signal,
          named,
        );
        if (!c.signal.aborted) {
          setConfirmDiscard(false);
          onDecided(action === "save" ? receipt.assetId : undefined);
        }
        return;
      }
      if (!c.signal.aborted) onDecided();
    } catch (error) {
      if (!c.signal.aborted) {
        if (action === "save" && isWorkspaceNameConflict(error))
          setNameIssue(t("此名稱已存在，請輸入其他名稱。"));
        else setIssue(issueFor(error));
      }
    } finally {
      if (active.current === c) {
        active.current = undefined;
        if (!c.signal.aborted) setBusy(false);
      }
    }
  }
  return (
    <section className="stage-queue-review" aria-label={job.name}>
      <div className="queue-status-overview" data-status={jobStatusStyle(job)}>
        {phaseIsActive(job.phase) && <TaskRobot running />}
        {!phaseIsActive(job.phase) &&
          !["pending_review", "saved"].includes(job.phase) &&
          (job.phase === "discarded" || job.errorCode === "QUEUE_CANCELLED" ? (
            <Archive aria-hidden="true" />
          ) : (
            <CircleAlert aria-hidden="true" />
          ))}
        <span
          className="task-center-status"
          data-status={jobStatusStyle(job)}
          role="status"
        >
          <span aria-hidden="true" />
          {jobLabel(job)}
        </span>
      </div>
      {job.errorMessage && job.errorCode !== "QUEUE_CANCELLED" && (
        <p role="alert">{job.errorMessage}</p>
      )}
      {job.updatedBy && (
        <small>
          {schemaCopy("updated")} · <bdi>{job.updatedBy}</bdi> ·{" "}
          {new Date(job.updatedAt).toLocaleString(locale)}
        </small>
      )}
      {(job.phase === "pending_review" || job.phase === "saved") && (
        <QueueSixViews
          jobId={job.jobId}
          attemptNo={job.attemptNo}
          teamId={teamId}
          expectedTeamId={expectedTeamId}
          name={job.name}
          onReady={markReady}
          availableViews={job.availableViews}
        />
      )}
      {showActions && ready && (
        <div className="stage-review-decision">
          <p>
            {t(
              "核對所有視角。外觀沒問題就儲存；需要設尺寸，可直接儲存並校正。",
            )}
          </p>
          <ModelNameField
            prefix="SINGLE-"
            suffixLimit={128}
            value={name}
            onChange={(value) => {
              setName(value);
              setNameIssue("");
            }}
            inputRef={reviewName}
            aria-invalid={!!nameIssue}
            aria-describedby={nameIssue ? "queue-review-name-issue" : undefined}
            disabled={busy}
          />
          {nameIssue && (
            <p
              id="queue-review-name-issue"
              className="model-name-error"
              role="alert"
            >
              {nameIssue}
            </p>
          )}
          <div className="generation-controls">
            <button
              type="button"
              className="primary"
              disabled={busy}
              onClick={() => void decide("save")}
            >
              {t("儲存並校正")}
            </button>
            <button
              type="button"
              className="stage-discard"
              disabled={busy}
              onClick={() => {
                setIssue(undefined);
                setConfirmDiscard(true);
              }}
            >
              {t("廢棄結果")}
            </button>
          </div>
        </div>
      )}
      {canWrite && job.canRetry && (
        <button
          type="button"
          disabled={busy}
          className="primary queue-retry-button"
          onClick={() => void decide("retry")}
        >
          {t("重新提交")}
        </button>
      )}
      {busy && !confirmDiscard && <RobotLoading label={t("處理中")} />}
      {!confirmDiscard && <QueueIssue issue={issue} />}
      {confirmDiscard && showActions && (
        <Modal
          title={t("廢棄結果")}
          className="queue-discard-modal"
          closeDisabled={busy}
          initialFocus="cancel"
          close={() => setConfirmDiscard(false)}
        >
          <p className="queue-discard-name">{job.name}</p>
          <QueueIssue issue={issue} />
          {busy && <RobotLoading compact label={t("處理中")} />}
          <div className="queue-discard-actions">
            <button
              type="button"
              data-modal-cancel
              disabled={busy}
              onClick={() => setConfirmDiscard(false)}
            >
              {t("取消")}
            </button>
            <button
              type="button"
              data-testid="queue-discard-confirm"
              disabled={busy}
              className="queue-discard-confirm"
              onClick={() => void decide("discard")}
            >
              {t("廢棄結果")}
            </button>
          </div>
        </Modal>
      )}
    </section>
  );
}
