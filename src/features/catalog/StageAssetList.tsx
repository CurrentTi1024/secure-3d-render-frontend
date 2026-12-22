import { useCallback, useEffect, useRef, useState } from "react";
import { Trash2 } from "lucide-react";
import { t } from "../../i18n/locale";
import { QueueRequestError, stageHttp } from "../../shared/stage-http";
import { Modal } from "../../shared/components";
import { BinarySixViews } from "../../shared/BinarySixViews";
import type { OrthoView } from "../../shared/SixViewGallery";
import { binaryStagePreview } from "../../shared/stage-preview";
import { modelNameSuffix } from "../../shared/model-names";
import { ImportModelDialog } from "./ImportModelDialog";
import { QueueIssue } from "../generation/QueuePreview";

type Kind = "single" | "assembly";
type Cursor = { updatedAt: string; id: string };
type Asset = {
  id: string;
  modelName: string;
  kind: Kind;
  format: string;
  source?: string;
  previewStatus?: string;
};
type AssetPage = { items: Asset[]; nextCursor: Cursor | null };
const http = stageHttp("assets");
const fetchImportPreview = binaryStagePreview("assets");
const fetchGeneratedPreview = binaryStagePreview("generation");
const fetchSavedAssemblyPreview = binaryStagePreview("assemblies");
export function StageAssetList({
  kind,
  teamId,
  onKindChange,
}: {
  kind: Kind;
  teamId?: string;
  onKindChange: (kind: Kind) => void;
}) {
  const heading = kind === "assembly" ? t("組裝模型") : t("我的模型");
  const [preview, setPreview] = useState<Asset>();
  const [importOpen, openImport] = useState(false);
  const importAttempt = useRef<{ file: File; signature: string; id: string }>();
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
  async function importFile(file: File, name: string, kind: Kind) {
    if (teamId !== undefined || writing.current)
      throw new QueueRequestError("Import is unavailable.", "error");
    const prefix = kind === "assembly" ? "ASSEMBLY-" : "SINGLE-";
    const suffix = modelNameSuffix(name, prefix);
    const signature = JSON.stringify([kind, suffix]);
    if (
      importAttempt.current?.file !== file ||
      importAttempt.current.signature !== signature
    )
      importAttempt.current = { file, signature, id: crypto.randomUUID() };
    const form = new FormData();
    form.set("request_id", importAttempt.current.id);
    form.set("model_name", suffix);
    form.set("kind", kind);
    form.set("model", file);
    const ctrl = new AbortController();
    writing.current = ctrl;
    try {
      await http.post("import", form, { signal: ctrl.signal, timeout: 120000 });
      if (ctrl.signal.aborted) return;
      importAttempt.current = undefined;
      setQuery("");
      setInput("");
      setCursors([undefined]);
      reload((value) => value + 1);
      onKindChange(kind);
    } finally {
      if (writing.current === ctrl) writing.current = undefined;
    }
  }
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
      {teamId === undefined && (
        <button type="button" disabled={busy} onClick={() => openImport(true)}>
          {t("匯入模型")}
        </button>
      )}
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
              {(asset.source === "upload" ||
                asset.source === "ai" ||
                asset.source === "assembly") &&
                asset.previewStatus === "ready" && (
                  <button type="button" onClick={() => setPreview(asset)}>
                    {t("檢視")}
                  </button>
                )}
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
      {importOpen && teamId === undefined && (
        <ImportModelDialog
          initialKind={kind}
          hideFilename
          upload={importFile}
          close={() => openImport(false)}
        />
      )}
      {preview && (
        <ImportPreview
          key={preview.id}
          asset={preview}
          teamId={teamId}
          close={() => setPreview(undefined)}
        />
      )}
    </section>
  );
}

function ImportPreview({
  asset,
  teamId,
  close,
}: {
  asset: Asset;
  teamId?: string;
  close: () => void;
}) {
  const fetchView = useCallback(
    (view: OrthoView, signal: AbortSignal) =>
      (asset.source === "ai"
        ? fetchGeneratedPreview
        : asset.source === "assembly"
          ? fetchSavedAssemblyPreview
          : fetchImportPreview)(asset.id, view, teamId, signal),
    [asset.id, asset.source, teamId],
  );
  return (
    <Modal className="asset-six-modal" title={asset.modelName} close={close}>
      <BinarySixViews
        name={asset.modelName}
        fetchView={fetchView}
        allowOverview={false}
      />
    </Modal>
  );
}
