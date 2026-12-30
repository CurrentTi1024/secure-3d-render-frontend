import { searchHint } from "../../i18n/search-hints";
import { RobotRunner } from "../../shared/RobotRunner";
import { useWorkshopMedia } from "../../shared/workshop-media";
import type { PageSize } from "../../shared/types";
import {
  Archive,
  CircleAlert,
  FileCheck2,
  ImageOff,
  Search,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { locale, t } from "../../i18n/locale";
import { Pager } from "../../shared/components";
import { SegmentedControl } from "../../shared/SegmentedControl";
import type { Task, TaskPage, TaskSource } from "../../shared/types";
import { assetPath } from "../../shared/workshop-flow";
import "./task-center.css";

type Props = {
  tasks: TaskPage;
  loading: boolean;
  busy: boolean;
  filter: string;
  source?: TaskSource;
  query: string;
  page: number;
  onFilter: (filter: string) => void;
  onSource: (source?: TaskSource) => void;
  onQuery: (query: string) => void;
  onOpen: (task: Task) => void;
  onRetry: (task: Task) => void;
  onPage: (page: number) => void;
  pageSize: PageSize;
  onPageSize: (size: PageSize) => void;
};

const statusKeys = {
  queued: "排隊中",
  running: "產生中",
  ready: "待儲存",
  saved: "已儲存",
  discarded: "已廢棄",
  failed: "失敗",
} as const;
type Status = keyof typeof statusKeys | "unknown";
const statuses = Object.keys(statusKeys) as (keyof typeof statusKeys)[];
function statusFor(task: Task): Status {
  if (task.status === "pending")
    return task.stage === "queued" ? "queued" : "running";
  return Object.hasOwn(statusKeys, task.status)
    ? (task.status as keyof typeof statusKeys)
    : "unknown";
}

export function TaskRobot({
  running = false,
  compact = false,
}: {
  running?: boolean;
  compact?: boolean;
}) {
  return (
    <RobotRunner running={running} compact={compact} className="task-robot" />
  );
}

function TaskThumb({ task, status }: { task: Task; status: Status }) {
  const [broken, setBroken] = useState<string>();
  const media = useWorkshopMedia();
  const path =
    status === "ready"
      ? "/api/jobs/" + assetPath(task.id) + "/preview/iso"
      : status === "saved" && task.previewAssetId && task.previewAssetVersion
        ? "/api/thumb/" +
          assetPath(task.previewAssetId) +
          "?v=" +
          task.previewAssetVersion
        : undefined;
  const source = path ? media(path) : undefined;
  return (
    <span className="task-center-thumb" data-status={status} aria-hidden="true">
      {source && source !== broken ? (
        <img
          draggable={false}
          src={source}
          loading="lazy"
          decoding="async"
          alt=""
          onError={() => setBroken(source)}
        />
      ) : status === "queued" || status === "running" ? (
        <TaskRobot running compact />
      ) : status === "saved" ? (
        <FileCheck2 />
      ) : status === "discarded" ? (
        <Archive />
      ) : status === "failed" ? (
        <CircleAlert />
      ) : (
        <ImageOff />
      )}
    </span>
  );
}

export function TaskCenter({
  tasks,
  loading,
  busy,
  filter,
  source,
  query,
  page,
  onFilter,
  onSource,
  onQuery,
  onOpen,
  onRetry,
  onPage,
  pageSize,
  onPageSize,
}: Props) {
  const formatter = new Intl.NumberFormat(locale);
  const [searchDraft, setSearchDraft] = useState(query);
  const composing = useRef(false);
  useEffect(() => {
    if (!composing.current) setSearchDraft(query);
  }, [query]);
  return (
    <section className="workspace-panel task-center">
      <div className="task-center-toolbar">
        <div
          className="task-center-filters"
          role="group"
          aria-label={t("任務狀態")}
        >
          {(["", ...statuses] as const).map((value) => {
            const count =
              tasks.counts?.[value] ??
              (!loading && filter === value ? tasks.total : undefined);
            return (
              <button
                key={value}
                type="button"
                className="task-center-filter"
                data-status={value || "all"}
                aria-pressed={filter === value}
                onClick={() => onFilter(value)}
              >
                {value ? t(statusKeys[value]) : t("全部")}
                {typeof count === "number" && (
                  <span>{formatter.format(count)}</span>
                )}
              </button>
            );
          })}
        </div>
        <div className="task-center-query-tools">
          <label className="workspace-search task-center-search">
            <Search aria-hidden="true" />
            <input
              type="search"
              aria-label={searchHint("model")}
              placeholder={searchHint("model")}
              title={searchHint("model")}
              maxLength={128}
              value={searchDraft}
              onCompositionStart={() => {
                composing.current = true;
              }}
              onCompositionEnd={(event) => {
                composing.current = false;
                onQuery(event.currentTarget.value);
              }}
              onChange={(event) => {
                const value = event.currentTarget.value;
                setSearchDraft(value);
                if (!composing.current) onQuery(value);
              }}
            />
          </label>
          <SegmentedControl<"all" | TaskSource>
            className="task-center-sources"
            label={t("來源")}
            value={source ?? "all"}
            options={[
              { value: "all", label: t("全部") },
              { value: "image", label: t("圖片 / 影片") },
              { value: "text", label: t("文字") },
            ]}
            onChange={(value) => onSource(value === "all" ? undefined : value)}
          />
        </div>
      </div>
      {loading || !tasks.items.length ? (
        <div
          className="task-center-empty"
          role={loading ? "status" : undefined}
        >
          <TaskRobot running={loading} />
          <p>
            {t(
              loading
                ? "正在讀取任務…"
                : query.trim()
                  ? "沒有匹配的模型"
                  : "暫無此狀態的任務",
            )}
          </p>
        </div>
      ) : (
        <div className="task-table">
          <table>
            <thead>
              <tr>
                {["模型名稱", "來源", "狀態", "操作"].map((key) => (
                  <th key={key} scope="col">
                    {t(key)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {tasks.items.map((job) => {
                const status = statusFor(job);
                const name = job.modelName ?? job.name;
                const model = (
                  <>
                    <TaskThumb
                      key={job.id + ":" + status}
                      task={job}
                      status={status}
                    />
                    <span className="task-center-name">{name}</span>
                  </>
                );
                return (
                  <tr key={job.id}>
                    <td>
                      {status === "ready" ? (
                        <button
                          type="button"
                          className="task-center-model task-center-model-preview"
                          aria-label={t("檢視結果") + ": " + name}
                          onClick={() => onOpen(job)}
                        >
                          {model}
                        </button>
                      ) : (
                        <div className="task-center-model">{model}</div>
                      )}
                    </td>
                    <td>{t(job.kind === "image" ? "圖片 / 影片" : "文字")}</td>
                    <td>
                      <span className="task-center-status" data-status={status}>
                        <span aria-hidden="true" />
                        {status === "unknown"
                          ? t("未知")
                          : t(statusKeys[status])}
                      </span>
                      {job.error && (
                        <small className="task-center-error">{job.error}</small>
                      )}
                    </td>
                    <td>
                      {status === "ready" ? (
                        <button
                          type="button"
                          className="task-center-review"
                          onClick={() => onOpen(job)}
                        >
                          {t("檢視結果")}
                        </button>
                      ) : status === "failed" ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => onRetry(job)}
                        >
                          {t("重試")}
                        </button>
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <Pager
        page={page}
        total={tasks.total}
        turn={onPage}
        pageSize={pageSize}
        onPageSize={onPageSize}
      />
    </section>
  );
}
