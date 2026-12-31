import { availablePreviewViews } from "../../shared/preview-views";
import { schemaCopy } from "../../i18n/workbench-schema";
import { RobotLoading } from "../../shared/RobotRunner";
import { SegmentedControl } from "../../shared/SegmentedControl";
import { libraryPurpose } from "../../i18n/library-purpose";
import { randomRequestId } from "../../shared/browser-crypto";
import {
  Upload,
  Eye,
  Maximize2,
  EyeOff,
  Pencil,
  Trash2,
  Factory,
  Shapes,
  Gauge,
} from "lucide-react";
import { displayPreparationCopy } from "../../i18n/library-display-prepare";
import "./stage-catalog.css";
import { ProtectedThumbnail } from "../../shared/ProtectedThumbnail";
import { Modal, Pager } from "../../shared/components";
import { BinarySixViews } from "../../shared/BinarySixViews";
import type { PreviewView } from "../../shared/SixViewGallery";
import { binaryStagePreview } from "../../shared/stage-preview";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  robotLibraryStageMessages,
  libraryVisibilityMessages,
} from "../../i18n/robot-library-stage";
import { locale, t } from "../../i18n/locale";
import {
  QueueRequestError,
  postWorkshop,
  stageHttp,
} from "../../shared/stage-http";
import { QueueIssue } from "../generation/QueuePreview";
import { LibraryReference, ManufacturerLineups } from "./LibraryReference";
import { LibraryBrowseFilters } from "./LibraryBrowseFilters";
import {
  LibraryMetadataDialog,
  type LibraryMetadataFields,
} from "./LibraryMetadataDialog";
import { libraryMaintenanceMessages } from "../../i18n/library-maintenance";
import {
  searchLibraryTaxonomy,
  createLibraryTaxonomy,
} from "./library-admin-taxonomy";
import { LibraryAdminUpload } from "./LibraryAdminUpload";
import type { LibraryAdminAdapter } from "./library-admin-contract";
import "./library-category-filter.css";

const fetchPreview = binaryStagePreview("robot-library");
import type {
  AssetSummary,
  AssetList,
  LibraryAssetType,
} from "../../shared/request";
import type { PageSize } from "../../shared/types";
import { sha256 } from "../generation/media";
const catalog = stageHttp("robot-library");
const upload = stageHttp("robot-library-admin");
type Facet = { id: string; displayName: string; slug: string; count?: number };
type Model = AssetSummary;
type Results = AssetList;
const option = (item: Facet, current: boolean) => ({
  id: item.id,
  name: item.displayName,
  count: current ? item.count : undefined,
});
function facetTotal(facets?: readonly Facet[]) {
  if (
    !facets ||
    facets.some((f) => !Number.isSafeInteger(f.count) || f.count! < 0)
  )
    return undefined;
  return facets.reduce((sum, f) => sum + f.count!, 0);
}
function tagColor(id: string | undefined, type: "vendor" | "category") {
  let hash = type === "vendor" ? 11 : 37;
  for (const c of id ?? "")
    hash = (Math.imul(hash, 31) + c.codePointAt(0)!) >>> 0;
  return hash % 6;
}
function toIssue(error: unknown) {
  return error instanceof QueueRequestError
    ? error
    : new QueueRequestError("Request failed.", "error");
}
type VisibilityReceipt = {
  id: string;
  revision: number;
  visible: boolean;
  status: "published" | "unlisted";
  ready: boolean;
};
function knownVisibility(model: Pick<Model, "visible" | "status">) {
  return (
    typeof model.visible === "boolean" &&
    model.status === (model.visible ? "published" : "unlisted")
  );
}
function validRevision(value: number) {
  return Number.isSafeInteger(value) && value >= 0;
}
async function verifyAdmin(signal: AbortSignal, teamId?: string) {
  return (
    (
      await postWorkshop<{ libraryAdmin: boolean }>(
        "access/context",
        {},
        { signal, teamId },
      )
    ).libraryAdmin === true
  );
}
async function changeVisibility(
  assetId: string,
  revision: number,
  visible: boolean,
  requestId: string,
  signal: AbortSignal,
) {
  const { data } = await upload.post<VisibilityReceipt>(
    "visibility",
    { assetId, expectedRevision: revision, visible, requestId },
    { signal, timeout: 240000 },
  );
  if (
    !data ||
    data.id !== assetId ||
    !validRevision(data.revision) ||
    data.revision <= revision ||
    data.visible !== visible ||
    !knownVisibility(data) ||
    data.ready !== true
  )
    throw new QueueRequestError("Invalid library visibility receipt.", "error");
  return data;
}
export function StageRobotLibrary({
  adminUi,
  authority,
  teamId,
  adminPage,
  readOnly = false,
  onAdmin,
  onCancel,
  onBusyChange,
}: {
  adminUi: boolean;
  authority: object;
  teamId?: string;
  adminPage: boolean;
  readOnly?: boolean;
  onAdmin: () => void;
  onCancel: () => void;
  onBusyChange?: (busy: boolean) => void;
}) {
  const [preview, selectPreview] = useState<Model>();
  const [includeUnlisted, setIncludeUnlisted] = useState(false);
  const [includeDeleted, setIncludeDeleted] = useState(false);
  const privateSelection = useRef(false);
  privateSelection.current = includeUnlisted || includeDeleted;
  // The route's verified access/context is the display authority; do not race
  // it against a redundant implicit-scope request. Any local denial only
  // suppresses the current observed authority until the router revalidates.
  const authorityRef = useRef(authority);
  authorityRef.current = authority;
  const [deniedAuthority, setDeniedAuthority] = useState<object>();
  const verifyScopedAdmin = useCallback(
    (signal: AbortSignal) => verifyAdmin(signal, teamId),
    [teamId],
  );
  const [confirmVisibility, setConfirmVisibility] = useState<Model>();
  const [editing, setEditing] = useState<Model>();
  const [deleting, setDeleting] = useState<Model>();
  const [metadataBusy, setMetadataBusy] = useState(false);
  const [preparing, setPreparing] = useState<string>();
  const [prepareNotice, setPrepareNotice] = useState<{
    id: string;
    status: "ready" | "not_needed" | "unavailable";
  }>();
  const prepareAttempt = useRef<{ signature: string; id: string }>();
  const [metadataIssue, setMetadataIssue] = useState<QueueRequestError>();
  const metadataRequest = useRef<AbortController>();
  const metadataAttempt = useRef<{ signature: string; id: string }>();
  const maintenanceCopy = libraryMaintenanceMessages[locale];
  const [visibilityBusy, setVisibilityBusy] = useState(false);
  useEffect(() => {
    onBusyChange?.(visibilityBusy || metadataBusy);
    return () => onBusyChange?.(false);
  }, [visibilityBusy, metadataBusy, onBusyChange]);
  const visibilityRequest = useRef<AbortController>();
  const visibilityAttempt = useRef<{ signature: string; id: string }>();
  const adminAllowed = adminUi && deniedAuthority !== authority;
  const privateList = adminAllowed && (includeUnlisted || includeDeleted);
  const showDeleted = adminAllowed && includeDeleted;
  const copy = libraryVisibilityMessages[locale];
  const [assetType, setAssetType] = useState<LibraryAssetType>("robot");
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [category, selectCategory] = useState<string>();
  const [vendors, selectVendors] = useState<string[]>([]);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<PageSize>(9);
  const [revision, bump] = useState(0);
  const [result, setResult] = useState<{ key: string; value: Results }>();
  const [facets, setFacets] = useState<Results>();
  const [categoryChoices, setCategoryChoices] = useState<Facet[]>([]);
  const [issue, setIssue] = useState<QueueRequestError>();

  function clearCatalogScope() {
    selectPreview(undefined);
    setConfirmVisibility(undefined);
    setEditing(undefined);
    setDeleting(undefined);
    selectCategory(undefined);
    selectVendors([]);
    setPage(1);
    setResult(undefined);
    setFacets(undefined);
    setCategoryChoices([]);
  }
  function loseAdmin() {
    setPreparing(undefined);
    setPrepareNotice(undefined);
    prepareAttempt.current = undefined;
    setDeniedAuthority(authorityRef.current);
    metadataRequest.current?.abort();
    setEditing(undefined);
    setDeleting(undefined);
    setMetadataBusy(false);
    setIncludeUnlisted(false);
    setIncludeDeleted(false);
    if (privateSelection.current) {
      clearCatalogScope();
      bump((n) => n + 1);
    }
  }
  useEffect(() => {
    if (adminPage) return;
    const focused = () => {
      if (document.visibilityState !== "visible" || !privateSelection.current)
        return;
      // The router revalidates on the same focus/visibility event. Hide
      // private content immediately until its new verified context arrives.
      setDeniedAuthority(authorityRef.current);
      selectPreview(undefined);
      setConfirmVisibility(undefined);
      visibilityRequest.current?.abort();
      setVisibilityBusy(false);
      metadataRequest.current?.abort();
      setPreparing(undefined);
      setPrepareNotice(undefined);
      setEditing(undefined);
      setDeleting(undefined);
      setMetadataBusy(false);
      setResult(undefined);
      setFacets(undefined);
      setCategoryChoices([]);
    };
    window.addEventListener("focus", focused);
    document.addEventListener("visibilitychange", focused);
    return () => {
      visibilityRequest.current?.abort();
      metadataRequest.current?.abort();
      window.removeEventListener("focus", focused);
      document.removeEventListener("visibilitychange", focused);
    };
  }, [adminPage]);
  async function submitVisibility() {
    const model = confirmVisibility;
    if (
      !adminAllowed ||
      !privateList ||
      !model ||
      model.isDeleted ||
      !knownVisibility(model) ||
      visibilityRequest.current ||
      metadataRequest.current
    )
      return;
    const ctrl = new AbortController();
    visibilityRequest.current = ctrl;
    setVisibilityBusy(true);
    setIssue(undefined);
    const desired = !model.visible;
    const signature = JSON.stringify([model.id, model.revision, desired]);
    if (visibilityAttempt.current?.signature !== signature)
      visibilityAttempt.current = { signature, id: randomRequestId() };
    try {
      if (!(await verifyScopedAdmin(ctrl.signal))) {
        if (!ctrl.signal.aborted) loseAdmin();
        return;
      }
      if (ctrl.signal.aborted) return;
      await changeVisibility(
        model.id,
        model.revision,
        desired,
        visibilityAttempt.current.id,
        ctrl.signal,
      );
      if (!ctrl.signal.aborted) {
        visibilityAttempt.current = undefined;
        setConfirmVisibility(undefined);
        selectPreview(undefined);
        bump((n) => n + 1);
      }
    } catch (error) {
      if (!ctrl.signal.aborted) {
        const value = toIssue(error);
        setIssue(value);
        if ([401, 403].includes(value.code)) loseAdmin();
        else if (value.code === 409) {
          setConfirmVisibility(undefined);
          bump((n) => n + 1);
        }
      }
    } finally {
      if (visibilityRequest.current === ctrl) {
        visibilityRequest.current = undefined;
        setVisibilityBusy(false);
      }
    }
  }
  async function prepareDisplay(model: Model) {
    if (
      !adminAllowed ||
      metadataRequest.current ||
      visibilityRequest.current ||
      model.isDeleted ||
      model.format.toLowerCase() !== "glb" ||
      model.displayPreparationAvailable !== true ||
      !validRevision(model.revision)
    )
      return;
    const ctrl = new AbortController();
    metadataRequest.current = ctrl;
    setMetadataBusy(true);
    setPreparing(model.id);
    setPrepareNotice(undefined);
    const signature = JSON.stringify([model.id, model.revision]);
    if (prepareAttempt.current?.signature !== signature)
      prepareAttempt.current = { signature, id: randomRequestId() };
    try {
      if (!(await verifyScopedAdmin(ctrl.signal))) {
        if (!ctrl.signal.aborted) loseAdmin();
        return;
      }
      if (ctrl.signal.aborted) return;
      const data = await postWorkshop<{
        assetId: string;
        status: "ready" | "not_needed" | "unavailable";
      }>(
        "library/display-prepare",
        {
          assetId: model.id,
          expectedRevision: model.revision,
          requestId: prepareAttempt.current.id,
        },
        { teamId, signal: ctrl.signal, inlineIssue: true },
      );
      if (ctrl.signal.aborted) return;
      if (
        data?.assetId !== model.id ||
        !["ready", "not_needed", "unavailable"].includes(data?.status)
      )
        throw new QueueRequestError("Invalid preparation receipt.", "error");
      // A definite server result releases the request ID; a lost network
      // response keeps it for a safe manual retry of this revision.
      prepareAttempt.current = undefined;
      setPrepareNotice({ id: model.id, status: data.status });
      bump((n) => n + 1);
    } catch (error) {
      if (!ctrl.signal.aborted) {
        const issue = toIssue(error);
        if ([401, 403].includes(issue.code)) loseAdmin();
        else {
          setPrepareNotice({ id: model.id, status: "unavailable" });
          if ([404, 409].includes(issue.code)) {
            prepareAttempt.current = undefined;
            bump((n) => n + 1);
          }
        }
      }
    } finally {
      if (metadataRequest.current === ctrl) {
        metadataRequest.current = undefined;
        setPreparing(undefined);
        setMetadataBusy(false);
      }
    }
  }
  async function submitMetadata(model: Model, fields?: LibraryMetadataFields) {
    if (
      !adminAllowed ||
      metadataRequest.current ||
      visibilityRequest.current ||
      !validRevision(model.revision)
    )
      return;
    const ctrl = new AbortController();
    metadataRequest.current = ctrl;
    setMetadataBusy(true);
    setMetadataIssue(undefined);
    const operation = fields ? "update" : "delete";
    const payload = {
      assetId: model.id,
      expectedRevision: model.revision,
      ...fields,
    };
    const signature = JSON.stringify([operation, payload]);
    if (metadataAttempt.current?.signature !== signature)
      metadataAttempt.current = { signature, id: randomRequestId() };
    try {
      if (!(await verifyScopedAdmin(ctrl.signal))) {
        if (!ctrl.signal.aborted) loseAdmin();
        return;
      }
      if (ctrl.signal.aborted) return;
      const { data: receipt } = await upload.post<{
        id: string;
        revision: number;
        deleted?: boolean;
        name?: string;
        vendorId?: string;
        categoryId?: string;
        referenceUrl?: string | null;
      }>(
        operation,
        { ...payload, requestId: metadataAttempt.current.id },
        { signal: ctrl.signal, timeout: 65000 },
      );
      if (ctrl.signal.aborted) return;
      if (
        !receipt ||
        receipt.id !== model.id ||
        !validRevision(receipt.revision) ||
        receipt.revision <= model.revision ||
        (fields
          ? receipt.name !== fields.name ||
            receipt.vendorId !== fields.vendorId ||
            receipt.categoryId !== fields.categoryId ||
            (receipt.referenceUrl ?? null) !== fields.referenceUrl
          : receipt.deleted !== true)
      )
        throw new QueueRequestError(
          "Invalid library maintenance receipt.",
          "error",
        );
      metadataAttempt.current = undefined;
      setEditing(undefined);
      setDeleting(undefined);
      selectPreview(undefined);
      bump((n) => n + 1);
    } catch (error) {
      if (!ctrl.signal.aborted) {
        const value = toIssue(error);
        setMetadataIssue(value);
        if ([401, 403].includes(value.code)) loseAdmin();
        else if (
          value.code === 404 ||
          (value.code === 409 &&
            value.message.startsWith("The object has changed"))
        ) {
          setEditing(undefined);
          setDeleting(undefined);
          bump((n) => n + 1);
        }
      }
    } finally {
      if (metadataRequest.current === ctrl) {
        metadataRequest.current = undefined;
        setMetadataBusy(false);
      }
    }
  }
  function startMaintenance(model: Model, kind: "edit" | "delete") {
    if (!adminAllowed || model.isDeleted || metadataBusy || visibilityBusy)
      return;
    setMetadataIssue(undefined);
    metadataAttempt.current = undefined;
    if (kind === "edit") setEditing(model);
    else setDeleting(model);
  }
  const readKey = JSON.stringify([
    assetType,
    privateList,
    showDeleted,
    includeUnlisted,
    search,
    category,
    vendors,
    page,
    pageSize,
    revision,
  ]);
  const data = result?.key === readKey ? result.value : undefined;
  const categoryCounts = new Map(data?.categories?.map((f) => [f.id, f.count]));
  useEffect(() => {
    if (adminPage) return;
    const signal = new AbortController();
    setIssue(undefined);
    void catalog
      .post<Results>(
        "list",
        {
          scope: "library",
          ...(assetType === "fab_static" ? { assetType } : {}),
          ...(privateList && includeUnlisted ? { includeUnlisted: true } : {}),
          ...(showDeleted ? { includeDeleted: true } : {}),
          keyword: search || undefined,
          categoryId: category,
          vendorIds: vendors.length ? vendors : undefined,
          page,
          pageSize,
        },
        { signal: signal.signal },
      )
      .then(({ data }) => {
        if (!signal.signal.aborted) {
          if (
            data.items.some(
              (row) =>
                (row.isDeleted && !showDeleted) ||
                (privateList
                  ? !knownVisibility(row)
                  : row.visible === false || row.status === "unlisted"),
            )
          )
            throw new QueueRequestError(
              "Invalid library list response.",
              "error",
            );
          // Old responses have no purpose and are standard robot assets.
          // A mixed/mismatched response must not leak into the other purpose.
          if (
            data.items.some((item) => (item.assetType ?? "robot") !== assetType)
          )
            throw new QueueRequestError(
              "Invalid library list response.",
              "error",
            );
          setResult({ key: readKey, value: data });
          if (page > 1 && data.items.length === 0)
            setPage(Math.max(1, Math.ceil(data.total / pageSize)));
          setFacets(data);
          // Keep category choices independent of selected vendors so a category
          // switch is always available and can clear incompatible vendors.
          if (!vendors.length) setCategoryChoices(data.categories ?? []);
        }
      })
      .catch((error) => {
        if (!signal.signal.aborted) {
          const value = toIssue(error);
          setIssue(value);
          if (privateList && [401, 403].includes(value.code)) loseAdmin();
        }
      });
    return () => signal.abort();
  }, [
    adminPage,
    page,
    pageSize,
    category,
    readKey,
    search,
    vendors,
    privateList,
  ]);
  return adminPage ? (
    <StageRobotAdmin
      onCancel={onCancel}
      onBusyChange={onBusyChange}
      verifyAccess={verifyScopedAdmin}
    />
  ) : (
    <section className="stage-catalog" aria-label="Robot Library">
      <div className="workshop-page-head stage-catalog-heading">
        <div>
          <h1>Robot Library</h1>
          <p>
            {t(
              readOnly
                ? "檢視機器人資源庫的既有模型。"
                : "檢視規格，從標準件開始組裝，或在 3D 編輯器中加入到現有場景。",
            )}
          </p>
        </div>
        {adminAllowed && (
          <button type="button" className="primary" onClick={onAdmin}>
            <Upload size={16} />
            {t("上傳標準模型")}
          </button>
        )}
      </div>
      <SegmentedControl<LibraryAssetType>
        className="library-purpose-control"
        label={libraryPurpose("purpose")}
        options={[
          { value: "robot", label: libraryPurpose("robot") },
          { value: "fab_static", label: libraryPurpose("fab") },
        ]}
        value={assetType}
        onChange={(next) => {
          clearCatalogScope();
          setAssetType(next);
          bump((n) => n + 1);
        }}
      />
      <LibraryBrowseFilters
        query={query}
        search={search}
        category={category}
        vendorIds={vendors}
        categories={categoryChoices.map((f) => ({
          id: f.id,
          name: f.displayName,
          count: categoryCounts.get(f.id),
        }))}
        categoryCount={facetTotal(data?.categories)}
        vendors={Array.from(
          new Map([
            ...(facets?.vendorFacets?.map(
              (f) => [f.id, option(f, !!data)] as const,
            ) ?? []),
            ...(facets?.vendors
              ?.filter((f) => vendors.includes(f.id))
              .map((f) => [f.id, option(f, !!data)] as const) ?? []),
          ]).values(),
        )}
        vendorCount={facetTotal(data?.vendorFacets)}
        total={data?.total}
        loading={!data && !issue}
        onQuery={setQuery}
        onSearch={() => {
          setSearch(query.trim());
          setPage(1);
          bump((n) => n + 1);
        }}
        onCategory={(id) => {
          selectCategory(id);
          selectVendors([]);
          setPage(1);
        }}
        onVendors={(ids) => {
          if (ids.length > 100 || !data) return;
          selectVendors(ids);
          setPage(1);
        }}
        onReset={() => {
          setQuery("");
          setSearch("");
          selectCategory(undefined);
          selectVendors([]);
          setPage(1);
        }}
        footer={
          <>
            {adminAllowed && (
              <label className="stage-library-visibility-filter">
                <input
                  type="checkbox"
                  checked={includeUnlisted}
                  onChange={(event) => {
                    clearCatalogScope();
                    setIncludeUnlisted(event.target.checked);
                  }}
                />
                {copy[0]}
              </label>
            )}
            {adminAllowed && (
              <label className="stage-library-visibility-filter">
                <input
                  type="checkbox"
                  checked={showDeleted}
                  onChange={(event) => {
                    clearCatalogScope();
                    setIncludeDeleted(event.target.checked);
                  }}
                />
                {schemaCopy("includeDeleted")}
              </label>
            )}
          </>
        }
      />
      {assetType === "robot" && (
        <ManufacturerLineups
          links={data?.resourceLinks ?? facets?.resourceLinks}
        />
      )}
      <QueueIssue issue={issue} />
      {!data && !issue && <RobotLoading label={t("載入中…")} />}
      {data?.items.length === 0 && (
        <p className="stage-catalog-empty">{t("沒有匹配的模型")}</p>
      )}
      <ul className="library-result-list">
        {data?.items.map((model) => (
          <li className="workspace-panel" key={model.id}>
            <button
              type="button"
              className="stage-card-media"
              aria-label={t("預覽") + " " + model.name}
              onClick={() => selectPreview(model)}
            >
              <ProtectedThumbnail
                assetId={model.id}
                revision={model.revision}
                source="library"
                name={model.name}
                availableViews={model.availableViews}
                includeUnlisted={privateList}
                includeDeleted={showDeleted && model.isDeleted === true}
              />
              {availablePreviewViews(model.availableViews).length > 0 && (
                <span className="catalog-enlarge-indicator" aria-hidden="true">
                  <Maximize2 />
                </span>
              )}
            </button>
            <div className="stage-library-card-title">
              <div className="stage-library-card-name">
                <strong>{model.name}</strong>
                {model.isDeleted && (
                  <span className="stage-asset-state deleted">
                    {schemaCopy("deleted")}
                  </span>
                )}
                {privateList && knownVisibility(model) && (
                  <span
                    className={
                      "stage-library-status " +
                      (model.visible ? "published" : "unlisted")
                    }
                  >
                    {model.visible
                      ? copy[1]
                      : robotLibraryStageMessages[locale][0]}
                  </span>
                )}
              </div>
              <div className="stage-library-card-quick">
                <LibraryReference
                  href={model.referenceUrl ?? undefined}
                  iconOnly
                />
                <button
                  type="button"
                  className="library-card-view"
                  aria-label={t("檢視")}
                  data-tooltip={t("檢視")}
                  onClick={() => selectPreview(model)}
                >
                  <Eye size={18} aria-hidden="true" />
                </button>
              </div>
            </div>
            <div className="stage-library-tags">
              <span
                className="library-card-tag"
                data-kind="vendor"
                data-tone={tagColor(model.vendorId, "vendor")}
                title={
                  data?.vendors?.find((v) => v.id === model.vendorId)
                    ?.displayName ?? model.vendorId
                }
              >
                <Factory size={13} aria-hidden="true" />
                <span>
                  {data?.vendors?.find((v) => v.id === model.vendorId)
                    ?.displayName ?? model.vendorId}
                </span>
              </span>
              <span
                className="library-card-tag"
                data-kind="category"
                data-tone={tagColor(model.categoryId, "category")}
                title={
                  data?.categories?.find((v) => v.id === model.categoryId)
                    ?.displayName ?? model.categoryId
                }
              >
                <Shapes size={13} aria-hidden="true" />
                <span>
                  {data?.categories?.find((v) => v.id === model.categoryId)
                    ?.displayName ?? model.categoryId}
                </span>
              </span>
              <span
                className="library-card-format"
                title={
                  ["zip", "7z"].includes(model.format.toLowerCase())
                    ? "URDF · " + model.format.toUpperCase()
                    : model.format.toUpperCase()
                }
              >
                {["zip", "7z"].includes(model.format.toLowerCase())
                  ? "URDF"
                  : model.format.toUpperCase()}
              </span>
            </div>

            {privateList && !model.isDeleted && knownVisibility(model) && (
              <button
                className="stage-library-visibility-action"
                type="button"
                disabled={metadataBusy || visibilityBusy}
                onClick={() => setConfirmVisibility(model)}
              >
                {model.visible ? (
                  <EyeOff size={15} aria-hidden="true" />
                ) : (
                  <Eye size={15} aria-hidden="true" />
                )}
                {model.visible ? copy[2] : robotLibraryStageMessages[locale][1]}
              </button>
            )}
            {adminAllowed &&
              !model.isDeleted &&
              model.format.toLowerCase() === "glb" &&
              model.displayPreparationAvailable === true && (
                <button
                  type="button"
                  className="stage-library-display-prepare"
                  data-testid="library-display-prepare"
                  disabled={metadataBusy || visibilityBusy}
                  aria-label={
                    displayPreparationCopy("prepare") + " " + model.name
                  }
                  onClick={() => void prepareDisplay(model)}
                >
                  {preparing === model.id ? (
                    <RobotLoading
                      compact
                      label={displayPreparationCopy("preparing")}
                    />
                  ) : (
                    <>
                      <Gauge size={16} aria-hidden="true" />
                      {displayPreparationCopy("prepare")}
                    </>
                  )}
                </button>
              )}
            {adminAllowed && prepareNotice?.id === model.id && (
              <p
                data-testid="library-display-notice"
                className="stage-library-display-notice"
                role={
                  prepareNotice.status === "unavailable" ? "alert" : "status"
                }
              >
                {displayPreparationCopy(prepareNotice.status)}
              </p>
            )}
            {adminAllowed && !model.isDeleted && (
              <div
                className="stage-library-maintenance"
                aria-label={maintenanceCopy[0]}
              >
                <button
                  type="button"
                  data-testid="library-edit"
                  disabled={metadataBusy || visibilityBusy}
                  title={maintenanceCopy[0]}
                  aria-label={maintenanceCopy[0] + " " + model.name}
                  onClick={() => startMaintenance(model, "edit")}
                >
                  <Pencil size={15} aria-hidden="true" />
                  <span>{maintenanceCopy[0]}</span>
                </button>
                <button
                  type="button"
                  className="stage-library-delete"
                  data-testid="library-delete"
                  disabled={metadataBusy || visibilityBusy}
                  title={t("刪除")}
                  aria-label={t("刪除") + " " + model.name}
                  onClick={() => startMaintenance(model, "delete")}
                >
                  <Trash2 size={16} aria-hidden="true" />
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
      {data && (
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
      )}
      {preview && (!(includeUnlisted || includeDeleted) || privateList) && (
        <StageRobotPreview
          key={preview.id + ":" + preview.revision + ":" + privateList}
          model={preview}
          includeUnlisted={privateList}
          includeDeleted={showDeleted && preview.isDeleted === true}
          onDenied={loseAdmin}
          close={() => selectPreview(undefined)}
        />
      )}
      {editing && adminAllowed && (
        <LibraryMetadataDialog
          model={editing}
          vendorName={
            data?.vendors?.find((v) => v.id === editing.vendorId)?.displayName
          }
          categoryName={
            data?.categories?.find((v) => v.id === editing.categoryId)
              ?.displayName
          }
          busy={metadataBusy}
          issue={metadataIssue}
          onChange={() => setMetadataIssue(undefined)}
          verifyAdmin={verifyScopedAdmin}
          onAccessLost={loseAdmin}
          close={() => {
            if (!metadataBusy) setEditing(undefined);
          }}
          save={(fields) => void submitMetadata(editing, fields)}
        />
      )}
      {deleting && adminAllowed && (
        <Modal
          title={t("刪除")}
          close={() => {
            if (!metadataBusy) setDeleting(undefined);
          }}
          closeDisabled={metadataBusy}
          initialFocus="cancel"
          className="library-delete-dialog"
        >
          <div data-testid="library-delete-dialog">
            <p className="stage-visibility-model">{deleting.name}</p>
            <QueueIssue issue={metadataIssue} />
            <div className="stage-visibility-confirm">
              <button
                type="button"
                data-modal-cancel
                disabled={metadataBusy}
                onClick={() => setDeleting(undefined)}
              >
                {t("取消")}
              </button>
              <button
                type="button"
                className="library-delete-confirm"
                data-testid="library-delete-confirm"
                disabled={metadataBusy}
                onClick={() => void submitMetadata(deleting)}
              >
                {t("刪除")}
              </button>
            </div>
          </div>
        </Modal>
      )}
      {confirmVisibility && privateList && (
        <Modal
          title={
            confirmVisibility.visible
              ? copy[2]
              : robotLibraryStageMessages[locale][1]
          }
          close={() => {
            if (!visibilityBusy) setConfirmVisibility(undefined);
          }}
          className="delete-resume-modal"
          closeDisabled={visibilityBusy}
        >
          <p className="stage-visibility-model">{confirmVisibility.name}</p>
          <QueueIssue issue={issue} />
          <div className="stage-visibility-confirm">
            <button
              type="button"
              disabled={visibilityBusy}
              onClick={() => setConfirmVisibility(undefined)}
            >
              {t("取消")}
            </button>
            <button
              type="button"
              disabled={visibilityBusy}
              className="primary"
              onClick={() => void submitVisibility()}
            >
              {confirmVisibility.visible
                ? copy[2]
                : robotLibraryStageMessages[locale][1]}
            </button>
          </div>
        </Modal>
      )}
    </section>
  );
}
function StageRobotPreview({
  model,
  close,
  includeUnlisted = false,
  includeDeleted = false,
  onDenied,
}: {
  model: Pick<Model, "id" | "revision" | "name" | "availableViews">;
  close: () => void;
  includeUnlisted?: boolean;
  includeDeleted?: boolean;
  onDenied?: () => void;
}) {
  const [detail, setDetail] = useState<Model>();
  const [issue, setIssue] = useState<QueueRequestError>();
  const current = includeUnlisted ? detail : model;
  const callbacks = useRef({ onDenied, close });
  callbacks.current = { onDenied, close };
  useEffect(() => {
    if (!includeUnlisted) return;
    const ctrl = new AbortController();
    void postWorkshop<Model>(
      "asset/detail",
      {
        assetId: model.id,
        source: "library",
        includeUnlisted: true,
        ...(includeDeleted ? { includeDeleted: true } : {}),
      },
      { signal: ctrl.signal },
    )
      .then((data) => {
        if (ctrl.signal.aborted) return;
        if (
          data.id !== model.id ||
          data.revision !== model.revision ||
          !knownVisibility(data)
        )
          throw new QueueRequestError(
            "Library model has changed. Reload the list.",
            "warning",
            409,
          );
        setDetail(data);
      })
      .catch((error) => {
        if (!ctrl.signal.aborted) {
          const value = toIssue(error);
          if ([401, 403].includes(value.code)) {
            callbacks.current.onDenied?.();
            callbacks.current.close();
          } else setIssue(value);
        }
      });
    return () => ctrl.abort();
  }, [model.id, model.revision, includeUnlisted, includeDeleted]);
  const fetchView = useCallback(
    async (view: PreviewView, signal: AbortSignal) => {
      try {
        return await fetchPreview(
          model.id,
          view,
          undefined,
          signal,
          model.revision,
          includeUnlisted,
          includeDeleted,
        );
      } catch (error) {
        if (
          includeUnlisted &&
          error instanceof QueueRequestError &&
          [401, 403].includes(error.code)
        ) {
          callbacks.current.onDenied?.();
          callbacks.current.close();
        }
        throw error;
      }
    },
    [model.id, model.revision, includeUnlisted, includeDeleted],
  );
  return (
    <Modal
      title={current?.name || model.name}
      close={close}
      className="asset-six-modal"
    >
      <QueueIssue issue={issue} />
      {current ? (
        <BinarySixViews
          name={current.name}
          availableViews={current.availableViews}
          fetchView={fetchView}
          allowOverview={false}
        />
      ) : (
        !issue && <RobotLoading label={t("載入中…")} />
      )}
    </Modal>
  );
}

function StageRobotAdmin({
  onCancel,
  onBusyChange,
  verifyAccess,
}: {
  onCancel: () => void;
  onBusyChange?: (busy: boolean) => void;
  verifyAccess: (signal: AbortSignal) => Promise<boolean>;
}) {
  const [authorization, setAuthorization] = useState<
    "loading" | "granted" | "denied"
  >("loading");
  const [draft, setDraft] = useState<{
    id: string;
    revision: number;
    name: string;
    published: boolean;
  }>();
  const [reviewDraft, setReviewDraft] = useState(false);
  const [issue, setIssue] = useState<QueueRequestError>();
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    onBusyChange?.(busy);
    return () => onBusyChange?.(false);
  }, [busy, onBusyChange]);
  const publishRequest = useRef<AbortController>();
  const publishKey = useRef(randomRequestId());
  const configKeys = useRef(new Map<string, string>());
  useEffect(() => () => publishRequest.current?.abort(), []);
  const adapter = useMemo<LibraryAdminAdapter>(
    () => ({
      opaqueCategoryIds: true,
      assetPurposeSupported: true,
      checkAccess: verifyAccess,
      searchTaxonomy: searchLibraryTaxonomy,
      createTaxonomy: (kind, name, signal) =>
        createLibraryTaxonomy(kind, name, signal, configKeys.current),
      async upload(input, signal) {
        const file = new FormData();
        file.set("requestId", input.requestId);
        file.set("vendorId", input.vendorId);
        file.set("categoryId", input.category);
        if (input.assetType) file.set("assetType", input.assetType);
        file.set("name", input.name);
        if (input.referenceUrl) file.set("referenceUrl", input.referenceUrl);
        file.set("mediaSha256", await sha256(input.file));
        file.set("file", input.file);
        try {
          const { data } = await upload.post<{
            id: string;
            status: string;
            revision: number;
            ready: boolean;
          }>("upload", file, {
            signal,
          });
          if (
            data.ready !== true ||
            typeof data.id !== "string" ||
            !data.id ||
            !validRevision(data.revision) ||
            data.status !== "unlisted"
          ) {
            throw new QueueRequestError(
              "Invalid library upload receipt.",
              "error",
            );
          }
          if (!signal.aborted) {
            setDraft({
              id: data.id,
              revision: data.revision,
              name: input.name,
              published: false,
            });
          }
        } catch (error) {
          if (!signal.aborted) setIssue(toIssue(error));
          throw error;
        }
      },
    }),
    [verifyAccess],
  );
  useEffect(() => {
    let ctrl: AbortController;
    const check = () => {
      ctrl?.abort();
      ctrl = new AbortController();
      const c = ctrl;
      setReviewDraft(false);
      void adapter
        .checkAccess(c.signal)
        .then((allowed) => {
          if (!c.signal.aborted)
            setAuthorization(allowed ? "granted" : "denied");
        })
        .catch((error) => {
          if (!c.signal.aborted) {
            setIssue(toIssue(error));
            setAuthorization("denied");
          }
        });
    };
    check();
    const focused = () => {
      if (document.visibilityState === "visible") check();
    };
    window.addEventListener("focus", focused);
    document.addEventListener("visibilitychange", focused);
    return () => {
      ctrl?.abort();
      window.removeEventListener("focus", focused);
      document.removeEventListener("visibilitychange", focused);
    };
  }, [adapter]);
  async function publish() {
    if (!draft || draft.published || publishRequest.current) return;
    const ctrl = new AbortController();
    publishRequest.current = ctrl;
    setBusy(true);
    setIssue(undefined);
    try {
      if (!(await verifyAccess(ctrl.signal))) {
        if (!ctrl.signal.aborted) setAuthorization("denied");
        return;
      }
      if (ctrl.signal.aborted) return;
      await changeVisibility(
        draft.id,
        draft.revision,
        true,
        publishKey.current,
        ctrl.signal,
      );
      if (!ctrl.signal.aborted) onCancel();
    } catch (error) {
      if (!ctrl.signal.aborted) {
        const value = toIssue(error);
        setIssue(value);
        if ([401, 403].includes(value.code)) setAuthorization("denied");
        else if (value.code === 409) {
          try {
            const actual = await postWorkshop<Model>(
              "asset/detail",
              { assetId: draft.id, source: "library", includeUnlisted: true },
              { signal: ctrl.signal },
            );
            if (
              !ctrl.signal.aborted &&
              actual.id === draft.id &&
              validRevision(actual.revision) &&
              knownVisibility(actual)
            ) {
              if (actual.revision !== draft.revision)
                publishKey.current = randomRequestId();
              setDraft({
                id: actual.id,
                name: actual.name,
                revision: actual.revision,
                published: actual.visible === true,
              });
            }
          } catch (cause) {
            if (!ctrl.signal.aborted) {
              const actual = toIssue(cause);
              setIssue(actual);
              if ([401, 403].includes(actual.code)) setAuthorization("denied");
            }
          }
        }
      }
    } finally {
      if (!ctrl.signal.aborted) {
        publishRequest.current = undefined;
        setBusy(false);
      }
    }
  }
  return (
    <>
      <QueueIssue issue={issue} />
      {authorization !== "granted" ? (
        authorization === "loading" ? (
          <RobotLoading label={t("載入中…")} />
        ) : (
          <p role="alert">{t("操作失敗，請重試。")}</p>
        )
      ) : draft ? (
        <section className="workspace-panel stage-library-draft">
          <h2>{t("已儲存")}</h2>
          <p>
            <span
              className={
                "stage-library-status " +
                (draft.published ? "published" : "unlisted")
              }
            >
              {draft.published
                ? libraryVisibilityMessages[locale][1]
                : robotLibraryStageMessages[locale][0]}
            </span>
          </p>
          <div className="stage-visibility-confirm">
            <button
              type="button"
              disabled={busy}
              onClick={() => setReviewDraft(true)}
            >
              {t("檢視")}
            </button>
            <button type="button" disabled={busy} onClick={onCancel}>
              {t("返回")}
            </button>
            {!draft.published && (
              <button
                type="button"
                disabled={busy}
                className="primary"
                onClick={() => void publish()}
              >
                {robotLibraryStageMessages[locale][1]}
              </button>
            )}
          </div>
          {reviewDraft && (
            <StageRobotPreview
              model={draft}
              includeUnlisted
              close={() => setReviewDraft(false)}
              onDenied={() => setAuthorization("denied")}
            />
          )}
        </section>
      ) : (
        <LibraryAdminUpload
          adapter={adapter}
          onBusyChange={onBusyChange}
          onCancel={onCancel}
          onAccessLost={onCancel}
          onUploaded={() => setIssue(undefined)}
        />
      )}
    </>
  );
}
