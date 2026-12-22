import { issueCopy } from "../../shared/issue-copy";
import { useEffect, useMemo, useState, useRef, useCallback } from "react";
import { t } from "../../i18n/locale";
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
import { nameSuffix } from "./media-v23";
import { QueueSixViews } from "./QueueSixViews";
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
) {
  const read = useMemo(() => queueClient(teamId).summary, [teamId, refresh]);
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
  initialJobId,
  canWrite = teamId === undefined,
  onOpenJob,
  onCloseJob,
}: {
  teamId?: string;
  initialJobId?: string;
  canWrite?: boolean;
  onOpenJob?: (id: string) => void;
  onCloseJob?: () => void;
}) {
  const client = useMemo(() => queueClient(teamId), [teamId]);
  const [refresh, reload] = useState(0);
  const [keyword, setKeyword] = useState("");
  const [query, setQuery] = useState("");
  const [phase, setPhase] = useState<QueuePhase>();
  const [source, setSource] = useState<QueueSource>();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<PageSize>(9);
  const [chosen, choose] = useState(initialJobId);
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
    <section className="workspace-panel task-center" aria-label={t("任務中心")}>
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
              aria-label={t("搜索模型名稱")}
              placeholder={t("搜索模型名稱")}
              maxLength={128}
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
            />
          </label>
          <button type="submit">{t("搜尋")}</button>
          <label>
            {t("來源")}{" "}
            <select
              value={source ?? ""}
              onChange={(e) => {
                setSource(
                  (e.target.value || undefined) as QueueSource | undefined,
                );
                setPage(1);
              }}
            >
              <option value="">{t("全部")}</option>
              <option value="image_video">{t("圖片／影片")}</option>
              <option value="image">{t("圖片")}</option>
              <option value="video">{t("影片")}</option>
              <option value="text">{t("文字")}</option>
            </select>
          </label>
        </form>
      </div>
      <QueueIssue issue={state?.issue} />
      {!state?.data ? (
        <p role="status">{t("載入中…")}</p>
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
                    <td>{job.name}</td>
                    <td>{t(sourceLabels[job.sourceType])}</td>
                    <td>
                      <span
                        className="task-center-status"
                        data-status={job.phase}
                      >
                        <span />
                        {t(phaseLabels[job.phase])}
                      </span>
                      {job.progress !== undefined && (
                        <small> {Math.round(job.progress * 100)}%</small>
                      )}
                      {job.errorCode && (
                        <small className="task-center-error">
                          {job.errorCode}
                        </small>
                      )}
                    </td>
                    <td>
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
      {chosen && (
        <Modal
          title={detail?.data?.name ?? t("任務中心")}
          close={close}
          className="asset-six-modal"
        >
          <QueueIssue issue={detail?.issue} />
          {detail?.data ? (
            <QueueReview
              key={`${detail.data.jobId}:${detail.data.attemptNo}:${detail.data.phase}`}
              job={detail.data}
              teamId={teamId}
              canWrite={canWrite}
              onDecided={() => {
                reload((n) => n + 1);
              }}
            />
          ) : (
            <p role="status">{t("載入中…")}</p>
          )}
        </Modal>
      )}
    </section>
  );
}
function QueueReview({
  job,
  teamId,
  canWrite,
  onDecided,
}: {
  job: QueueJob;
  teamId?: string;
  canWrite: boolean;
  onDecided: () => void;
}) {
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState<QueueRequestError>();
  const [name, setName] = useState(job.name.replace(/^SINGLE-/u, ""));
  const active = useRef<AbortController>();
  const requestKey = useRef<{ key: string; id: string }>();
  const markReady = useCallback(() => setReady(true), []);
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
    if (action === "discard" && !window.confirm(t("廢棄結果") + "？")) return;
    const c = new AbortController();
    active.current = c;
    setBusy(true);
    setIssue(undefined);
    try {
      const named = action === "save" ? nameSuffix(name) : undefined;
      const key = JSON.stringify([job.jobId, job.attemptNo, action, named]);
      if (requestKey.current?.key !== key)
        requestKey.current = { key, id: crypto.randomUUID() };
      const client = queueClient(teamId);
      if (action === "retry")
        await client.retry(
          job.jobId,
          job.attemptNo,
          requestKey.current.id,
          c.signal,
        );
      else
        await client.decide(
          job.jobId,
          job.attemptNo,
          action,
          requestKey.current.id,
          c.signal,
          named,
        );
      if (!c.signal.aborted) onDecided();
    } catch (error) {
      if (!c.signal.aborted) setIssue(issueFor(error));
    } finally {
      if (active.current === c) {
        active.current = undefined;
        if (!c.signal.aborted) setBusy(false);
      }
    }
  }
  return (
    <section aria-label={job.name}>
      <p role="status">{t(phaseLabels[job.phase])}</p>
      {job.errorMessage && <p role="alert">{job.errorMessage}</p>}
      {job.inputExpiresAt && <small>{job.inputExpiresAt}</small>}
      {(job.phase === "pending_review" || job.phase === "saved") && (
        <QueueSixViews
          jobId={job.jobId}
          attemptNo={job.attemptNo}
          teamId={teamId}
          name={job.name}
          onReady={markReady}
        />
      )}
      {showActions && ready && (
        <>
          <ModelNameField
            prefix="SINGLE-"
            suffixLimit={128}
            value={name}
            onChange={setName}
            disabled={busy}
          />
          <div className="generation-controls">
            <button
              type="button"
              className="primary"
              disabled={busy}
              onClick={() => void decide("save")}
            >
              {t("儲存")}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void decide("discard")}
            >
              {t("廢棄結果")}
            </button>
          </div>
        </>
      )}
      {canWrite && job.canRetry && (
        <button
          type="button"
          disabled={busy}
          onClick={() => void decide("retry")}
        >
          {t("重新提交")}
        </button>
      )}
      <QueueIssue issue={issue} />
    </section>
  );
}
