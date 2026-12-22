import { useEffect, useMemo, useState } from "react";
import { t } from "../../i18n/locale";
import {
  queueClient,
  queuePhases,
  type QueuePhase,
  QueueRequestError,
  type QueueCursor,
  type QueuePage,
  type QueueSummary,
  type QueueSource,
} from "./queue-client";
import { TASK_POLL_MS } from "./task-polling";
import "./task-center.css";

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

export function useQueueSummary(teamId: string | undefined, enabled: boolean) {
  const read = useMemo(() => queueClient(teamId).summary, [teamId]);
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
  const [input, setInput] = useState("");
  const [filter, setFilter] = useState<{
    search?: string;
    sourceType?: QueueSource;
    phase?: QueuePhase;
    cursor?: QueueCursor;
  }>({});
  const read = useMemo<Reader<QueuePage>>(
    () => (signal) => client.list({ ...filter, limit: 18 }, signal),
    [client, filter],
  );
  const state = useQueueRead(read, true);
  const summary = useQueueSummary(teamId, true);
  const [chosen, choose] = useState(initialJobId);
  const readStatus = useMemo(
    () => (signal: AbortSignal) => client.status(chosen!, signal),
    [client, chosen],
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
              <option key={phase}>{phase}</option>
            ))}
          </select>
        </label>
        <label>
          來源{" "}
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
            <span>{job.phase}</span>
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
      {detail?.data && (
        <p role="status">
          {detail.data.modelName ?? detail.data.id}:{" "}
          {detail.data.assetState ?? detail.data.phase}
        </p>
      )}
    </section>
  );
}
