import { searchHint } from "./i18n/search-hints";
import { RobotLoading } from "./shared/RobotRunner";
import { randomRequestId } from "./shared/browser-crypto";
import { useWorkshopMedia } from "./shared/workshop-media";
import { t } from "./i18n/locale";
import { LocaleSelect } from "./i18n/LocaleSelect";
import {
  WorkspaceRailIdentity,
  CurrentWorkspaceBadge,
} from "./shared/WorkspaceScopeControl";
import type { AccessContext } from "./shared/request";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { useWorkshopCatalog } from "./features/catalog/useWorkshopCatalog";
import { LibraryCategoryFilter } from "./features/catalog/LibraryCategoryFilter";
import { libraryCategoryLabel } from "./features/catalog/library-category-labels";
import {
  libraryFilterCategory,
  type LibraryFilterCategory,
} from "./shared/library-taxonomy";
import {
  LibraryReference,
  LibraryReferenceEditor,
} from "./features/catalog/LibraryReference";
import { VendorFilter } from "./features/catalog/VendorFilter";
import { LibraryAdminUpload } from "./features/catalog/LibraryAdminUpload";
import type { LibraryAdminAdapter } from "./features/catalog/library-admin-contract";
import { libraryAdminLabels } from "./features/catalog/library-admin-labels";
import { useLibraryAdmin } from "./features/catalog/useLibraryAdmin";
import { Modal, Pager, Preview } from "./shared/components";
import { SegmentedControl } from "./shared/SegmentedControl";
import type {
  Asset,
  Task,
  TaskSource,
  Draft,
  RequestFn,
  PageSize,
  Page,
} from "./shared/types";
import {
  Box,
  ChevronRight,
  FolderKanban,
  Boxes,
  Bot,
  House,
  Image,
  ListChecks,
  PanelLeft,
  Plus,
  ScanLine,
  Search,
  Upload,
  Text,
  Trash2,
} from "lucide-react";
import {
  QueueIssue,
  useQueueSummary,
} from "./features/generation/QueuePreview";
import { TaskCenter } from "./features/generation/TaskCenter";
import { TaskPreview } from "./features/generation/TaskPreview";
import {
  ImportModelDialog,
  type ImportKind,
} from "./features/catalog/ImportModelDialog";
import {
  MODEL_FILE_FORMATS,
  modelDisplayName,
  modelNameSuffix,
  prefixedModelName,
} from "./shared/model-names";
import { ModelNameField } from "./shared/ModelNameField";
import { registrationDestination } from "./shared/registration";
import {
  routePath,
  type PageTab,
  type RouteBridge,
} from "./shared/workshop-route";
import { workshopHref } from "./shared/workshop-path";
import { registrationConfirmLabel } from "./features/workbench/registration-copy";
import {
  GeneratePage,
  type GenerateArtwork,
} from "./features/generation/GeneratePage";
import { Studio } from "./features/editor/Studio";
import { sceneInstanceLimit, type EditorLimits } from "./shared/scene-capacity";
import { GenerateWorkshop } from "./features/generation/GenerateWorkshop";
import { sha256, nameSuffix } from "./features/generation/media";
import { isTerminalUploadFailure, postWorkshop } from "./shared/stage-http";
import { Workbench, type ToolIntent } from "./features/workbench/Workbench";
import { assetPath, draftFromModels, uid } from "./shared/workshop-flow";
import "./styles/workshop.css";
import "./styles/registration.css";
import "./styles/workshop-interactions.css";

type Tab = PageTab;
const statuses: Record<string, string> = {
  pending: t("處理中"),
  queued: t("排隊中"),
  running: t("執行中"),
  ready: t("待儲存"),
  saved: t("已儲存"),
  discarded: t("已廢棄"),
  failed: t("失敗"),
};
const groups = [
  [t("工作臺"), [["home", t("工作臺"), House]]],
  [
    t("建立模型"),
    [
      ["image", "Image/Video to CAD", Image],
      ["text", "Text to CAD", Text],
    ],
  ],
  [t("查看進度"), [["tasks", t("任務中心"), ListChecks]]],
  [
    t("尋找模型"),
    [
      ["library", "Robot Library", Bot],
      ["single", t("我的模型"), Boxes],
    ],
  ],
] as const;
function AssetThumb({ asset }: { asset: Asset }) {
  const media = useWorkshopMedia();
  const [unavailable, setUnavailable] = useState(false);
  return unavailable ? (
    <span className="thumb-missing">{t("暫無預覽")}</span>
  ) : (
    <img
      draggable={false}
      loading="lazy"
      alt={asset.name}
      src={media("/api/thumb/" + assetPath(asset.id) + "?v=" + asset.version)}
      onError={() => setUnavailable(true)}
    />
  );
}

export function Workshop({
  request,
  registrationHref,
  libraryAdmin,
  initialTab = "home",
  showSaveOnly = true,
  generationArtwork,
  routing,
  queueStage = false,
  teamId,
  expectedTeamId,
  workspaceAccess,
  onWorkspace,
}: {
  request: RequestFn;
  registrationHref?: string;
  libraryAdmin?: LibraryAdminAdapter;
  initialTab?: "home" | "assembly";
  showSaveOnly?: boolean;
  generationArtwork?: GenerateArtwork;
  routing?: RouteBridge;
  queueStage?: boolean;
  teamId?: string;
  expectedTeamId?: string;
  workspaceAccess?: AccessContext;
  onWorkspace?: (id: string) => void;
}) {
  const route = routing?.current;
  const routeKey = route ? routePath(route) : "";
  const preparedRoute = useRef("");
  const retainedEditor = useRef("");
  const [routeFailure, setRouteFailure] = useState("");
  const [legacyRole, setRole] = useState("");
  const [legacyEditorLimits, setLegacyEditorLimits] = useState<EditorLimits>();
  const maxSceneInstances = sceneInstanceLimit(
    workspaceAccess ? workspaceAccess.editorLimits : legacyEditorLimits,
  );
  const role = workspaceAccess
    ? workspaceAccess.permissions?.canEdit
      ? workspaceAccess.isAdmin
        ? "admin"
        : "member"
      : "judge"
    : legacyRole;
  // Generation/edit authorization and registration authorization are distinct.
  const canSubmitRegistration = queueStage
    ? workspaceAccess?.permissions?.canSubmitRegistration === true
    : role !== "judge";
  const [tab, setTab] = useState<Tab>(
      route?.kind === "page"
        ? route.tab
        : route?.kind === "task"
          ? "tasks"
          : route?.kind === "admin"
            ? "library"
            : initialTab,
    ),
    [page, turn] = useState(1);
  const [pageSize, setPageSize] = useState<PageSize>(9);
  const changePageSize = (next: PageSize) => {
    setPageSize(next);
    turn(1);
  };
  const [query, search] = useState(""),
    [filter, filterBy] = useState("");
  const [taskSource, filterTaskSource] = useState<TaskSource>();
  const [intent, setIntent] = useState<ToolIntent>();
  const [libraryCategory, setLibraryCategory] =
    useState<LibraryFilterCategory>();
  const [vendorIds, setVendorIds] = useState<string[]>([]);
  const [detail, show] = useState<Asset | Task>(),
    [draft, edit] = useState<Draft>();
  const [editorEntry, setEditorEntry] = useState(false);
  const [libraryUpload, setLibraryUpload] = useState<LibraryAdminAdapter>();
  const adminCapability = useLibraryAdmin(
    libraryAdmin,
    (tab === "library" || route?.kind === "admin") && !draft,
  );
  const adminUpload =
    !!adminCapability.authorized &&
    (route
      ? route.kind === "admin"
      : libraryUpload === adminCapability.authorized);
  const adminLabels = libraryAdminLabels();
  const libraryUploadButton = useRef<HTMLButtonElement>(null);
  const libraryHeading = useRef<HTMLHeadingElement>(null);
  function leaveLibraryUpload() {
    if (routing) go("library", undefined, true);
    else setLibraryUpload(undefined);
    requestAnimationFrame(() =>
      (libraryUploadButton.current ?? libraryHeading.current)?.focus(),
    );
  }
  const [importOpen, setImportOpen] = useState(false);
  const [selectedEntry, selectEntry] = useState<Asset>();
  const entryCancel = useRef<HTMLButtonElement>(null);
  const catalogSearch = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!selectedEntry) return;
    const frame = requestAnimationFrame(() => entryCancel.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [selectedEntry]);
  const [deleting, setDeleting] = useState<Asset>(),
    [discarding, setDiscarding] = useState(false);
  const [name, setName] = useState(""),
    [formError, setFormError] = useState("");
  const [error, fail] = useState(""),
    [notice, setNotice] = useState(""),
    [tick, reload] = useState(0);
  const [busy, setBusy] = useState(false);
  const [generationBusy, setGenerationBusy] = useState(false);
  const generationBusyRef = useRef(false);
  const generationGuard = useCallback(
    (value: boolean) => {
      generationBusyRef.current = value;
      setGenerationBusy(value);
      routing?.editorGuard(false, value);
    },
    [routing?.editorGuard],
  );
  const [compact, setCompact] = useState(
    () => window.matchMedia("(max-width: 780px)").matches,
  );
  const deleteRequest = useRef<{ key: string; id: string }>();
  const homeImport = useRef<{ file: File; key: string; id: string }>();
  const running = useRef(false),
    resultName = useRef<HTMLInputElement>(null);
  const taskRequest = useRef<{ key: string; id: string }>();
  const refresh = useCallback(async () => {
    reload((x) => x + 1);
  }, []);
  const resetTab = (next: Tab, use?: ToolIntent) => {
    selectEntry(undefined);
    setLibraryUpload(undefined);
    setEditorEntry(false);
    setImportOpen(false);
    setDeleting(undefined);
    setTab(next);
    if (window.matchMedia("(max-width: 780px)").matches) setCompact(true);
    setIntent(use);
    if (next === "library")
      setLibraryCategory(use === "tool" ? "gripper" : use);
    turn(1);
    search("");
    filterBy("");
    filterTaskSource(undefined);
    show(undefined);
    setDiscarding(false);
    setFormError("");
    fail("");
    setNotice("");
  };
  const go = (next: Tab, use?: ToolIntent, replace = false) => {
    if (generationBusyRef.current) return;
    if (!routing || !draft) {
      resetTab(next, use);
      if (routing)
        preparedRoute.current = routePath({
          kind: "page",
          tab: next,
          intent: use,
        });
    }
    if (routing)
      routing.move({ kind: "page", tab: next, intent: use }, { replace });
  };
  function cancelEntry() {
    if (!selectedEntry) return;
    const trigger = document.getElementById(
      "assembly-pick-" + selectedEntry.id,
    );
    selectEntry(undefined);
    (trigger ?? catalogSearch.current)?.focus();
  }
  function registrationLink(asset: Asset) {
    return registrationDestination(
      registrationHref ??
        document
          .querySelector('meta[name="workshop-registration-url"]')
          ?.getAttribute("content"),
      { id: asset.id, version: asset.version },
      workshopHref("/registration"),
      teamId,
    );
  }
  function revealTask(job: Task) {
    setName(modelNameSuffix(job.name, "SINGLE-"));
    setDiscarding(false);
    setFormError("");
    taskRequest.current = undefined;
    show(job);
  }
  function showResult(job: Task) {
    revealTask(job);
    if (routing) {
      preparedRoute.current = routePath({ kind: "task", id: job.id });
      routing.move({ kind: "task", id: job.id });
    }
  }
  async function run(
    fn: () => Promise<void>,
    report: (message: string) => void = fail,
  ) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    report("");
    try {
      await fn();
    } catch (err) {
      report(err instanceof Error ? err.message : t("操作失敗，請重試。"));
    } finally {
      running.current = false;
      setBusy(false);
    }
  }
  useEffect(() => {
    if (workspaceAccess) return;
    let active = true;
    request<{ role: string; editorLimits?: EditorLimits }>("access")
      .then((data) => {
        if (active) {
          setRole(data.role);
          setLegacyEditorLimits(data.editorLimits);
        }
      })
      .catch((e) => {
        if (active) fail(e.message);
      });
    return () => {
      active = false;
    };
  }, [request, workspaceAccess]);
  const queueSummary = useQueueSummary(
    teamId,
    queueStage && tab === "home",
    0,
    expectedTeamId,
  );
  const {
    assets,
    tasks,
    loading,
    vendors,
    vendorFacets,
    vendorFacetsLoading,
    categories,
  } = useWorkshopCatalog({
    vendorIds,
    role,
    editing: !!draft || adminUpload || route?.kind === "editor",
    skipLegacyQueue: queueStage,
    reviewingTask: !!detail && "status" in detail,
    tab,
    page,
    pageSize,
    query,
    filter,
    taskSource,
    tick,
    request,
    turn,
    fail,
    category: libraryCategory,
  });

  function open(asset?: Asset) {
    if (routing) {
      routing.move(
        asset
          ? {
              kind: "editor",
              mode: asset.editable ? "assembly" : "model",
              id: asset.id,
            }
          : { kind: "editor", mode: "new" },
      );
      return;
    }
    void run(async () => {
      const data = asset
        ? await request<Draft>("drafts/" + assetPath(asset.id))
        : await draftFromModels(request, [], maxSceneInstances);
      edit(data);
    });
  }
  function startAssembly(asset: Asset) {
    if (routing) {
      routing.move({ kind: "editor", mode: "new", id: asset.id });
      return;
    }
    void run(async () => {
      const data = await draftFromModels(request, [asset], maxSceneInstances);
      show(undefined);
      edit(data);
    }, showCatalogError);
  }
  function showCatalogError(message: string) {
    fail(message);
    setFormError(message);
  }
  async function upload(file: File, modelName: string, kind: ImportKind) {
    if (queueStage) {
      // Active API uses a canonical 128-codepoint suffix. The legacy
      // presentation helper truncates to a total of 64 and must not run here.
      const suffix = nameSuffix(modelName);
      const key = JSON.stringify([kind, suffix]);
      if (homeImport.current?.file !== file || homeImport.current.key !== key)
        homeImport.current = { file, key, id: randomRequestId() };
      const data = new FormData();
      data.append("requestId", homeImport.current.id);
      data.append("kind", kind);
      data.append("name", suffix);
      data.append("mediaSha256", await sha256(file));
      data.append("file", file);
      try {
        await postWorkshop("asset/import", data, {
          teamId,
          expectedTeamId,
          timeout: 240000,
        });
      } catch (cause) {
        if (isTerminalUploadFailure(cause)) homeImport.current = undefined;
        throw cause;
      }
      homeImport.current = undefined;
      go(kind);
      await refresh();
      return;
    }
    const sheet = await request<Page<Asset>>("catalog?scope=single");
    const data = new FormData();
    data.set("file", file);
    data.set("name", modelName);
    data.set("kind", kind);
    data.set("revision", String(sheet.revision));
    const receipt = await request<{ id: string }>("upload", data);
    if (!receipt.id) throw new Error(t("上傳響應缺少模型編號。"));
    go(kind);
    await refresh();
    setNotice(
      kind === "single"
        ? t("模型已匯入。可檢視各個視角、校正尺寸或開始組裝。")
        : t("組裝模型已匯入。"),
    );
  }
  function retryJob(j: Task) {
    void run(async () => {
      await request("jobs/" + assetPath(j.id) + "/retry", {});
      await refresh();
      setNotice(t("任務已重新送出。"));
    });
  }
  function decide(j: Task, action: "save" | "discard", calibrate = false) {
    const value = prefixedModelName(name, "SINGLE-");
    if (action === "save" && !value) {
      setFormError(t("請輸入模型名稱。"));
      resultName.current?.focus();
      return;
    }
    void run(
      async () => {
        const payload = {
          action,
          name: action === "save" ? value : "",
          expectedRevision: tasks.revision,
        };
        const key = JSON.stringify(payload);
        if (taskRequest.current?.key !== key)
          taskRequest.current = { key, id: uid() };
        // Keep the key on a transport failure so retry is idempotent. Do not keep the result dialog
        // open once acceptance succeeds, even if the follow-up read encounters an outage.
        const { assetId } = await request<{ assetId?: string }>(
          "jobs/" + assetPath(j.id) + "/decide",
          { ...payload, requestId: taskRequest.current.id },
        );
        show(undefined);
        setDiscarding(false);
        taskRequest.current = undefined;
        await refresh();
        if (action === "discard") {
          if (routing) go("tasks", undefined, true);
          setNotice(t("產生結果已廢棄。"));
          return;
        }
        if (!assetId) {
          go("single");
          setNotice(t("結果已儲存，請在我的模型中檢視。"));
          return;
        }
        if (calibrate) {
          try {
            if (routing)
              routing.move(
                { kind: "editor", mode: "model", id: assetId },
                { replace: true },
              );
            else edit(await request<Draft>("drafts/" + assetPath(assetId)));
          } catch (e) {
            go("single");
            fail(
              t("結果已儲存。暫時無法開啟尺寸校正：") + (e as Error).message,
            );
          }
        } else {
          go("single");
          setNotice(t("結果已儲存到我的模型。"));
          try {
            show(await request<Asset>("catalog/" + assetPath(assetId)));
          } catch {
            /* The catalog can remain usable after acceptance. */
          }
        }
      },
      (message) => {
        setFormError(message);
        if (message) {
          resultName.current?.focus();
          void refresh();
        }
      },
    );
  }
  const closeDetail = () => {
    if (!running.current) {
      if (routing && route?.kind === "task") go("tasks", undefined, true);
      show(undefined);
      setDiscarding(false);
      setFormError("");
    }
  };

  useLayoutEffect(() => {
    if (!route || !role || role === "judge") return;
    const controller = new AbortController();
    const scoped: RequestFn = (path, body) =>
      request(path, body, { signal: controller.signal });
    const prepared = preparedRoute.current === routeKey;
    preparedRoute.current = "";
    setRouteFailure("");
    if (route.kind === "editor") {
      if (retainedEditor.current === routeKey) {
        retainedEditor.current = "";
        return;
      }
      edit(undefined);
      show(undefined);
      const nextDraft =
        route.mode === "new"
          ? draftFromModels(
              scoped,
              route.id ? [{ id: route.id }] : [],
              maxSceneInstances,
            )
          : scoped<Draft>("drafts/" + assetPath(route.id!));
      void nextDraft
        .then((data) => {
          if (controller.signal.aborted) return;
          if (
            route.mode !== "new" &&
            !!data.asset?.editable !== (route.mode === "assembly")
          ) {
            routing?.move(
              {
                kind: "editor",
                mode: data.asset?.editable ? "assembly" : "model",
                id: route.id,
              },
              { replace: true },
            );
            return;
          }
          edit(data);
        })
        .catch((error: Error) => {
          if (!controller.signal.aborted) setRouteFailure(error.message);
        });
    } else {
      edit(undefined);
      if (route.kind === "page" && !prepared) resetTab(route.tab, route.intent);
      if (route.kind === "admin") {
        setTab("library");
        show(undefined);
      }
      if (route.kind === "task" && !prepared) {
        resetTab("tasks");
        void scoped<Task>("jobs/" + assetPath(route.id))
          .then((task) => {
            if (!controller.signal.aborted) revealTask(task);
          })
          .catch((error: Error) => {
            if (!controller.signal.aborted) setRouteFailure(error.message);
          });
      }
    }
    return () => controller.abort();
  }, [routeKey, role, request]);

  if (!role)
    return (
      <p role={error ? "alert" : "status"}>{error || t("正在載入專案…")}</p>
    );
  if (role === "judge")
    return (
      <div className="workshop review">
        <main className="content">
          <h1>{t("已送出作品")}</h1>
          {error && <p role="alert">{error}</p>}
          <div className="cards">
            {!loading &&
              assets.items.map((a) => (
                <button className="card" key={a.id} onClick={() => show(a)}>
                  <AssetThumb key={a.version} asset={a} />
                  {a.name}
                </button>
              ))}
          </div>
          <Pager page={page} turn={turn} total={assets.total} />
          {detail && (
            <Preview key={detail.id} item={detail} close={closeDetail} />
          )}
        </main>
      </div>
    );
  if (
    routing &&
    ((route?.kind === "editor" && !draft) ||
      (route?.kind === "task" &&
        (!detail || !("status" in detail) || detail.id !== route.id)))
  ) {
    return (
      <main className="registration-preview">
        <p role={routeFailure ? "alert" : "status"}>
          {routeFailure || t("正在載入專案…")}
        </p>
        <button
          type="button"
          onClick={() =>
            go(route?.kind === "task" ? "tasks" : "assembly", undefined, true)
          }
        >
          {route?.kind === "task" ? t("返回任務中心") : t("返回組裝模型")}
        </button>
      </main>
    );
  }
  if (route?.kind === "admin" && adminCapability.status === "denied") {
    return (
      <main className="registration-preview">
        <p role="alert">{adminLabels.denied}</p>
        <button type="button" onClick={() => go("library", undefined, true)}>
          Robot Library
        </button>
      </main>
    );
  }
  if (draft)
    return (
      <Studio
        request={request}
        draft={draft}
        maxSceneInstances={maxSceneInstances}
        routeGuard={routing?.editorGuard}
        onSavedAssembly={
          routing
            ? (id) => {
                const target = {
                  kind: "editor",
                  mode: "assembly",
                  id,
                } as const;
                if (routePath(target) === routeKey) return;
                retainedEditor.current = routePath(target);
                routing.move(target, { replace: true, saved: true });
              }
            : undefined
        }
        navigate={(destination) => {
          if (!routing) edit(undefined);
          go(destination);
        }}
        close={(saved, internalSave) => {
          if (!routing) edit(undefined);
          if (routing && internalSave) {
            routing.move(
              { kind: "page", tab: "single" },
              { replace: true, saved: true },
            );
            return;
          }
          go(
            saved || draft.asset?.editable
              ? "assembly"
              : draft.asset
                ? "single"
                : tab,
          );
        }}
      />
    );

  const title = adminUpload
    ? adminLabels.title
    : groups
        .flatMap(
          ([, links]) =>
            links as readonly (readonly [Tab, string, typeof Box])[],
        )
        .find(([id]) => id === tab)?.[1] || t("我的模型");
  const modelSearch = (
    <label className="workspace-search">
      <Search aria-hidden="true" />
      <input
        ref={catalogSearch}
        type="search"
        aria-label={searchHint("model")}
        placeholder={searchHint("model")}
        title={searchHint("model")}
        value={query}
        onChange={(e) => {
          search(e.target.value);
          turn(1);
        }}
      />
    </label>
  );
  return (
    <div className={"workshop" + (compact ? " compact" : "")}>
      <div className="rail">
        <nav id="workshop-nav" className="rail-nav" aria-label={t("主選單")}>
          <div className="rail-brand">
            <div className="rail-wordmark" title="Forma">
              <span className="rail-logo">
                <Boxes aria-hidden="true" />
              </span>
              <strong>Forma</strong>
            </div>
            <button
              title={compact ? t("展開選單") : t("收起選單")}
              aria-label={compact ? t("展開選單") : t("收起選單")}
              aria-expanded={!compact}
              aria-controls="workshop-links"
              onClick={() => setCompact(!compact)}
            >
              <PanelLeft />
            </button>
          </div>
          <div className="rail-links" id="workshop-links">
            {groups.map(([label, links]) => (
              <div
                className="rail-group"
                role="group"
                aria-label={label}
                key={label}
              >
                {label !== t("工作臺") && <small>{label}</small>}
                {links.map(([id, label, Icon]) => {
                  const active = (tab === "assembly" ? "single" : tab) === id;
                  return (
                    <button
                      key={id}
                      title={label}
                      aria-label={label}
                      aria-current={active ? "page" : undefined}
                      className={active ? "active" : ""}
                      onClick={() => go(id)}
                    >
                      <Icon />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>
            ))}
            <div className="rail-group" role="group" aria-label={t("場景組裝")}>
              <small>{t("場景組裝")}</small>
              <button
                title={t("3D 編輯器")}
                aria-label={t("3D 編輯器")}
                disabled={busy}
                onClick={() => setEditorEntry(true)}
              >
                <ScanLine />
                <span>{t("3D 編輯器")}</span>
              </button>
            </div>
          </div>
        </nav>
        <WorkspaceRailIdentity
          context={workspaceAccess}
          onWorkspace={onWorkspace}
          onManagement={
            routing
              ? (section) => routing.move({ kind: "management", section })
              : undefined
          }
          disabled={busy || generationBusy}
        />
      </div>
      <div className="workspace-pane">
        <header className="workspace-crumb">
          <FolderKanban aria-hidden="true" />
          <strong title={t("Robotic Workshop 3D 建模工作站")}>
            {t("Robotic Workshop 3D 建模工作站")}
          </strong>
          <ChevronRight aria-hidden="true" />
          <span>{detail && "status" in detail ? t("產生結果") : title}</span>
          <CurrentWorkspaceBadge context={workspaceAccess} />
          <LocaleSelect blocked={busy || generationBusy} />
        </header>
        <main className="content" aria-busy={(!adminUpload && loading) || busy}>
          {importOpen && (
            <ImportModelDialog
              close={() => setImportOpen(false)}
              upload={upload}
            />
          )}
          {tab === "tasks" && (!detail || !("status" in detail)) && (
            <div className="workshop-page-head">
              <h1>{t("任務中心")}</h1>
              <p>{t("在這裡看進度；看到「待儲存」，就可以開啟核對。")}</p>
            </div>
          )}
          {tab === "library" &&
            (adminUpload && adminCapability.authorized ? (
              <LibraryAdminUpload
                adapter={adminCapability.authorized}
                onCancel={leaveLibraryUpload}
                onAccessLost={() => {
                  adminCapability.revoke();
                  leaveLibraryUpload();
                  fail(adminLabels.denied);
                }}
                onUploaded={() => {
                  leaveLibraryUpload();
                  setNotice(adminLabels.success);
                  void refresh();
                }}
              />
            ) : (
              <div className="workshop-page-head model-page-head">
                <div>
                  <h1 ref={libraryHeading} tabIndex={-1}>
                    Robot Library
                  </h1>
                  <p>
                    {t(
                      "檢視規格，從標準件開始組裝，或在 3D 編輯器中加入到現有場景。",
                    )}
                  </p>
                </div>
                {adminCapability.authorized && (
                  <button
                    ref={libraryUploadButton}
                    type="button"
                    onClick={() => {
                      fail("");
                      setNotice("");
                      if (routing) routing.move({ kind: "admin" });
                      else setLibraryUpload(adminCapability.authorized);
                    }}
                  >
                    <Upload aria-hidden="true" />
                    {adminLabels.title}
                  </button>
                )}
              </div>
            ))}
          {(tab === "single" || tab === "assembly") && (
            <div className="workshop-page-head model-page-head">
              <div>
                <h1>{t("我的模型")}</h1>
                <p>
                  {t("從這裡選一個零件放進場景，或開啟之前儲存的整套組裝。")}
                </p>
              </div>
              {tab === "single" ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setImportOpen(true)}
                >
                  <Upload />
                  {t("匯入模型")}
                </button>
              ) : (
                <button
                  type="button"
                  className="primary"
                  disabled={busy}
                  onClick={() => open()}
                >
                  <Plus />
                  {t("新建組裝")}
                </button>
              )}
            </div>
          )}
          {tab === "assembly" && canSubmitRegistration && selectedEntry && (
            <div
              role="region"
              id="workshop-registration-selection"
              className="entry-selection-bar"
              aria-label={t("前往參賽提交")}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  event.preventDefault();
                  cancelEntry();
                }
              }}
            >
              <div className="entry-selection-info">
                <p>
                  <span>{t("已選取 ·")} </span>
                  <strong>{modelDisplayName(selectedEntry.name)}</strong>
                </p>
                <small id="entry-selection-detail">
                  {t("版本")} {selectedEntry.version}{" "}
                  {t("· 前往報名時會帶入這個版本，不會自動送出。")}
                </small>
              </div>
              <div className="entry-selection-actions">
                <button
                  ref={entryCancel}
                  type="button"
                  aria-describedby="entry-selection-detail"
                  onClick={cancelEntry}
                >
                  {t("取消")}
                </button>
                <a
                  className="assembly-pick"
                  href={registrationLink(selectedEntry)}
                  aria-describedby="entry-selection-detail"
                >
                  {registrationConfirmLabel()}
                </a>
              </div>
            </div>
          )}
          {error && <p role="alert">{error}</p>}
          {notice && (
            <p className="workspace-notice" role="status">
              {notice}
            </p>
          )}
          {tab === "home" && (
            <>
              <Workbench
                registrationHref={registrationHref}
                canSubmitRegistration={canSubmitRegistration}
                teamId={teamId}
                waiting={
                  queueStage
                    ? (queueSummary?.data?.pendingReview ?? 0)
                    : tasks.items.filter((j) => j.status === "ready").length
                }
                busy={busy}
                onImage={() => go("image")}
                onText={(use) => go("text", use)}
                onLibrary={(use) => go("library", use)}
                onImport={() => {
                  if (queueStage && routing)
                    routing.move({
                      kind: "page",
                      tab: "single",
                      importModel: true,
                    });
                  else setImportOpen(true);
                }}
                onAssembly={() => {
                  if (queueStage && routing)
                    routing.move({ kind: "editor", mode: "new" });
                  else setEditorEntry(true);
                }}
                onHistory={() => go("assembly")}
                recent={assets.items.find((asset) => asset.editable)?.name}
                onTasks={() => {
                  go("tasks");
                  filterBy("ready");
                }}
              />
              {queueStage && <QueueIssue issue={queueSummary?.issue} />}
              {assets.demo && (
                <button
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      await request("edit", {
                        action: "demo",
                        revision: assets.revision,
                      });
                      go("single");
                    })
                  }
                >
                  {t("載入本機示範模型")}
                </button>
              )}
            </>
          )}
          {(tab === "image" || tab === "text") &&
            (queueStage ? (
              <GenerateWorkshop
                key={tab + (intent || "") + teamId}
                mode={tab}
                teamId={teamId}
                expectedTeamId={expectedTeamId}
                features={workspaceAccess?.features}
                mediaPolicy={workspaceAccess?.mediaLimits}
                intent={intent}
                onBusy={generationGuard}
                onSubmitted={() => {
                  generationGuard(false);
                  go("tasks");
                  void refresh();
                }}
              />
            ) : (
              <GeneratePage
                key={tab + (intent || "")}
                mode={tab}
                intent={intent}
                request={request}
                artwork={generationArtwork}
                onSubmitted={() => {
                  go("tasks");
                  void refresh();
                }}
              />
            ))}
          {tab === "tasks" && (!detail || !("status" in detail)) && (
            <TaskCenter
              tasks={tasks}
              loading={loading}
              busy={busy}
              filter={filter}
              source={taskSource}
              query={query}
              page={page}
              onFilter={(next) => {
                filterBy(next);
                turn(1);
                fail("");
              }}
              onSource={(next) => {
                filterTaskSource(next);
                turn(1);
                fail("");
              }}
              onQuery={(next) => {
                search(next);
                turn(1);
                fail("");
              }}
              onOpen={showResult}
              onRetry={retryJob}
              onPage={turn}
              pageSize={pageSize}
              onPageSize={changePageSize}
            />
          )}
          {!adminUpload &&
            (["single", "assembly", "library"] as const).some(
              (id) => id === tab,
            ) && (
              <>
                {tab === "library" ? (
                  <div className="library-toolbar">
                    <div className="library-toolbar-primary">
                      <LibraryCategoryFilter
                        value={libraryCategory}
                        categories={categories}
                        onChange={(type) => {
                          if (type === libraryCategory) return;
                          setLibraryCategory(type);
                          setVendorIds([]);
                          turn(1);
                        }}
                      />
                      {modelSearch}
                    </div>
                    <div className="library-toolbar-secondary">
                      <VendorFilter
                        choices={vendorFacets}
                        allChoices={vendors}
                        loading={vendorFacetsLoading}
                        selected={vendorIds}
                        onChange={(ids) => {
                          setVendorIds(ids);
                          turn(1);
                        }}
                      />
                    </div>
                  </div>
                ) : (
                  <div className="line models-controls">
                    <SegmentedControl<"single" | "assembly">
                      label={t("模型類別")}
                      value={tab === "assembly" ? "assembly" : "single"}
                      options={[
                        { value: "single", label: t("單體模型") },
                        { value: "assembly", label: t("組裝模型") },
                      ]}
                      onChange={go}
                    />
                    {modelSearch}
                  </div>
                )}
                {tab === "single" && (
                  <p className="secondary-text">{t(MODEL_FILE_FORMATS)}</p>
                )}
                {loading || vendorFacetsLoading ? (
                  <RobotLoading label={t("正在讀取模型…")} />
                ) : (
                  <>
                    <div
                      className={
                        "cards" + (tab === "library" ? " library-cards" : "")
                      }
                    >
                      {assets.items.map((a) => (
                        <article className="card" key={a.id}>
                          <button
                            className="model-card-media"
                            aria-label={t("預覽") + " " + a.name}
                            onClick={() => {
                              setFormError("");
                              show(a);
                            }}
                          >
                            <AssetThumb key={a.version} asset={a} />
                          </button>
                          <div className="model-card-heading">
                            <h3 title={modelDisplayName(a.name)}>
                              {modelDisplayName(a.name)}
                            </h3>
                            {tab !== "library" && (
                              <button
                                type="button"
                                className="model-delete"
                                title={t("刪除模型")}
                                aria-label={t("刪除") + " " + a.name}
                                onClick={() => {
                                  setFormError("");
                                  setDeleting(a);
                                }}
                              >
                                <Trash2 />
                              </button>
                            )}
                          </div>
                          <small>
                            {tab === "library"
                              ? libraryCategoryLabel(
                                  libraryFilterCategory(a.category),
                                  categories.find(({ id }) => id === a.category)
                                    ?.name,
                                )
                              : a.editable
                                ? t("版本") + " " + a.version
                                : a.dimensions
                                    .map((x) => +x.toFixed(2))
                                    .join(" × ") + " mm"}
                          </small>
                          <div className="card-actions">
                            {tab !== "library" && (a.editable || !a.locked) ? (
                              <button disabled={busy} onClick={() => open(a)}>
                                {a.editable ? t("編輯組裝") : t("尺寸校正")}
                              </button>
                            ) : (
                              <button
                                aria-label={
                                  tab === "library"
                                    ? t("檢視") + " " + a.name + " " + t("規格")
                                    : undefined
                                }
                                onClick={() => {
                                  setFormError("");
                                  show(a);
                                }}
                              >
                                {tab === "library" ? t("檢視") : t("預覽")}
                              </button>
                            )}
                            {tab === "library" && (
                              <LibraryReference href={a.referenceUrl} />
                            )}
                            {tab === "assembly" &&
                              a.editable &&
                              canSubmitRegistration && (
                                <button
                                  type="button"
                                  id={"assembly-pick-" + a.id}
                                  className="assembly-pick"
                                  aria-expanded={selectedEntry?.id === a.id}
                                  aria-controls={
                                    selectedEntry?.id === a.id
                                      ? "workshop-registration-selection"
                                      : undefined
                                  }
                                  onClick={() => selectEntry({ ...a })}
                                >
                                  {t("挑選參賽")}
                                </button>
                              )}
                            {tab === "single" && (
                              <button
                                disabled={busy}
                                onClick={() => startAssembly(a)}
                              >
                                {t("開始組裝")}
                              </button>
                            )}
                          </div>
                        </article>
                      ))}
                    </div>
                    {!assets.total && (
                      <div className="workspace-panel catalog-empty">
                        <strong>
                          {query.trim() || tab === "library"
                            ? t("沒有匹配的模型")
                            : tab === "assembly"
                              ? t("還沒有儲存的組裝")
                              : t("先找一個模型放進場景")}
                        </strong>
                        {tab !== "library" && !query.trim() && (
                          <>
                            <p>
                              {tab === "assembly"
                                ? t(
                                    "在 3D 編輯器安排機臺、機械手臂與末端工具，儲存後會出現在這裡。",
                                  )
                                : t(
                                    "上傳已有檔案，或到機器人庫選一個標準模型。不會下載模型檔案。",
                                  )}
                            </p>
                            <button type="button" onClick={() => go("library")}>
                              {t("檢視標準機械手臂")}
                            </button>
                            <button type="button" onClick={() => go("home")}>
                              {t("返回工作臺")}
                            </button>
                          </>
                        )}
                      </div>
                    )}
                  </>
                )}
                <Pager
                  page={page}
                  total={assets.total}
                  turn={turn}
                  pageSize={pageSize}
                  onPageSize={changePageSize}
                />
              </>
            )}
          {editorEntry && (
            <Modal
              title={t("開啟 3D 編輯器")}
              close={() => setEditorEntry(false)}
            >
              <p>
                {t(
                  "新建空白場景，再從模型庫反覆加入模型；也可到「我的模型」開啟組裝草稿。",
                )}
              </p>
              <div className="dialog-actions">
                <button
                  className="primary"
                  disabled={busy}
                  onClick={() => {
                    setEditorEntry(false);
                    open();
                  }}
                >
                  {t("新建場景")}
                </button>
                <button
                  onClick={() => {
                    setEditorEntry(false);
                    go("assembly");
                  }}
                >
                  {t("檢視組裝草稿")}
                </button>
              </div>
            </Modal>
          )}
          {detail && "status" in detail && (
            <>
              <div className="workshop-page-head model-page-head task-result-heading">
                <div>
                  <h1>{detail.name}</h1>
                  <p>
                    <span title={detail.id}>
                      {t("任務 #")}
                      {detail.id.length > 12
                        ? detail.id.slice(0, 8) + "…"
                        : detail.id}
                    </span>{" "}
                    ／ {detail.kind === "image" ? t("圖片／影片") : t("文字")}
                    {t("產生")}
                  </p>
                </div>
                <button onClick={closeDetail} disabled={busy}>
                  {t("返回任務中心")}
                </button>
              </div>
              {detail.status === "ready" ? (
                <div className="task-result-grid">
                  <TaskPreview key={detail.id} task={detail} />
                  <div className="workspace-panel result-decision">
                    <small className="task-ready-label">{t("待儲存")}</small>
                    <h2>{t("檢查產生結果")}</h2>
                    <p>
                      {t(
                        "核對所有視角。外觀沒問題就儲存；需要設尺寸，可直接儲存並校正。",
                      )}
                    </p>
                    <details className="task-result-details">
                      <summary>{t("任務詳情")}</summary>
                      <dl>
                        <dt>{t("任務編號")}</dt>
                        <dd>{detail.id}</dd>
                        <dt>{t("產生方式")}</dt>
                        <dd>
                          {detail.kind === "image"
                            ? t("圖片／影片產生")
                            : t("文字產生")}
                        </dd>
                        <dt>{t("狀態")}</dt>
                        <dd>{statuses[detail.status] ?? detail.status}</dd>
                      </dl>
                    </details>
                    <ModelNameField
                      fieldClass="result-name"
                      inputRef={resultName}
                      prefix="SINGLE-"
                      value={name}
                      aria-invalid={!!formError}
                      aria-describedby={formError ? "save-error" : undefined}
                      onChange={(next) => {
                        setName(next);
                        setFormError("");
                      }}
                    />
                    {formError && !discarding && (
                      <p className="full-line" role="alert" id="save-error">
                        {formError}
                      </p>
                    )}
                    <div className="dialog-actions">
                      <button
                        className="primary"
                        disabled={busy}
                        onClick={() => decide(detail, "save", true)}
                      >
                        {t("儲存並校正")}
                      </button>
                      {showSaveOnly && (
                        <button
                          disabled={busy}
                          onClick={() => decide(detail, "save")}
                        >
                          {t("僅儲存")}
                        </button>
                      )}
                      <button
                        className="result-discard"
                        disabled={busy}
                        onClick={() => setDiscarding(true)}
                      >
                        <Trash2 />
                        {t("廢棄結果")}
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <section
                  className="workspace-panel result-decision"
                  aria-label={t("任務詳情")}
                >
                  <p role="status">
                    {statuses[detail.status] ?? detail.status}
                  </p>
                  {detail.error && <p>{detail.error}</p>}
                </section>
              )}
            </>
          )}
          {detail &&
            (discarding && "status" in detail && detail.status === "ready" ? (
              <Modal title={t("廢棄產生結果")} close={closeDetail}>
                <p>{t("該結果不會儲存到模型庫。任務紀錄仍可檢視。")}</p>
                {formError && <p role="alert">{formError}</p>}
                <div className="dialog-actions">
                  <button disabled={busy} onClick={() => setDiscarding(false)}>
                    {t("返回預覽")}
                  </button>
                  <button
                    className="danger"
                    disabled={busy}
                    onClick={() => decide(detail, "discard")}
                  >
                    {t("確認廢棄")}
                  </button>
                </div>
              </Modal>
            ) : !("status" in detail) ? (
              <Preview
                key={detail.id + ":" + detail.version}
                item={detail}
                close={closeDetail}
              >
                {formError && <p role="alert">{formError}</p>}
                {tab === "library" && (
                  <>
                    <LibraryReference href={detail.referenceUrl} />
                    {adminCapability.authorized?.setReference && (
                      <LibraryReferenceEditor
                        adapter={adminCapability.authorized}
                        asset={detail}
                        revision={assets.revision}
                        onAccessLost={adminCapability.revoke}
                        onChange={(referenceUrl) => {
                          show({ ...detail, referenceUrl });
                          void refresh();
                        }}
                      />
                    )}
                  </>
                )}
                {tab !== "library" && (detail.editable || !detail.locked) ? (
                  <button disabled={busy} onClick={() => open(detail)}>
                    {detail.editable ? t("編輯組裝") : t("尺寸校正")}
                  </button>
                ) : null}
                {detail.editable &&
                  tab === "assembly" &&
                  canSubmitRegistration && (
                    <button
                      type="button"
                      className="assembly-pick"
                      onClick={() => {
                        closeDetail();
                        selectEntry({ ...detail });
                      }}
                    >
                      {t("挑選參賽")}
                    </button>
                  )}
                {(tab === "library" || !detail.editable) && (
                  <button
                    className="primary"
                    disabled={busy}
                    onClick={() => startAssembly(detail)}
                  >
                    {t("開始組裝")}
                  </button>
                )}
              </Preview>
            ) : null)}
          {deleting && (
            <Modal
              title={t("刪除")}
              close={() => {
                if (!busy) setDeleting(undefined);
              }}
            >
              <p>
                <strong>{deleting.name}</strong>
              </p>
              {formError && <p role="alert">{formError}</p>}
              <div className="dialog-actions">
                <button
                  disabled={busy}
                  onClick={() => {
                    setDeleting(undefined);
                    setFormError("");
                  }}
                >
                  {t("取消")}
                </button>
                <button
                  className="danger"
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      const path =
                        "catalog/" + assetPath(deleting.id) + "/delete";
                      const expectedRevision = assets.revision;
                      const key = JSON.stringify([path, expectedRevision]);
                      if (deleteRequest.current?.key !== key)
                        deleteRequest.current = { key, id: uid() };
                      await request<{ id: string; revision: number }>(path, {
                        expectedRevision,
                        requestId: deleteRequest.current.id,
                      });
                      deleteRequest.current = undefined;
                      setDeleting(undefined);
                      if (selectedEntry?.id === deleting.id)
                        selectEntry(undefined);
                      setNotice(t("模型已刪除。"));
                      await refresh();
                    }, setFormError)
                  }
                >
                  {t("確認刪除")}
                </button>
              </div>
            </Modal>
          )}
        </main>
      </div>
    </div>
  );
}
