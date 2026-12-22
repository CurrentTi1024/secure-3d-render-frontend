import { Modal } from "../../shared/components";
import { BinarySixViews } from "../../shared/BinarySixViews";
import type { OrthoView } from "../../shared/SixViewGallery";
import { binaryStagePreview } from "../../shared/stage-preview";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { robotLibraryStageMessages } from "../../i18n/robot-library-stage";
import { locale, t } from "../../i18n/locale";
import { QueueRequestError, stageHttp } from "../../shared/stage-http";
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
const catalog = stageHttp("robot-library");
const taxonomy = stageHttp("common-config");
const upload = stageHttp("robot-library-admin");
type Facet = { id: string; display_name: string; slug: string };
type Model = {
  id: string;
  model_name: string;
  model_number: string | null;
  format: string;
  reference_url: string | null;
  vendor: Facet;
  category: Facet;
};
type Results = {
  items: Model[];
  next_after: string | null;
  vendors: Facet[];
  categories: Facet[];
};
const makeGroup = (kind: LibraryTaxonomyKind) => "robot_library." + kind;
const option = (item: Facet) => ({ id: item.id, name: item.display_name });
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
  const [pages, setPages] = useState<(string | undefined)[]>([undefined]);
  const [revision, bump] = useState(0);
  const [result, setResult] = useState<{ key: string; value: Results }>();
  const [facets, setFacets] = useState<Results>();
  const [categoryChoices, setCategoryChoices] = useState<Facet[]>([]);
  const [issue, setIssue] = useState<QueueRequestError>();
  const after = pages.at(-1);
  const readKey = JSON.stringify([search, category, vendors, after, revision]);
  const data = result?.key === readKey ? result.value : undefined;
  useEffect(() => {
    if (adminPage) return;
    const signal = new AbortController();
    setIssue(undefined);
    void catalog
      .post<Results>(
        "list",
        {
          query: search,
          category_id: category,
          vendor_ids: vendors,
          after,
          limit: 18,
        },
        { signal: signal.signal },
      )
      .then(({ data }) => {
        if (!signal.signal.aborted) {
          setResult({ key: readKey, value: data });
          setFacets(data);
          // Keep category choices independent of selected vendors so a category
          // switch is always available and can clear incompatible vendors.
          if (!vendors.length) setCategoryChoices(data.categories);
        }
      })
      .catch((error) => {
        if (!signal.signal.aborted) setIssue(toIssue(error));
      });
    return () => signal.abort();
  }, [adminPage, after, category, readKey, search, vendors]);
  return adminPage ? (
    adminUi ? (
      <StageRobotAdmin onCancel={onCancel} />
    ) : (
      <p role="alert">{t("操作失敗，請重試。")}</p>
    )
  ) : (
    <section aria-label="Robot Library">
      <div className="workspace-panel">
        <h2>Robot Library</h2>
        {adminUi && (
          <button type="button" onClick={onAdmin}>
            {t("匯入模型")}
          </button>
        )}
        <form
          onSubmit={(event) => {
            event.preventDefault();
            setSearch(query.trim());
            selectCategory(undefined);
            selectVendors([]);
            setPages([undefined]);
            bump((n) => n + 1);
          }}
        >
          <label>
            {t("搜尋")}{" "}
            <input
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
              label: f.display_name,
            })),
          ]}
          onChange={(id) => {
            selectCategory(id === "all" ? undefined : id);
            selectVendors([]);
            setPages([undefined]);
          }}
        />
        <VendorFilter
          choices={facets?.vendors.map(option) ?? []}
          allChoices={facets?.vendors.map(option) ?? []}
          selected={vendors}
          loading={!data && !issue}
          onChange={(ids) => {
            if (ids.length > 32 || !data) return;
            selectVendors(ids);
            setPages([undefined]);
          }}
        />
        <ManufacturerLineups />
      </div>
      <QueueIssue issue={issue} />
      {!data && !issue && <p role="status">{t("載入中")}</p>}
      {data?.items.length === 0 && <p>{t("暫無已儲存模型")}</p>}
      <ul className="library-result-list">
        {data?.items.map((model) => (
          <li className="workspace-panel" key={model.id}>
            <strong>{model.model_name}</strong>
            <p>
              {model.vendor.display_name} · {model.category.display_name} ·{" "}
              {model.format}
            </p>
            {model.model_number && <p>{model.model_number}</p>}
            <button type="button" onClick={() => selectPreview(model)}>
              {t("檢視")}
            </button>
            <LibraryReference href={model.reference_url ?? undefined} />
          </li>
        ))}
      </ul>
      {pages.length > 1 && (
        <button
          type="button"
          disabled={!data}
          onClick={() => setPages((prev) => prev.slice(0, -1))}
        >
          {t("上一頁")}
        </button>
      )}
      {data?.next_after && (
        <button
          type="button"
          onClick={() => setPages((prev) => [...prev, data.next_after!])}
        >
          {t("下一頁")}
        </button>
      )}
      {preview && (
        <StageRobotPreview
          key={preview.id}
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
    (view: OrthoView, signal: AbortSignal) =>
      fetchPreview(model.id, view, undefined, signal),
    [model.id],
  );
  return (
    <Modal title={model.model_name} close={close} className="asset-six-modal">
      <BinarySixViews
        name={model.model_name}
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
  const [draft, setDraft] = useState<{ id: string; published: boolean }>();
  const [issue, setIssue] = useState<QueueRequestError>();
  const [busy, setBusy] = useState(false);
  const publishRequest = useRef<AbortController>();
  useEffect(() => () => publishRequest.current?.abort(), []);
  const adapter = useMemo<LibraryAdminAdapter>(
    () => ({
      opaqueCategoryIds: true,
      async checkAccess(signal) {
        // Hidden taxonomy access is admin-verified server-side; no privileged headers.
        await taxonomy.post(
          "list",
          { group: "robot_library.vendor", include_hidden: true, limit: 1 },
          { signal },
        );
        return true;
      },
      async searchTaxonomy(kind, query, signal) {
        const { data } = await taxonomy.post<{ items: Facet[] }>(
          "list",
          { group: makeGroup(kind), query, limit: 25 },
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
        const { data } = await taxonomy.post<{ id: string }>(
          "create",
          { group: makeGroup(kind), key, display_name: name },
          { signal },
        );
        return { id: data.id, name };
      },
      async upload(input, signal) {
        const file = new FormData();
        file.set("request_id", input.requestId);
        file.set("vendor_id", input.vendorId);
        file.set("category_id", input.category);
        file.set("model_name", input.name);
        if (input.referenceUrl) file.set("reference_url", input.referenceUrl);
        file.set("model", input.file);
        try {
          const { data } = await upload.post<{
            id: string;
            status: string;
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
            setDraft({ id: data.id, published: data.status === "published" });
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
      await upload.post("publish", { id: draft.id }, { signal: ctrl.signal });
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
        authorization === "loading" && <p role="status">{t("載入中")}</p>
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
