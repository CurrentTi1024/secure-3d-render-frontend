import { Search, Upload } from "lucide-react";
import "./stage-catalog.css";
import { ProtectedThumbnail } from "../../shared/ProtectedThumbnail";
import { Modal, Pager } from "../../shared/components";
import { BinarySixViews } from "../../shared/BinarySixViews";
import type { PreviewView } from "../../shared/SixViewGallery";
import { binaryStagePreview } from "../../shared/stage-preview";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { robotLibraryStageMessages } from "../../i18n/robot-library-stage";
import { locale, t } from "../../i18n/locale";
import {
  QueueRequestError,
  postWorkshop,
  stageHttp,
} from "../../shared/stage-http";
import { SegmentedControl } from "../../shared/SegmentedControl";
import { QueueIssue } from "../generation/QueuePreview";
import { LibraryReference, ManufacturerLineups } from "./LibraryReference";
import { VendorFilter } from "./VendorFilter";
import { LibraryAdminUpload } from "./LibraryAdminUpload";
import type {
  LibraryAdminAdapter,
  LibraryTaxonomyKind,
} from "./library-admin-contract";
import "./library-category-filter.css";

const fetchPreview = binaryStagePreview("robot-library");
import type { AssetSummary, AssetList } from "../../shared/request";
import type { PageSize } from "../../shared/types";
import { sha256 } from "../generation/media-v23";
const catalog = stageHttp("robot-library");
const taxonomy = stageHttp("common-config");
const upload = stageHttp("robot-library-admin");
type Facet = { id: string; displayName: string; slug: string };
type Model = AssetSummary;
type Results = AssetList;
const makeGroup = (kind: LibraryTaxonomyKind) => kind;
const option = (item: Facet) => ({ id: item.id, name: item.displayName });
function toIssue(error: unknown) {
  return error instanceof QueueRequestError
    ? error
    : new QueueRequestError("Request failed.", "error");
}
export function StageRobotLibrary({
  adminUi,
  adminPage,
  onAdmin,
  onCancel,
}: {
  adminUi: boolean;
  adminPage: boolean;
  onAdmin: () => void;
  onCancel: () => void;
}) {
  const [preview, selectPreview] = useState<Model>();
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

  const readKey = JSON.stringify([
    search,
    category,
    vendors,
    page,
    pageSize,
    revision,
  ]);
  const data = result?.key === readKey ? result.value : undefined;
  useEffect(() => {
    if (adminPage) return;
    const signal = new AbortController();
    setIssue(undefined);
    void catalog
      .post<Results>(
        "list",
        {
          scope: "library",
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
          setResult({ key: readKey, value: data });
          setFacets(data);
          // Keep category choices independent of selected vendors so a category
          // switch is always available and can clear incompatible vendors.
          if (!vendors.length) setCategoryChoices(data.categories ?? []);
        }
      })
      .catch((error) => {
        if (!signal.signal.aborted) setIssue(toIssue(error));
      });
    return () => signal.abort();
  }, [adminPage, page, pageSize, category, readKey, search, vendors]);
  return adminPage ? (
    adminUi ? (
      <StageRobotAdmin onCancel={onCancel} />
    ) : (
      <p role="alert">{t("操作失敗，請重試。")}</p>
    )
  ) : (
    <section className="stage-catalog" aria-label="Robot Library">
      <div className="workshop-page-head stage-catalog-heading">
        <div>
          <h1>Robot Library</h1>
          <p>
            {t("檢視規格，從標準件開始組裝，或在 3D 編輯器中加入到現有場景。")}
          </p>
        </div>
        {adminUi && (
          <button type="button" className="primary" onClick={onAdmin}>
            <Upload size={16} />
            {t("上傳標準模型")}
          </button>
        )}
      </div>
      <div className="stage-catalog-toolbar stage-library-toolbar">
        <form
          className="stage-catalog-search"
          onSubmit={(event) => {
            event.preventDefault();
            setSearch(query.trim());
            selectCategory(undefined);
            selectVendors([]);
            setPage(1);
            bump((n) => n + 1);
          }}
        >
          <label className="workspace-search">
            <Search aria-hidden="true" />
            <input
              type="search"
              aria-label={t("搜尋模型名稱")}
              placeholder={t("搜尋模型名稱")}
              value={query}
              maxLength={120}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          <button type="submit">{t("搜尋")}</button>
        </form>
        <SegmentedControl
          className="library-category-filter library-filters"
          label={t("標準庫分類")}
          value={category ?? "all"}
          options={[
            { value: "all", label: t("全部") },
            ...categoryChoices.map((f) => ({
              value: f.id,
              label: f.displayName,
            })),
          ]}
          onChange={(id) => {
            selectCategory(id === "all" ? undefined : id);
            selectVendors([]);
            setPage(1);
          }}
        />
      </div>
      <div className="stage-library-vendors">
        <VendorFilter
          choices={facets?.vendorFacets?.map(option) ?? []}
          allChoices={facets?.vendors?.map(option) ?? []}
          selected={vendors}
          loading={!data && !issue}
          onChange={(ids) => {
            if (ids.length > 32 || !data) return;
            selectVendors(ids);
            setPage(1);
          }}
        />
        <ManufacturerLineups />
      </div>
      <QueueIssue issue={issue} />
      {!data && !issue && <p role="status">{t("載入中…")}</p>}
      {data?.items.length === 0 && <p>{t("暫無已儲存模型")}</p>}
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
              />
            </button>
            <strong>{model.name}</strong>
            <p>
              {data?.vendors?.find((v) => v.id === model.vendorId)
                ?.displayName ?? model.vendorId}{" "}
              ·{" "}
              {data?.categories?.find((v) => v.id === model.categoryId)
                ?.displayName ?? model.categoryId}{" "}
              · {model.format}
            </p>

            <div className="stage-card-actions">
              <button type="button" onClick={() => selectPreview(model)}>
                {t("檢視")}
              </button>
              <LibraryReference href={model.referenceUrl ?? undefined} />
            </div>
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
      {preview && (
        <StageRobotPreview
          key={preview.id + ":" + preview.revision}
          model={preview}
          close={() => selectPreview(undefined)}
        />
      )}
    </section>
  );
}
function StageRobotPreview({
  model,
  close,
}: {
  model: Model;
  close: () => void;
}) {
  const fetchView = useCallback(
    (view: PreviewView, signal: AbortSignal) =>
      fetchPreview(model.id, view, undefined, signal, model.revision),
    [model.id, model.revision],
  );
  return (
    <Modal title={model.name} close={close} className="asset-six-modal">
      <BinarySixViews
        name={model.name}
        availableViews={model.availableViews}
        fetchView={fetchView}
        allowOverview={false}
      />
    </Modal>
  );
}

function StageRobotAdmin({ onCancel }: { onCancel: () => void }) {
  const [authorization, setAuthorization] = useState<
    "loading" | "granted" | "denied"
  >("loading");
  const [draft, setDraft] = useState<{
    id: string;
    revision: number;
    published: boolean;
  }>();
  const [issue, setIssue] = useState<QueueRequestError>();
  const [busy, setBusy] = useState(false);
  const publishRequest = useRef<AbortController>();
  const publishKey = useRef(crypto.randomUUID());
  const configKeys = useRef(new Map<string, string>());
  useEffect(() => () => publishRequest.current?.abort(), []);
  const adapter = useMemo<LibraryAdminAdapter>(
    () => ({
      opaqueCategoryIds: true,
      async checkAccess(signal) {
        return (
          (
            await postWorkshop<{ libraryAdmin: boolean }>(
              "access/context",
              {},
              { signal },
            )
          ).libraryAdmin === true
        );
      },
      async searchTaxonomy(kind, query, signal) {
        const { data } = await taxonomy.post<{ items: Facet[] }>(
          "query",
          {
            group: makeGroup(kind),
            keyword: query || undefined,
            page: 1,
            pageSize: 36,
          },
          { signal },
        );
        return data.items.map(option);
      },
      async createTaxonomy(kind, name, signal) {
        const normalized = name
          .normalize("NFKD")
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-|-$/g, "")
          .slice(0, 55)
          .replace(/-$/u, "");
        const key = normalized || "custom-" + crypto.randomUUID();
        const configSignature = JSON.stringify([kind, key, name]);
        let requestId = configKeys.current.get(configSignature);
        if (!requestId) {
          requestId = crypto.randomUUID();
          configKeys.current.set(configSignature, requestId);
        }
        const { data } = await taxonomy.post<{ id: string }>(
          "upsert",
          {
            group: makeGroup(kind),
            key,
            displayName: name,
            value: {},
            requestId,
          },
          { signal },
        );
        return { id: data.id, name };
      },
      async upload(input, signal) {
        const file = new FormData();
        file.set("requestId", input.requestId);
        file.set("vendorId", input.vendorId);
        file.set("categoryId", input.category);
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
          if (data.ready !== true || typeof data.id !== "string" || !data.id) {
            throw new QueueRequestError(
              "Invalid library upload receipt.",
              "error",
            );
          }
          if (!signal.aborted) {
            setDraft({
              id: data.id,
              revision: data.revision,
              published: data.status === "published",
            });
          }
        } catch (error) {
          if (!signal.aborted) setIssue(toIssue(error));
          throw error;
        }
      },
    }),
    [],
  );
  useEffect(() => {
    const ctrl = new AbortController();
    void adapter
      .checkAccess(ctrl.signal)
      .then((allowed) => {
        if (!ctrl.signal.aborted)
          setAuthorization(allowed ? "granted" : "denied");
      })
      .catch((error) => {
        if (!ctrl.signal.aborted) {
          setIssue(toIssue(error));
          setAuthorization("denied");
        }
      });
    return () => ctrl.abort();
  }, [adapter]);
  async function publish() {
    if (!draft || draft.published || publishRequest.current) return;
    const ctrl = new AbortController();
    publishRequest.current = ctrl;
    setBusy(true);
    setIssue(undefined);
    try {
      await upload.post(
        "visibility",
        {
          assetId: draft.id,
          expectedRevision: draft.revision,
          requestId: publishKey.current,
          visible: true,
        },
        { signal: ctrl.signal },
      );
      if (!ctrl.signal.aborted) onCancel();
    } catch (error) {
      if (!ctrl.signal.aborted) setIssue(toIssue(error));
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
        authorization === "loading" && <p role="status">{t("載入中…")}</p>
      ) : draft ? (
        <section className="workspace-panel">
          <h2>{t("已儲存")}</h2>
          {!draft.published && <p>{robotLibraryStageMessages[locale][0]}</p>}
          <button type="button" disabled={busy} onClick={onCancel}>
            {t("返回")}
          </button>
          {!draft.published && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void publish()}
            >
              {robotLibraryStageMessages[locale][1]}
            </button>
          )}
        </section>
      ) : (
        <LibraryAdminUpload
          adapter={adapter}
          onCancel={onCancel}
          onAccessLost={onCancel}
          onUploaded={() => setIssue(undefined)}
        />
      )}
    </>
  );
}
