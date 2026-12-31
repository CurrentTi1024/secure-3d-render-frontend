import { availablePreviewViews } from "../../shared/preview-views";
import { searchHint } from "../../i18n/search-hints";
import { RobotLoading } from "../../shared/RobotRunner";
import { randomRequestId } from "../../shared/browser-crypto";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Trash2,
  Search,
  Upload,
  Plus,
  Eye,
  Maximize2,
  Pencil,
  Type,
  Boxes,
  ArrowUpRight,
} from "lucide-react";
import { SegmentedControl } from "../../shared/SegmentedControl";
import "./stage-catalog.css";
import { ProtectedThumbnail } from "../../shared/ProtectedThumbnail";
import { locale, t } from "../../i18n/locale";
import { schemaCopy } from "../../i18n/workbench-schema";
import {
  QueueRequestError,
  isTerminalUploadFailure,
  isWorkspaceNameConflict,
  postWorkshop,
} from "../../shared/stage-http";
import { ModelNameField } from "../../shared/ModelNameField";
import { Modal, Pager } from "../../shared/components";
import { BinarySixViews } from "../../shared/BinarySixViews";
import type { PreviewView } from "../../shared/SixViewGallery";
import type { AssetSummary, AssetList } from "../../shared/request";
import type { PageSize } from "../../shared/types";
import { ImportModelDialog } from "./ImportModelDialog";
import { QueueIssue } from "../generation/QueuePreview";
import { sha256, nameSuffix } from "../generation/media";
import {
  workspaceNameFromDisplay,
  workspaceNameProblem,
} from "../../shared/model-names";
import { registrationDestination } from "../../shared/registration";
import { workshopHref } from "../../shared/workshop-path";

type Kind = "single" | "assembly";
const issueFor = (cause: unknown) =>
  cause instanceof QueueRequestError
    ? cause
    : new QueueRequestError(
        cause instanceof Error ? cause.message : "Request failed.",
        "error",
      );
export function StageAssetList({
  kind,
  teamId,
  expectedTeamId,
  onKindChange,
  canWrite = false,
  canAdmin = false,
  canSubmitRegistration = false,
  onEdit,
  onStartAssembly,
  initialImport = false,
  onCloseImport,
  onBusyChange,
}: {
  kind: Kind;
  teamId?: string;
  expectedTeamId?: string;
  onKindChange: (kind: Kind) => void;
  canWrite?: boolean;
  canAdmin?: boolean;
  canSubmitRegistration?: boolean;
  onEdit?: (id: string, kind: Kind) => void;
  onStartAssembly?: (id?: string) => void;
  initialImport?: boolean;
  onCloseImport?: () => void;
  onBusyChange?: (busy: boolean) => void;
}) {
  const [includeDeleted, setIncludeDeleted] = useState(false);
  const showDeleted = canAdmin && includeDeleted;
  const mutable = (asset: AssetSummary) =>
    canWrite && !asset.isDeleted && !asset.isCompetitionRegistered;
  const heading = kind === "assembly" ? t("組裝模型") : t("我的模型");
  const [preview, setPreview] = useState<AssetSummary>();
  const [selectedEntry, setSelectedEntry] = useState<AssetSummary>();
  const [importOpen, openImport] = useState(initialImport);
  function closeImport() {
    openImport(false);
    onCloseImport?.();
  }
  const [input, setInput] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<PageSize>(9);
  const [refresh, reload] = useState(0);
  const [result, setResult] = useState<{ key: string; data: AssetList }>();
  const [issue, setIssue] = useState<QueueRequestError>();
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    onBusyChange?.(busy);
    return () => onBusyChange?.(false);
  }, [busy, onBusyChange]);
  const [rename, setRename] = useState<AssetSummary>();
  const [deleting, setDeleting] = useState<AssetSummary>();
  const [name, setName] = useState("");
  const [renameIssue, setRenameIssue] = useState("");
  const renameInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (renameIssue && !busy) renameInput.current?.focus();
  }, [renameIssue, busy]);
  const writing = useRef<AbortController>();
  const importAttempt = useRef<{ file: File; signature: string; id: string }>();
  const mutation = useRef<{ key: string; id: string }>();
  const key = JSON.stringify([
    kind,
    teamId,
    expectedTeamId,
    showDeleted,
    query,
    page,
    pageSize,
    refresh,
  ]);
  const data = result?.key === key ? result.data : undefined;
  useEffect(() => {
    const c = new AbortController();
    setIssue(undefined);
    setLoading(true);
    void postWorkshop<AssetList>(
      "asset/list",
      {
        scope: kind,
        keyword: query || undefined,
        page,
        pageSize,
        ...(showDeleted ? { includeDeleted: true } : {}),
      },
      { teamId, expectedTeamId, signal: c.signal },
    )
      .then((value) => {
        if (!c.signal.aborted) {
          setResult({
            key,
            data: {
              ...value,
              items: value.items.filter(
                (asset) => showDeleted || !asset.isDeleted,
              ),
            },
          });
          if (page > 1 && !value.items.length)
            setPage(Math.max(1, Math.ceil(value.total / pageSize)));
        }
      })
      .catch((error) => {
        if (!c.signal.aborted) setIssue(issueFor(error));
      })
      .finally(() => {
        if (!c.signal.aborted) setLoading(false);
      });
    return () => c.abort();
  }, [key, kind, query, page, pageSize, teamId, expectedTeamId, showDeleted]);
  useEffect(() => () => writing.current?.abort(), []);
  async function importFile(file: File, displayName: string, target: Kind) {
    if (!canWrite || writing.current) throw Error("Import is unavailable.");
    const suffix = nameSuffix(workspaceNameFromDisplay(displayName));
    const signature = JSON.stringify([target, suffix]);
    if (
      importAttempt.current?.file !== file ||
      importAttempt.current.signature !== signature
    )
      importAttempt.current = { file, signature, id: randomRequestId() };
    const c = new AbortController();
    writing.current = c;
    setBusy(true);
    try {
      const digest = await sha256(file);
      if (c.signal.aborted) return;
      const form = new FormData();
      form.append("requestId", importAttempt.current.id);
      form.append("name", suffix);
      form.append("kind", target);
      form.append("mediaSha256", digest);
      form.append("file", file);
      await postWorkshop("asset/import", form, {
        teamId,
        expectedTeamId,
        signal: c.signal,
        timeout: 240000,
      });
      if (!c.signal.aborted) {
        importAttempt.current = undefined;
        closeImport();
        setQuery("");
        setInput("");
        setPage(1);
        reload((n) => n + 1);
        onKindChange(target);
      }
    } catch (cause) {
      if (!c.signal.aborted && isTerminalUploadFailure(cause))
        importAttempt.current = undefined;
      throw cause;
    } finally {
      if (writing.current === c) {
        writing.current = undefined;
        if (!c.signal.aborted) setBusy(false);
      }
    }
  }
  async function change(asset: AssetSummary, action: "rename" | "delete") {
    if (
      !mutable(asset) ||
      writing.current ||
      !data?.items.some(
        (row) => row.id === asset.id && row.revision === asset.revision,
      )
    )
      return;
    const c = new AbortController();
    writing.current = c;
    setBusy(true);
    setIssue(undefined);
    try {
      const newName = action === "rename" ? nameSuffix(name) : undefined;
      const fingerprint = JSON.stringify([
        action,
        asset.id,
        asset.revision,
        newName,
      ]);
      if (mutation.current?.key !== fingerprint)
        mutation.current = { key: fingerprint, id: randomRequestId() };
      const receipt = await postWorkshop<{
        id: string;
        revision: number;
        deleted?: boolean;
      }>(
        `asset/${action}`,
        {
          assetId: asset.id,
          expectedRevision: asset.revision,
          requestId: mutation.current.id,
          ...(newName ? { name: newName } : {}),
        },
        { teamId, expectedTeamId, signal: c.signal },
      );
      if (
        !receipt ||
        receipt.id !== asset.id ||
        !Number.isSafeInteger(receipt.revision) ||
        receipt.revision <= asset.revision ||
        (action === "delete" && receipt.deleted !== true)
      )
        throw new QueueRequestError("Invalid asset mutation receipt.", "error");
      if (!c.signal.aborted) {
        mutation.current = undefined;
        setRename(undefined);
        setDeleting(undefined);
        setPreview(undefined);
        setSelectedEntry((previous) =>
          previous?.id === asset.id ? undefined : previous,
        );
        reload((n) => n + 1);
      }
    } catch (error) {
      if (!c.signal.aborted) {
        const value = issueFor(error);
        if (action === "rename" && isWorkspaceNameConflict(value)) {
          setRenameIssue(t("此名稱已存在，請輸入其他名稱。"));
          return;
        }
        setIssue(value);
        if (value.code === 409) {
          setRename(undefined);
          setDeleting(undefined);
          setPreview(undefined);
          setSelectedEntry(undefined);
          reload((n) => n + 1);
        }
      }
    } finally {
      if (writing.current === c) {
        writing.current = undefined;
        if (!c.signal.aborted) setBusy(false);
      }
    }
  }
  const registration = (asset: AssetSummary) =>
    registrationDestination(
      document
        .querySelector('meta[name="workshop-registration-url"]')
        ?.getAttribute("content"),
      { id: asset.id, version: asset.revision },
      workshopHref("/registration"),
      teamId,
    );
  return (
    <section className="stage-catalog" aria-label={heading}>
      <div className="workshop-page-head stage-catalog-heading">
        <div>
          <h1>{t("我的模型")}</h1>
          <p>
            {t(
              canWrite
                ? "從這裡選一個零件放進場景，或開啟之前儲存的整套組裝。"
                : "檢視已儲存的單體與組裝模型。",
            )}
          </p>
        </div>
        {canWrite && (
          <div className="stage-catalog-actions">
            {kind === "assembly" && (
              <button
                type="button"
                className="primary"
                onClick={() => onStartAssembly?.()}
              >
                <Plus size={16} />
                {t("新建組裝")}
              </button>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={() => openImport(true)}
            >
              <Upload size={16} />
              {t("匯入模型")}
            </button>
          </div>
        )}
      </div>
      <div className="stage-catalog-toolbar">
        <SegmentedControl<Kind>
          label={t("模型類別")}
          options={[
            { value: "single", label: t("單體模型") },
            { value: "assembly", label: t("組裝模型") },
          ]}
          value={kind}
          onChange={onKindChange}
        />
        <form
          className="stage-catalog-search"
          onSubmit={(e) => {
            e.preventDefault();
            setQuery(input.trim());
            setPage(1);
          }}
        >
          <label className="workspace-search">
            <Search aria-hidden="true" />
            <input
              type="search"
              aria-label={searchHint("model")}
              placeholder={searchHint("model")}
              title={searchHint("model")}
              value={input}
              maxLength={128}
              onChange={(e) => setInput(e.target.value)}
            />
          </label>
          <button type="submit">{t("搜尋")}</button>
        </form>
      </div>
      {selectedEntry && kind === "assembly" && (
        <div
          className="entry-selection-bar"
          role="region"
          aria-label={t("前往參賽提交")}
        >
          <div className="entry-selection-info">
            <p>
              <span>{t("已選取 ·")} </span>
              <strong>{selectedEntry.name}</strong>
            </p>
            <small>
              {t("版本")} {selectedEntry.revision}{" "}
              {t("· 前往報名時會帶入這個版本，不會自動送出。")}
            </small>
          </div>
          <div className="entry-selection-actions">
            <button type="button" onClick={() => setSelectedEntry(undefined)}>
              {t("取消")}
            </button>
            <a className="assembly-pick" href={registration(selectedEntry)}>
              {t("前往參賽提交")}
            </a>
          </div>
        </div>
      )}
      {canAdmin && (
        <label className="stage-include-deleted">
          <input
            type="checkbox"
            checked={showDeleted}
            onChange={(event) => {
              setIncludeDeleted(event.target.checked);
              setPage(1);
              setPreview(undefined);
              setSelectedEntry(undefined);
            }}
          />
          {schemaCopy("includeDeleted")}
        </label>
      )}
      <QueueIssue issue={issue} />
      {loading ? (
        <RobotLoading label={t("載入中…")} />
      ) : data?.items.length === 0 ? (
        <div className="workspace-panel stage-catalog-empty">
          <strong>
            {t(canWrite ? "先找一個模型放進場景" : "尚無模型可檢視")}
          </strong>
          {canWrite && (
            <p>
              {t(
                "上傳已有檔案，或到機器人庫選一個標準模型。不會下載模型檔案。",
              )}
            </p>
          )}
        </div>
      ) : null}
      {data && (
        <>
          <ul className="library-result-list">
            {data.items.map((asset) => (
              <li
                className="workspace-panel"
                key={`${asset.id}:${asset.revision}`}
              >
                <button
                  type="button"
                  className="stage-card-media"
                  aria-label={t("預覽") + " " + asset.name}
                  onClick={() => setPreview(asset)}
                >
                  <ProtectedThumbnail
                    assetId={asset.id}
                    revision={asset.revision}
                    teamId={teamId}
                    expectedTeamId={expectedTeamId}
                    name={asset.name}
                    availableViews={asset.availableViews}
                    includeDeleted={showDeleted && asset.isDeleted === true}
                  />
                  {availablePreviewViews(asset.availableViews).length > 0 && (
                    <span
                      className="catalog-enlarge-indicator"
                      aria-hidden="true"
                    >
                      <Maximize2 />
                    </span>
                  )}
                </button>
                <div className="stage-card-heading">
                  <strong>{asset.name}</strong>
                  {mutable(asset) && (
                    <button
                      type="button"
                      className="stage-card-delete"
                      disabled={busy}
                      title={t("刪除模型")}
                      aria-label={t("刪除模型") + ": " + asset.name}
                      onClick={() => {
                        setIssue(undefined);
                        setDeleting(asset);
                      }}
                    >
                      <Trash2 size={16} />
                    </button>
                  )}
                </div>
                <p>{asset.format}</p>
                {asset.isDeleted && (
                  <span className="stage-asset-state deleted">
                    {schemaCopy("deleted")}
                  </span>
                )}
                {asset.isCompetitionRegistered && (
                  <span className="stage-asset-state registered">
                    {schemaCopy("registered")}
                  </span>
                )}
                {asset.updatedBy && (
                  <small className="stage-asset-audit">
                    {schemaCopy("updated")} · <bdi>{asset.updatedBy}</bdi> ·{" "}
                    {new Date(asset.updatedAt).toLocaleString(locale)}
                  </small>
                )}
                {asset.approximate === true && (
                  <small>{t("已簡化互動顯示（原始模型未變更）")}</small>
                )}
                <div
                  className="generation-controls asset-card-actions"
                  data-mutable={mutable(asset)}
                >
                  <button
                    type="button"
                    className="asset-card-secondary"
                    onClick={() => setPreview(asset)}
                  >
                    <Eye size={16} aria-hidden="true" />
                    <span>{t("檢視")}</span>
                  </button>
                  {mutable(asset) && (
                    <>
                      <button
                        type="button"
                        className="asset-card-secondary"
                        disabled={busy}
                        onClick={() => onEdit?.(asset.id, kind)}
                      >
                        <Pencil size={16} aria-hidden="true" />
                        <span>{t("編輯")}</span>
                      </button>
                      <button
                        type="button"
                        className="asset-card-secondary"
                        disabled={busy}
                        onClick={() => {
                          setIssue(undefined);
                          setRename(asset);
                          setRenameIssue("");
                          setName(workspaceNameFromDisplay(asset.name));
                        }}
                      >
                        <Type size={16} aria-hidden="true" />
                        <span>{t("重命名")}</span>
                      </button>
                      {kind === "single" && onStartAssembly && (
                        <button
                          type="button"
                          className="asset-card-primary"
                          disabled={busy}
                          onClick={() => onStartAssembly(asset.id)}
                        >
                          <Boxes size={17} aria-hidden="true" />
                          <span>{t("開始組裝")}</span>
                          <ArrowUpRight size={15} aria-hidden="true" />
                        </button>
                      )}
                      {kind === "assembly" && canSubmitRegistration && (
                        <button
                          type="button"
                          className="assembly-pick asset-card-primary"
                          aria-expanded={selectedEntry?.id === asset.id}
                          onClick={() => setSelectedEntry(asset)}
                        >
                          <span>{t("挑選參賽")}</span>
                          <ArrowUpRight size={15} aria-hidden="true" />
                        </button>
                      )}
                    </>
                  )}
                </div>
              </li>
            ))}
          </ul>
          <Pager
            page={page}
            total={data.total}
            pageSize={pageSize}
            turn={setPage}
            onPageSize={(size) => {
              setPageSize(size);
              setPage(1);
            }}
          />
        </>
      )}
      {importOpen && canWrite && (
        <ImportModelDialog
          initialKind={kind}
          hideFilename
          upload={importFile}
          close={() => closeImport()}
        />
      )}
      {preview && (
        <AssetPreview
          key={`${preview.id}:${preview.revision}:${teamId}`}
          asset={preview}
          teamId={teamId}
          expectedTeamId={expectedTeamId}
          includeDeleted={showDeleted && preview.isDeleted === true}
          close={() => setPreview(undefined)}
        />
      )}
      {rename && canWrite && (
        <Modal
          title={t("重命名")}
          close={() => setRename(undefined)}
          closeDisabled={busy}
          className="workspace-model-action-modal"
        >
          <form
            className="workspace-model-action-form"
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              const problem = workspaceNameProblem(name);
              if (problem) {
                setRenameIssue(
                  t(
                    problem === "required"
                      ? "請填寫模型名稱。"
                      : "名稱不得包含不支援字元，且最多 {0} 個字元。",
                    [128],
                  ),
                );
                renameInput.current?.focus();
                return;
              }
              setRenameIssue("");
              void change(rename, "rename");
            }}
          >
            <ModelNameField
              prefix={rename.kind === "assembly" ? "ASSEMBLY-" : "SINGLE-"}
              value={name}
              onChange={(value) => {
                setName(value);
                setRenameIssue("");
              }}
              inputRef={renameInput}
              aria-invalid={!!renameIssue}
              aria-describedby={
                renameIssue ? "workspace-rename-name-issue" : undefined
              }
              disabled={busy}
              required
              suffixLimit={128}
            />
            {renameIssue && (
              <p
                id="workspace-rename-name-issue"
                role="alert"
                className="model-name-error"
              >
                {renameIssue}
              </p>
            )}
            <QueueIssue issue={issue} />
            <footer className="dialog-actions workspace-model-action-footer">
              <button
                type="button"
                disabled={busy}
                onClick={() => setRename(undefined)}
              >
                {t("取消")}
              </button>
              <button type="submit" className="primary" disabled={busy}>
                {t("儲存")}
              </button>
            </footer>
          </form>
        </Modal>
      )}
      {deleting && canWrite && (
        <Modal
          title={t("刪除模型")}
          close={() => setDeleting(undefined)}
          closeDisabled={busy}
          initialFocus="cancel"
          className="workspace-model-action-modal workspace-model-delete-modal"
        >
          <div className="workspace-model-action-form">
            <p className="workspace-model-delete-name">{deleting.name}</p>
            <QueueIssue issue={issue} />
            <footer className="dialog-actions workspace-model-action-footer">
              <button
                type="button"
                data-modal-cancel
                disabled={busy}
                onClick={() => setDeleting(undefined)}
              >
                {t("取消")}
              </button>
              <button
                type="button"
                className="danger"
                data-testid="workspace-asset-delete-confirm"
                disabled={busy}
                onClick={() => void change(deleting, "delete")}
              >
                {t("刪除")}
              </button>
            </footer>
          </div>
        </Modal>
      )}
    </section>
  );
}
function AssetPreview({
  asset,
  teamId,
  expectedTeamId,
  includeDeleted = false,
  close,
}: {
  asset: AssetSummary;
  teamId?: string;
  expectedTeamId?: string;
  includeDeleted?: boolean;
  close: () => void;
}) {
  const fetchView = useCallback(
    (view: PreviewView, signal: AbortSignal) =>
      postWorkshop<Blob>(
        "asset/preview",
        {
          assetId: asset.id,
          source: "workspace",
          expectedRevision: asset.revision,
          view,
          ...(includeDeleted ? { includeDeleted: true } : {}),
        },
        { teamId, expectedTeamId, signal, responseType: "blob" },
      ),
    [asset.id, asset.revision, teamId, expectedTeamId, includeDeleted],
  );
  return (
    <Modal title={asset.name} close={close} className="asset-six-modal">
      {asset.approximate === true && (
        <p role="status">{t("已簡化互動顯示（原始模型未變更）")}</p>
      )}
      <BinarySixViews
        fetchView={fetchView}
        name={asset.name}
        availableViews={asset.availableViews}
        allowOverview={false}
      />
    </Modal>
  );
}
