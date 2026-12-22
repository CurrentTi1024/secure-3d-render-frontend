import { useEffect, useRef, useState } from "react";
import { Trash2 } from "lucide-react";
import { t } from "../../i18n/locale";
import { QueueRequestError, stageHttp } from "../../shared/stage-http";
import { QueueIssue } from "../generation/QueuePreview";

type Kind = "single" | "assembly";
type Cursor = { updatedAt: string; id: string };
type Asset = { id: string; modelName: string; kind: Kind; format: string };
type AssetPage = { items: Asset[]; nextCursor: Cursor | null };
const http = stageHttp("assets");
export function StageAssetList({
  kind,
  teamId,
}: {
  kind: Kind;
  teamId?: string;
}) {
  const heading = kind === "assembly" ? t("組裝模型") : t("我的模型");
  const [input, setInput] = useState("");
  const [query, setQuery] = useState("");
  const [cursors, setCursors] = useState<(Cursor | undefined)[]>([undefined]);
  const [result, setResult] = useState<{ key: string; data: AssetPage }>();
  const [issue, setIssue] = useState<QueueRequestError>();
  const [loading, setLoading] = useState(true);
  const [refresh, reload] = useState(0);
  const [busy, setBusy] = useState(false);
  const writing = useRef<AbortController>();
  const cursor = cursors.at(-1);
  // Never show or act on rows from the previous filter/scope while a new read is pending or failed.
  const readKey = JSON.stringify([
    kind,
    teamId ?? null,
    cursor ?? null,
    query,
    refresh,
  ]);
  const data = result?.key === readKey ? result.data : undefined;
  useEffect(() => {
    const controller = new AbortController();
    setIssue(undefined);
    setLoading(true);
    void http
      .post<AssetPage>(
        "list",
        { kind, search: query || undefined, cursor, limit: 18 },
        {
          signal: controller.signal,
          params: teamId === undefined ? undefined : { teamId },
        },
      )
      .then(({ data }) => {
        if (!controller.signal.aborted) setResult({ key: readKey, data });
      })
      .catch((error) => {
        if (!controller.signal.aborted)
          setIssue(
            error instanceof QueueRequestError
              ? error
              : new QueueRequestError("Request failed.", "error"),
          );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [kind, teamId, cursor, query, readKey]);
  useEffect(() => () => writing.current?.abort(), []);
  async function remove(asset: Asset) {
    if (
      teamId !== undefined ||
      writing.current ||
      loading ||
      !data?.items.some((row) => row.id === asset.id) ||
      !window.confirm(t("刪除模型") + "？\n" + asset.modelName)
    )
      return;
    const controller = new AbortController();
    writing.current = controller;
    setBusy(true);
    setIssue(undefined);
    try {
      await http.post(
        "delete",
        { assetId: asset.id },
        { signal: controller.signal },
      );
      if (!controller.signal.aborted) {
        setResult(undefined);
        setCursors([undefined]);
        reload((value) => value + 1);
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
        writing.current = undefined;
        setBusy(false);
      }
    }
  }
  return (
    <section aria-label={heading}>
      <h2>{heading}</h2>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          setQuery(input.trim());
          setCursors([undefined]);
          reload((value) => value + 1);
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
      </form>
      <QueueIssue issue={issue} />
      {loading ? (
        <p role="status">{t("載入中")}</p>
      ) : !issue && data?.items.length === 0 ? (
        <p>{t("暫無已儲存模型")}</p>
      ) : null}
      {!loading && (
        <ul>
          {data?.items.map((asset) => (
            <li key={asset.id}>
              <strong>{asset.modelName}</strong> {asset.format}
              {teamId === undefined && (
                <button
                  type="button"
                  title={t("刪除模型")}
                  aria-label={t("刪除模型") + ": " + asset.modelName}
                  disabled={busy}
                  onClick={() => void remove(asset)}
                >
                  <Trash2 size={16} />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {cursors.length > 1 && (
        <button
          disabled={loading}
          type="button"
          onClick={() => setCursors((prev) => prev.slice(0, -1))}
        >
          {t("上一頁")}
        </button>
      )}
      {data?.nextCursor && (
        <button
          disabled={loading}
          type="button"
          onClick={() => setCursors((prev) => [...prev, data.nextCursor!])}
        >
          {t("下一頁")}
        </button>
      )}
    </section>
  );
}
