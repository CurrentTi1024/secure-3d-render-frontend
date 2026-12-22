import { useEffect, useMemo, useState, useRef, useCallback } from "react";
import { t } from "../../i18n/locale";
import {
  queueClient,
  queuePhases,
  type QueuePhase,
  QueueRequestError,
  type QueueCursor,
  type QueueJob,
  type QueuePage,
  type QueueSummary,
  type QueueSource,
} from "./queue-client";
import { TASK_POLL_MS } from "./task-polling";
import "./task-center.css";
import { QueueSixViews } from "./QueueSixViews";

const phaseLabels: Record<QueuePhase, string> = {
  queued: "排隊中",
  ai_running: "產生中",
  needs_reconcile: "等待確認",
  collecting: "收集結果",
  delivered: "已產生",
  delivery_failed: "結果處理失敗",
  failed: "失敗",
  canceled: "已取消",
};
const assetLabels: Record<string, string> = {
  pending_review: "待儲存",
  saved: "已儲存",
  discarded: "已廢棄",
};
function jobLabel(job: QueueJob) {
  return t(
    (job.assetState && assetLabels[job.assetState]) ||
      phaseLabels[job.phase] ||
      "狀態未知",
  );
}
type Reader<T> = (signal: AbortSignal) => Promise<T>;

function useQueueRead<T>(read: Reader<T>, enabled: boolean) {
  const [state, setState] = useState<{
    read: Reader<T>;
    data?: T;
    issue?: QueueRequestError;
  }>();
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    let running = false;
    async function refresh() {
      if (running || controller.signal.aborted || document.hidden) return;
      running = true;
      try {
        const data = await read(controller.signal);
        if (!controller.signal.aborted) setState({ read, data });
      } catch (cause) {
        if (!controller.signal.aborted) {
          const issue =
            cause instanceof QueueRequestError
              ? cause
              : new QueueRequestError("Request failed.", "error");
          setState((old) => ({
            read,
            data: old?.read === read ? old.data : undefined,
            issue,
          }));
        }
      } finally {
        running = false;
        if (!controller.signal.aborted && !document.hidden)
          timer = setTimeout(refresh, TASK_POLL_MS);
      }
    }
    function visibility() {
      clearTimeout(timer);
      if (!document.hidden) void refresh();
    }
    document.addEventListener("visibilitychange", visibility);
    void refresh();
    return () => {
      controller.abort();
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [enabled, read]);
  return enabled && state?.read === read ? state : undefined;
}

export function useQueueSummary(
  teamId: string | undefined,
  enabled: boolean,
  refresh = 0,
) {
  const read = useMemo(() => queueClient(teamId).summary, [teamId, refresh]);
  return useQueueRead<QueueSummary>(read, enabled);
}

export function QueueIssue({ issue }: { issue?: QueueRequestError }) {
  return issue ? (
    <p
      role={issue.severity === "error" ? "alert" : "status"}
      data-severity={issue.severity}
    >
      {issue.message}
    </p>
  ) : null;
}

export function QueuePreview({
  teamId,
  initialJobId,
}: {
  teamId?: string;
  initialJobId?: string;
}) {
  const client = useMemo(() => queueClient(teamId), [teamId]);
  const [refresh, refreshData] = useState(0);
  const [input, setInput] = useState("");
  const [filter, setFilter] = useState<{
    search?: string;
    sourceType?: QueueSource;
    phase?: QueuePhase;
    cursor?: QueueCursor;
  }>({});
  const read = useMemo<Reader<QueuePage>>(
    () => (signal) => client.list({ ...filter, limit: 18 }, signal),
    [client, filter, refresh],
  );
  const state = useQueueRead(read, true);
  const summary = useQueueSummary(teamId, true, refresh);
  const [chosen, choose] = useState(initialJobId);
  const readStatus = useMemo(
    () => (signal: AbortSignal) => client.status(chosen!, signal),
    [client, chosen, refresh],
  );
  const detail = useQueueRead(readStatus, Boolean(chosen));
  function changeFilter(next: typeof filter) {
    choose(undefined);
    setFilter(next);
  }
  return (
    <section aria-label={t("任務中心")}>
      <h2>{t("任務中心")}</h2>
      {summary?.data && (
        <p>
          {t("待儲存")} {summary.data.pendingReview}
        </p>
      )}
      <QueueIssue issue={summary?.issue} />
      {teamId === undefined && (
        <QueueTextSubmit
          onSubmitted={(id) => {
            choose(id);
            refreshData((value) => value + 1);
          }}
        />
      )}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          changeFilter({
            ...filter,
            search: input.trim() || undefined,
            cursor: undefined,
          });
        }}
      >
        <label>
          {t("搜尋")}{" "}
          <input
            value={input}
            maxLength={100}
            onChange={(event) => setInput(event.target.value)}
          />
        </label>
        <button type="submit">{t("搜尋")}</button>
        <label>
          {t("狀態")}{" "}
          <select
            aria-label={t("狀態")}
            value={filter.phase ?? ""}
            onChange={(event) =>
              changeFilter({
                ...filter,
                phase: (event.target.value || undefined) as
                  | QueuePhase
                  | undefined,
                cursor: undefined,
              })
            }
          >
            <option value="">{t("全部")}</option>
            {queuePhases.map((phase) => (
              <option key={phase} value={phase}>
                {t(phaseLabels[phase])}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("來源")}{" "}
          <select
            value={filter.sourceType ?? ""}
            onChange={(event) =>
              changeFilter({
                ...filter,
                sourceType: (event.target.value || undefined) as
                  | QueueSource
                  | undefined,
                cursor: undefined,
              })
            }
          >
            <option value="">{t("全部")}</option>
            <option value="image_video">Image / Video</option>
            <option value="text">Text</option>
          </select>
        </label>
      </form>
      <QueueIssue issue={state?.issue} />
      <ul>
        {state?.data?.items.map((job) => (
          <li key={job.id}>
            <button
              type="button"
              aria-pressed={chosen === job.id}
              onClick={() => choose(job.id)}
            >
              {job.modelName ?? job.id}
            </button>{" "}
            <span>{jobLabel(job)}</span>
          </li>
        ))}
      </ul>
      {filter.cursor && (
        <button
          type="button"
          onClick={() => changeFilter({ ...filter, cursor: undefined })}
        >
          1
        </button>
      )}
      {state?.data?.nextCursor && (
        <button
          type="button"
          onClick={() =>
            changeFilter({
              ...filter,
              cursor: state.data?.nextCursor || undefined,
            })
          }
        >
          {t("下一頁")}
        </button>
      )}
      <QueueIssue issue={detail?.issue} />
      {detail?.data && !detail.issue && (
        <QueueReview
          key={JSON.stringify([
            detail.data.id,
            detail.data.attemptNo,
            detail.data.assetId,
            detail.data.assetState,
          ])}
          job={detail.data}
          teamId={teamId}
          onDecided={() => refreshData((value) => value + 1)}
        />
      )}
    </section>
  );
}

function QueueReview({
  job,
  teamId,
  onDecided,
}: {
  job: QueueJob;
  teamId?: string;
  onDecided: () => void;
}) {
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState<QueueRequestError>();
  const active = useRef<AbortController>();
  const showActions =
    teamId === undefined &&
    job.assetState === "pending_review" &&
    Number.isSafeInteger(job.attemptNo);
  const markReady = useCallback(() => setReady(true), []);
  useEffect(() => () => active.current?.abort(), []);
  const canRetry =
    teamId === undefined &&
    ["failed", "canceled", "delivery_failed"].includes(job.phase) &&
    Number.isSafeInteger(job.attemptNo);
  async function decide(action: "save" | "discard" | "retry") {
    if (
      active.current ||
      (action === "retry" ? !canRetry : !showActions || !ready)
    )
      return;
    if (action === "discard" && !window.confirm(t("廢棄結果") + "？")) return;
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    setIssue(undefined);
    try {
      const client = queueClient(teamId);
      if (action === "retry")
        await client.retry(job.id, job.attemptNo, controller.signal);
      else
        await client.decide(job.id, job.attemptNo, action, controller.signal);
      if (!controller.signal.aborted) onDecided();
    } catch (error) {
      if (!controller.signal.aborted)
        setIssue(
          error instanceof QueueRequestError
            ? error
            : new QueueRequestError("Request failed.", "error"),
        );
    } finally {
      if (!controller.signal.aborted) {
        active.current = undefined;
        setBusy(false);
      }
    }
  }
  return (
    <section aria-label={job.modelName ?? job.id}>
      <p role="status">
        {job.modelName ?? job.id}: {jobLabel(job)}
      </p>
      {job.assetId &&
        job.assetState &&
        ["pending_review", "saved"].includes(job.assetState) && (
          <QueueSixViews
            assetId={job.assetId}
            name={job.modelName ?? job.id}
            teamId={teamId}
            onReady={markReady}
          />
        )}
      {showActions && ready && (
        <div>
          <button
            type="button"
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
      )}
      {canRetry && (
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

function QueueTextSubmit({
  onSubmitted,
}: {
  onSubmitted: (id: string) => void;
}) {
  const [name, setName] = useState("");
  const [prompt, setPrompt] = useState("");
  const [issue, setIssue] = useState<QueueRequestError>();
  const [busy, setBusy] = useState(false);
  const active = useRef<AbortController>();
  const request = useRef<{ input: string; id: string }>();
  useEffect(() => () => active.current?.abort(), []);
  async function submit() {
    const input = JSON.stringify([name.trim(), prompt.trim()]);
    if (active.current || !name.trim() || !prompt.trim()) return;
    // An uncertain response must retry the same submission ID for identical input.
    if (request.current?.input !== input)
      request.current = { input, id: crypto.randomUUID() };
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    setIssue(undefined);
    try {
      const result = await queueClient().submitText(
        request.current.id,
        name.trim(),
        prompt.trim(),
        controller.signal,
      );
      if (!controller.signal.aborted) {
        request.current = undefined;
        setName("");
        setPrompt("");
        onSubmitted(result.jobId);
      }
    } catch (error) {
      if (!controller.signal.aborted)
        setIssue(
          error instanceof QueueRequestError
            ? error
            : new QueueRequestError("Request failed.", "error"),
        );
    } finally {
      if (!controller.signal.aborted) {
        active.current = undefined;
        setBusy(false);
      }
    }
  }
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <label>
        {t("模型名稱")} <span aria-hidden="true">SINGLE-</span>
        <input
          value={name}
          required
          maxLength={120}
          disabled={busy}
          onChange={(event) => setName(event.target.value)}
        />
      </label>
      <label>
        {t("描述")}{" "}
        <textarea
          value={prompt}
          required
          maxLength={16000}
          disabled={busy}
          onChange={(event) => setPrompt(event.target.value)}
        />
      </label>
      <button type="submit" disabled={busy || !name.trim() || !prompt.trim()}>
        {t("提交文字生成")}
      </button>
      <QueueIssue issue={issue} />
    </form>
  );
}
