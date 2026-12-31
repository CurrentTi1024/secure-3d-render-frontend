import { searchHint } from "../../i18n/search-hints";
import { randomRequestId } from "../../shared/browser-crypto";
import { useWorkshopMedia } from "../../shared/workshop-media";
import { locale, t } from "../../i18n/locale";
import { LengthUnitSelect } from "./LengthUnitSelect";
import {
  fromMillimetres,
  replaceDimension,
  type LengthUnit,
} from "./length-units";
import { AxisInputs } from "./AxisInputs";
import { JointControl } from "./JointControl";
import { MountPanel } from "./MountPanel";
import {
  mountScene,
  startMount,
  validDraft,
  validPose,
  type MountDraft,
  type Pose,
} from "./mount-model";
import { StudioFrameVisual, type TranslationMode } from "./StudioFrameVisual";
import { canAddSceneInstances } from "../../shared/scene-capacity";
import { sceneCapacityCopy } from "../../i18n/scene-capacity";
import { sceneCatalogScopes, useModelCatalog } from "./useModelCatalog";
import { vendorLabels } from "../catalog/vendor-labels";
import { libraryCategoryLabel } from "../catalog/library-category-labels";
import {
  StudioCatalogPreview,
  type PreviewState,
} from "./StudioCatalogPreview";
import {
  ImportModelDialog,
  type ImportKind,
} from "../catalog/ImportModelDialog";
import {
  modelDisplayName,
  NEW_ASSEMBLY_NAME,
  modelNameSuffix,
  prefixedModelName,
} from "../../shared/model-names";
import { ModelNameField } from "../../shared/ModelNameField";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Modal } from "../../shared/components";
import {
  type Asset,
  type Draft,
  type Part,
  type RequestFn,
} from "../../shared/types";
import {
  assetPath,
  copyInstances,
  mergeSources,
  uniqueInstanceName,
} from "../../shared/workshop-flow";
import { rotatePart, translate, isDrag } from "./handles";
import {
  ArrowLeft,
  Boxes,
  Upload,
  Plus,
  LayoutGrid,
  Images,
  TextCursorInput,
  ListChecks,
  Bot,
  Box,
  Layers3,
  SlidersHorizontal,
  Eye,
  PanelLeft,
  PanelRight,
  Maximize2,
  Undo2,
  Redo2,
  Ruler,
  MousePointer2,
  Move3d,
  RotateCw,
  ChevronLeft,
  ChevronRight,
  Minus,
  Focus,
  Copy,
  Trash2,
} from "lucide-react";

const views: Record<string, string> = {
  iso: t("等角視圖"),
  front: t("正視"),
  back: t("後視"),
  left: t("左視"),
  right: t("右視"),
  top: t("俯視"),
  bottom: t("仰視"),
};
const home = (view = "iso") => ({
  view,
  span: 0,
  center: [0, 0, 0],
  azimuth: 0,
  elevation: 0,
});
type Camera = ReturnType<typeof home>;
type Frame = Camera & {
  selected: string;
  image: string;
  localRight?: number[];
  localUp?: number[];
  right: number[];
  up: number[];
  distance?: number;
  calibrated: boolean;
  layer?: string;
  background?: string;
  frameSeq: number;
  selectedWorldPose?: Pose;
};
export type StudioDestination =
  | "home"
  | "image"
  | "text"
  | "tasks"
  | "library"
  | "single";
const studioNavigation = [
  [["home", t("工作臺"), LayoutGrid]],
  [
    ["image", "Image/Video to CAD", Images],
    ["text", "Text to CAD", TextCursorInput],
  ],
  [["tasks", t("任務中心"), ListChecks]],
  [
    ["library", "Robot Library", Bot],
    ["single", t("我的模型"), Box],
  ],
] as const;
const uid = () => randomRequestId().replaceAll("-", "");
export function Studio({
  draft,
  request,
  close,
  navigate,
  routeGuard,
  onSavedAssembly,
  maxSceneInstances,
}: {
  draft: Draft;
  request: RequestFn;
  close: (saved?: boolean, internalSave?: boolean) => void;
  routeGuard?: (dirty: boolean, busy: boolean) => void;
  onSavedAssembly?: (id: string) => void;
  maxSceneInstances?: number;
  navigate: (destination: StudioDestination) => void;
}) {
  const media = useWorkshopMedia();
  const libraryHeading = useRef<HTMLHeadingElement>(null);
  const [libraryGuide, showLibraryGuide] = useState(false);
  const [libraryFocusRequest, requestLibraryFocus] = useState(0);
  const [hideTree, foldTree] = useState(
      () => window.matchMedia("(max-width: 780px)").matches,
    ),
    [hideProperties, foldProperties] = useState(
      () => window.matchMedia("(max-width: 780px)").matches,
    ),
    [didSave, noteSave] = useState(false);
  const [saveAs, setSaveAs] = useState<"assembly" | "publish">(),
    [saveName, nameAs] = useState("");
  const [instanceName, rename] = useState<string>();
  const single = !!draft.asset && !draft.asset.editable;
  const [draftName, setDraftName] = useState(
    modelDisplayName(draft.asset?.name ?? NEW_ASSEMBLY_NAME),
  );
  const [revision, rev] = useState(draft.revision),
    [id, identify] = useState(draft.asset?.id || "");
  const [sources, register] = useState(draft.sources),
    [nodes, set] = useState(draft.scene.instances);
  const hasRoom = canAddSceneInstances(nodes.length, 1, maxSceneInstances);
  const [past, undo] = useState<Part[][]>([]),
    [future, redo] = useState<Part[][]>([]);
  const [selected, select] = useState(single ? (nodes[0]?.id ?? "") : ""),
    [camera, view] = useState(home());
  const [{ frame, offset, mode }, setDisplay] = useState<{
    frame?: Frame;
    offset: number[];
    mode?: TranslationMode;
  }>({ offset: [0, 0] });
  const translating = useRef<object>();
  const [staged, setStaged] = useState<{
    frame: Frame;
    ready: (ok: boolean) => void;
  }>();
  const decode = useRef<(ok: boolean) => void>();
  function discardStaged() {
    decode.current?.(false);
    decode.current = undefined;
    setStaged(undefined);
  }
  function move(offset: number[], mode?: TranslationMode) {
    setDisplay((current) => ({ ...current, offset, mode }));
  }
  function display(frame?: Frame) {
    translating.current = undefined;
    setStaged(undefined);
    // Promote the already decoded keyed DOM layer and remove the offset atomically.
    setDisplay({ frame, offset: [0, 0] });
  }
  useEffect(
    () => () => {
      decode.current?.(false);
      seq.current += 1;
    },
    [],
  );
  const [detail, show] = useState<PreviewState>(),
    [error, fail] = useState(""),
    [busy, wait] = useState(false),
    [full, expand] = useState(false),
    [preview, setPreview] = useState(false);
  const [opened, toggle] = useState(false),
    [ratio, link] = useState(true),
    [measure, ruler] = useState(false),
    [toolMode, setToolMode] = useState<"select" | "move" | "rotate">("select"),
    [unit, units] = useState<LengthUnit>("mm");
  const formatLength = (valueMm: number) =>
    new Intl.NumberFormat(locale, { maximumFractionDigits: 9 }).format(
      fromMillimetres(valueMm, unit),
    );
  const [points, mark] = useState<number[][]>([]),
    [distance, read] = useState<number>(),
    [measuredCalibrated, setMeasuredCalibrated] = useState<boolean>();
  const measurementEpoch = useRef(0);
  function clearMeasurement() {
    measurementEpoch.current += 1;
    mark([]);
    read(undefined);
    setMeasuredCalibrated(undefined);
  }
  const [saved, remember] = useState(JSON.stringify(nodes)),
    [notice, notify] = useState("");
  const dirty = saved !== JSON.stringify(nodes);
  useLayoutEffect(() => {
    routeGuard?.(dirty, busy);
    return () => routeGuard?.(false, false);
  }, [dirty, busy, routeGuard]);
  const selectedNode = nodes.find((n) => n.id === selected);
  const source = (n: Part) =>
    sources.find((a) => a.id === n.assetId && a.version === n.assetVersion)!;
  const asset = selectedNode && source(selectedNode);
  const dimensions = selectedNode?.dimensionsMm || asset?.dimensions;
  const uniformOnly = asset?.links !== undefined;
  const axesLinked = ratio || uniformOnly;
  const subtree = new Set([selected]);
  if (selected)
    for (let pass = 0; pass < nodes.length; pass++)
      for (const n of nodes)
        if (n.parentId && subtree.has(n.parentId)) subtree.add(n.id);

  const [mount, setMount] = useState<MountDraft>();
  const previewMount = mount?.childId === selected ? mount : undefined;
  useEffect(() => {
    setMount(undefined);
  }, [nodes, selected]);
  const mountTargets =
    single || !selectedNode
      ? []
      : nodes
          .filter((n) => !subtree.has(n.id))
          .flatMap((n) => {
            const model = source(n);
            return model?.links?.length
              ? [
                  {
                    id: n.id,
                    name: modelDisplayName(n.name),
                    locations: model.links,
                    mountPoints: model.mountPoints,
                  },
                ]
              : [];
          });
  const currentMount = selectedNode?.parentId
    ? nodes.find((n) => n.id === selectedNode.parentId)
    : undefined;
  const [importOpen, setImportOpen] = useState(false);

  const detailSeq = useRef(0);
  const previewButton = useRef<HTMLButtonElement>();
  const fitSpan = useRef(0);
  const saveRequest = useRef<{ signature: string; requestId: string }>();
  const pickedFrame = useRef<Frame | null>(null);
  const seq = useRef(0),
    pending = useRef<(() => Promise<void>) | null>(null),
    running = useRef(false);
  const drag = useRef<{
    x: number;
    y: number;
    button: number;
    pointer: number;
    visual?: TranslationMode;
    target: string;
    frameSeq: number;
  } | null>(null);
  const [loading, loadingFrame] = useState(false);

  const {
    query,
    search,
    loadMore,
    catalogGroup,
    setLibraryExpanded,
    setCategoryExpanded,
    setVendorExpanded,
    isVendorExpanded,
    categories,
  } = useModelCatalog(request, id, revision, single);
  function inspectModel(
    item: Pick<Asset, "id" | "name">,
    trigger?: HTMLButtonElement,
  ) {
    showLibraryGuide(false);
    const seq = ++detailSeq.current;
    const state = { id: item.id, name: modelDisplayName(item.name) };
    if (trigger) previewButton.current = trigger;
    if (window.matchMedia("(max-width: 780px)").matches) foldProperties(true);
    show(state);
    void request<Asset>("catalog/" + assetPath(item.id)).then(
      (asset) => {
        if (seq === detailSeq.current)
          show({ ...state, asset, name: modelDisplayName(asset.name) });
      },
      (error) => {
        if (seq === detailSeq.current)
          show({
            ...state,
            error: (error as Error).message || t("操作失敗，請重試。"),
          });
      },
    );
  }
  function catalogRows(scope: Parameters<typeof catalogGroup>[0]) {
    const group = catalogGroup(scope);
    return (
      <>
        {group.items
          .filter((item) => item.id !== id)
          .map((item) => (
            <button
              key={item.id}
              type="button"
              className="studio-catalog-item"
              aria-controls={
                detail?.id === item.id ? "studio-catalog-preview" : undefined
              }
              aria-pressed={detail?.id === item.id}
              onClick={(e) => inspectModel(item, e.currentTarget)}
            >
              {modelDisplayName(item.name)}
            </button>
          ))}
        {group.error ? (
          <p className="studio-catalog-note" role="alert">
            {group.error}
          </p>
        ) : !group.items.length ? (
          <p
            className="studio-catalog-note"
            role={group.page === 0 ? "status" : undefined}
          >
            {group.page === 0
              ? t("正在讀取模型…")
              : query
                ? t("沒有匹配的模型")
                : t("暫無已儲存模型")}
          </p>
        ) : null}
        {!group.requiresNewPreview && (group.hasMore || group.error) && (
          <button
            type="button"
            className="studio-catalog-more"
            disabled={group.loading}
            onClick={() => loadMore(scope)}
          >
            {group.loading
              ? t("正在讀取模型…")
              : group.error
                ? t("重試")
                : t("載入更多")}
          </button>
        )}
      </>
    );
  }
  function closeModelPreview(restoreFocus = false) {
    detailSeq.current += 1;
    show(undefined);
    if (restoreFocus) {
      const origin = previewButton.current;
      if (origin?.isConnected) origin.focus({ preventScroll: true });
    }
    previewButton.current = undefined;
  }
  useEffect(() => {
    function warn(e: BeforeUnloadEvent) {
      if (dirty) {
        e.preventDefault();
        e.returnValue = true;
      }
    }
    function escape(e: KeyboardEvent) {
      if (
        e.key === "Escape" &&
        !saveAs &&
        !importOpen &&
        instanceName === undefined
      ) {
        if (previewMount) setMount(undefined);
        else if (libraryGuide) showLibraryGuide(false);
        else if (detail) closeModelPreview(true);
        else if (preview) setPreview(false);
        else if (full) expand(false);
        else if (!single) select("");
      }
    }
    window.addEventListener("beforeunload", warn);
    window.addEventListener("keydown", escape);
    return () => {
      window.removeEventListener("beforeunload", warn);
      window.removeEventListener("keydown", escape);
    };
  }, [
    dirty,
    detail,
    full,
    preview,
    saveAs,
    instanceName,
    importOpen,
    mount,
    libraryGuide,
  ]);
  function draw(hits: number[][] = []) {
    const frameSeq = ++seq.current;
    const epoch = measurementEpoch.current;
    const transaction = translating.current;
    if (decode.current) discardStaged();
    if (!nodes.length) {
      pending.current = null;
      display(undefined);
      loadingFrame(false);
      return;
    }
    loadingFrame(true);
    pending.current = async () => {
      try {
        const result: Frame = await request<Frame>("drafts/frame", {
          ...(!single && id ? { draftId: id } : {}),
          ...camera,
          selected,
          revision,
          frameSeq,
          points: hits,
          scene: {
            schemaVersion: 1,
            instances: validDraft(previewMount, mountTargets)
              ? mountScene(nodes, previewMount)
              : nodes,
          },
        });
        if (result.frameSeq !== seq.current) return;
        if (!camera.span && result.span > 0) fitSpan.current = result.span;
        if (hits.length === 2) {
          if (epoch !== measurementEpoch.current) return;
          if (
            typeof result.distance !== "number" ||
            !Number.isFinite(result.distance) ||
            result.distance < 0
          ) {
            clearMeasurement();
            return;
          }
          read(result.distance);
          setMeasuredCalibrated(result.calibrated);
        } else {
          if (transaction) {
            const ready = await new Promise<boolean>((resolve) => {
              decode.current = resolve;
              setStaged({ frame: result, ready: resolve });
            });
            if (
              result.frameSeq !== seq.current ||
              transaction !== translating.current
            )
              return;
            decode.current = undefined;
            if (!ready) throw new Error(t("操作失敗，請重試。"));
          }
          display(result);

          if (hits.length === 1 && !single) {
            closeModelPreview();
            if (result.selected !== selected) {
              pickedFrame.current = result;
              select(result.selected);
            }
          }
        }
        fail("");
      } catch (e) {
        if (
          frameSeq !== seq.current ||
          (hits.length === 2 && epoch !== measurementEpoch.current)
        )
          return;
        if (hits.length === 1 && !single) select("");
        fail((e as Error).message);
        if (hits.length === 2) clearMeasurement();
        if (!hits.length) {
          if (translating.current) {
            translating.current = undefined;
            discardStaged();
            move([0, 0]);
          } else if (!previewMount) display(undefined);
        }
      } finally {
        if (frameSeq === seq.current) loadingFrame(false);
      }
    };
    async function drain() {
      if (running.current) return;
      running.current = true;
      try {
        while (pending.current) {
          const next = pending.current;
          pending.current = null;
          await next();
        }
      } finally {
        running.current = false;
      }
    }
    void drain();
  }
  useLayoutEffect(() => {
    if (selected && !selectedNode) {
      select("");
      return;
    }
    clearMeasurement();
    const picked = pickedFrame.current;
    pickedFrame.current = null;
    if (picked && picked === frame && picked.selected === selected) return;
    draw();
  }, [camera, nodes, selected, revision, previewMount]);
  function change(next: Part[], commitMount = false) {
    if (previewMount && !commitMount) return;
    if (
      next.length > nodes.length &&
      !canAddSceneInstances(
        nodes.length,
        next.length - nodes.length,
        maxSceneInstances,
      )
    ) {
      fail(sceneCapacityCopy(maxSceneInstances));
      return;
    }
    for (const n of next) {
      const seen = new Set<string>();
      let cursor: Part | undefined = n;
      while (cursor) {
        if (seen.has(cursor.id)) {
          fail(t("安裝關係不能形成循環"));
          return;
        }
        seen.add(cursor.id);
        const parent: string = cursor.parentId;
        cursor = next.find((p) => p.id === parent);
      }
    }
    // Freeze automatic fit before edits so a single moving part cannot recenter the camera.
    if (frame && !camera.span) {
      view({
        view: frame.view,
        span: frame.span,
        center: frame.center,
        azimuth: frame.azimuth,
        elevation: frame.elevation,
      });
    }
    undo([...past.slice(-29), nodes]);
    redo([]);
    set(next);
    notify("");
  }
  function patch(data: Partial<Part>) {
    change(nodes.map((n) => (n.id === selected ? { ...n, ...data } : n)));
  }
  async function run(action: () => Promise<void>) {
    if (busy) return;
    wait(true);
    fail("");
    try {
      await action();
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  function add(a: Asset) {
    if (previewMount) return;
    run(async () => {
      const other: Draft = await request("drafts/" + assetPath(a.id));
      if (other.revision !== revision)
        throw Error(t("專案版本已變化，請重新開啟"));
      const batch = copyInstances(other.scene.instances, nodes);
      if (!canAddSceneInstances(nodes.length, batch.length, maxSceneInstances))
        throw Error(sceneCapacityCopy(maxSceneInstances));
      register(mergeSources(sources, other.sources));
      change([...nodes, ...batch]);
      select(batch[0].id);
      closeModelPreview();
      view(home());
    });
  }
  function save(kind: "single" | "assembly" | "publish", name?: string) {
    if (previewMount) return;
    if (
      kind !== "single" &&
      (!id || kind === "publish") &&
      name === undefined
    ) {
      setSaveAs(kind);
      nameAs(
        kind === "assembly"
          ? modelNameSuffix(NEW_ASSEMBLY_NAME, "ASSEMBLY-")
          : "",
      );
      return;
    }
    run(async () => {
      const payload = {
        kind,
        id,
        name: name ?? "",
        expectedRevision: revision,
        scene: {
          schemaVersion: 1,
          instances:
            kind === "single"
              ? nodes.map(({ dimensionsMm, ...instance }, index) =>
                  JSON.stringify(dimensionsMm) ===
                    JSON.stringify(
                      draft.scene.instances[index]?.dimensionsMm,
                    ) || dimensionsMm == null
                    ? instance
                    : { ...instance, dimensionsMm },
                )
              : nodes,
        },
      };
      const signature = JSON.stringify(payload);
      if (saveRequest.current?.signature !== signature)
        saveRequest.current = { signature, requestId: uid() };
      const res = await request<{ id: string; revision: number }>(
        "drafts/save",
        { ...payload, requestId: saveRequest.current.requestId },
      );
      saveRequest.current = undefined;
      if (single) {
        close(undefined, true);
        return;
      }
      setSaveAs(undefined);
      if (kind !== "publish") {
        identify(res.id);
        onSavedAssembly?.(res.id);
        if (name) setDraftName(name);
        noteSave(true);
      }
      rev(res.revision);
      remember(JSON.stringify(nodes));
      notify(kind === "publish" ? t("已送出獨立快照") : t("已儲存"));
    });
  }
  function release(e: React.PointerEvent<HTMLDivElement>) {
    const start = drag.current;
    if (!start || !frame || start.pointer !== e.pointerId) return;
    drag.current = null;
    if (start.frameSeq !== frame.frameSeq || start.target !== selected) {
      move([0, 0]);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const dx = e.clientX - start.x,
      dy = e.clientY - start.y;
    const cam = {
      ...home(frame.view),
      span: frame.span,
      center: frame.center,
      azimuth: frame.azimuth,
      elevation: frame.elevation,
    };
    if (!isDrag(dx, dy)) {
      move([0, 0]);
      if (start.button !== 0) return;
      const point = [
        (e.clientX - rect.left) / rect.width,
        (e.clientY - rect.top) / rect.height,
      ];
      if (measure) {
        if (
          point.some(
            (value) => !Number.isFinite(value) || value < 0 || value > 1,
          )
        )
          return;
        if (points.length !== 1) {
          clearMeasurement();
          mark([point]);
        } else {
          const pair = [points[0], point];
          mark(pair);
          draw(pair);
        }
      } else if (!single && !previewMount) draw([point]);
      return;
    }
    const part = !previewMount && !single && !measure && selectedNode;
    const right = (part && frame.localRight) || frame.right;
    const up = (part && frame.localUp) || frame.up;
    if (start.button === 2 || (toolMode === "move" && !measure)) {
      translating.current = {};
      move([dx, dy], start.visual);
      const delta = right.map(
        (x, i) => ((x * dx - up[i] * dy) * frame.span) / rect.height,
      );
      if (part)
        patch({ positionMm: translate(part.positionMm, delta, "move") });
      else view({ ...cam, center: translate(cam.center, delta, "pan") });
    } else {
      move([0, 0]);
      if (part)
        patch({
          rotationDeg: rotatePart(part.rotationDeg, right, up, dx, dy),
        });
      else
        view({
          ...cam,
          view: "orbit",
          azimuth: (cam.azimuth - dx * 0.4) % 360,
          elevation: Math.max(
            -89.99,
            Math.min(89.99, cam.elevation + dy * 0.4),
          ),
        });
    }
  }
  const zoom = useRef<ReturnType<typeof setTimeout> | undefined>(undefined),
    wheel = useRef(0);
  useEffect(() => () => clearTimeout(zoom.current), [frame]);
  function selectTool(tool: "select" | "move" | "rotate" | "measure") {
    clearMeasurement();
    ruler(tool === "measure");
    if (tool !== "measure") setToolMode(tool);
  }
  function resizeCamera(multiplier: number) {
    if (!frame) return;
    view({
      view: frame.view,
      center: frame.center,
      azimuth: frame.azimuth,
      elevation: frame.elevation,
      span: Math.max(0.1, Math.min(1000000, frame.span * multiplier)),
    });
  }
  function undoPose() {
    if (!past.length || busy || previewMount) return;
    redo([nodes, ...future]);
    set(past.at(-1)!);
    undo(past.slice(0, -1));
  }
  function redoPose() {
    if (!future.length || busy || previewMount) return;
    undo([...past, nodes]);
    set(future[0]);
    redo(future.slice(1));
  }
  const handledLibraryFocus = useRef(0);
  useLayoutEffect(() => {
    if (hideTree || preview) {
      showLibraryGuide(false);
      return;
    }
    if (handledLibraryFocus.current === libraryFocusRequest) return;
    const heading = libraryHeading.current;
    if (!heading) return;
    handledLibraryFocus.current = libraryFocusRequest;
    const tree = heading.closest("fieldset");
    const guide = document.getElementById("studio-library-guide");
    if (tree && guide) {
      const pane = tree.getBoundingClientRect();
      const top = heading.getBoundingClientRect().top;
      const bottom = guide.getBoundingClientRect().bottom;
      if (top < pane.top + 8 || bottom > pane.bottom - 8) {
        tree.scrollTop += top - pane.top - 8;
      }
    }
    heading.focus({ preventScroll: true });
  }, [hideTree, preview, libraryFocusRequest]);
  useEffect(() => {
    function shortcuts(e: KeyboardEvent) {
      if (
        e.defaultPrevented ||
        saveAs ||
        importOpen ||
        mount ||
        instanceName !== undefined ||
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      )
        return;
      const key = e.key.toLowerCase();
      if (e.ctrlKey || e.metaKey) {
        if (key === "z" || key === "y") {
          e.preventDefault();
          if (key === "y" || e.shiftKey) redoPose();
          else undoPose();
        }
        return;
      }
      if (key === "v") selectTool("select");
      if (key === "g") selectTool("move");
      if (key === "r") selectTool("rotate");
      if (key === "m") selectTool(measure ? "select" : "measure");
      if (key === "f") view(home());
    }
    window.addEventListener("keydown", shortcuts);
    return () => window.removeEventListener("keydown", shortcuts);
  }, [
    past,
    future,
    nodes,
    busy,
    saveAs,
    instanceName,
    measure,
    importOpen,
    mount,
  ]);
  async function uploadIntoScene(
    file: File,
    modelName: string,
    kind: ImportKind,
  ) {
    if (!hasRoom) throw new Error(sceneCapacityCopy(maxSceneInstances));
    const payload = new FormData();
    payload.set("file", file);
    payload.set("name", modelName);
    payload.set("kind", kind);
    payload.set("revision", String(revision));
    const receipt = await request<{ id: string; revision?: number }>(
      "upload",
      payload,
    );
    if (receipt.revision !== undefined) rev(receipt.revision);
    setImportOpen(false);
    try {
      const imported = await request<Draft>("drafts/" + assetPath(receipt.id));
      const batch = copyInstances(imported.scene.instances, nodes);
      if (
        !batch.length ||
        !canAddSceneInstances(nodes.length, batch.length, maxSceneInstances)
      )
        throw new Error(t("所選模型無法加入當前場景。"));
      rev(imported.revision);
      register(mergeSources(sources, imported.sources));
      change([...nodes, ...batch]);
      select(batch[0].id);
      view(home());
    } catch (e) {
      fail(
        t("模型已匯入我的模型；暫時無法加入到場景：") + (e as Error).message,
      );
    }
  }
  function leave(destination?: StudioDestination) {
    if (busy || (!routeGuard && dirty && !confirm(t("放棄未儲存的修改？"))))
      return;
    if (destination) navigate(destination);
    else close(didSave);
  }
  return (
    <div
      className={
        "studio" +
        (full ? " expanded" : "") +
        (preview || hideTree ? " fold-tree" : "") +
        (preview || hideProperties ? " fold-properties" : "") +
        (detail && !preview && !hideTree ? " has-catalog-preview" : "")
      }
    >
      {!full && (
        <div className="narrow studio-rail">
          <span className="rail-logo">
            <Boxes aria-hidden="true" />
          </span>
          <nav aria-label={t("編輯器主選單")} className="studio-nav">
            {studioNavigation.map((group, index) => (
              <div key={index}>
                {group.map(([route, label, Icon]) => (
                  <button
                    key={route}
                    type="button"
                    aria-label={label}
                    title={label}
                    disabled={busy}
                    onClick={() => leave(route)}
                  >
                    <Icon aria-hidden="true" />
                  </button>
                ))}
              </div>
            ))}
            <div>
              <span
                className="studio-nav-active"
                aria-current="page"
                title={t("3D 編輯器")}
              >
                <Move3d aria-hidden="true" />
                <span className="studio-sr-only">{t("3D 編輯器")}</span>
              </span>
            </div>
          </nav>
          <span className="studio-nav-footer" aria-hidden="true">
            <Boxes />
          </span>
        </div>
      )}
      <div className="tools">
        <button onClick={() => leave()} disabled={busy}>
          <ArrowLeft />
          {t("返回")}
        </button>
        <b>{single ? t("尺寸校正") : t("3D 編輯器")}</b>
        <span className="studio-draft-name">{draftName}</span>
        {(!id || dirty) && (
          <span className="studio-save-state">{t("未儲存")}</span>
        )}
        <button
          className="studio-toolbar-drawer"
          title={t("場景與模型庫")}
          aria-label={t("場景與模型庫")}
          aria-controls="studio-tree"
          aria-expanded={!preview && !hideTree}
          disabled={preview}
          onClick={() => foldTree(!hideTree)}
        >
          <PanelLeft />
        </button>
        <button
          className="studio-toolbar-drawer"
          title={t("屬性")}
          aria-label={t("屬性")}
          aria-controls="studio-properties"
          aria-expanded={!preview && !hideProperties}
          disabled={preview}
          onClick={() => foldProperties(!hideProperties)}
        >
          <PanelRight />
        </button>
        <span className="spacer" />
        <span className="studio-draft-status" role="status">
          {notice || (dirty ? t("有待儲存修改") : t("無待儲存修改"))}
        </span>
        <button
          aria-pressed={preview}
          title={preview ? t("退出預覽") : t("預覽")}
          onClick={() => setPreview(!preview)}
        >
          <Eye />
          {preview ? t("退出預覽") : t("預覽")}
        </button>
        <button
          title={full ? t("退出全屏") : t("全屏")}
          aria-label={full ? t("退出全屏") : t("全屏")}
          aria-pressed={full}
          onClick={() => expand(!full)}
        >
          <Maximize2 />
          {full ? t("退出全屏") : t("全屏")}
        </button>
        {!single && id && (
          <>
            <button
              disabled={busy || dirty || !!previewMount}
              onClick={() => save("publish")}
            >
              {t("送出作品")}
            </button>
          </>
        )}
        <button
          disabled={busy || !!previewMount || !nodes.length || (!dirty && !!id)}
          className="primary"
          onClick={() => save(single ? "single" : "assembly")}
          aria-label={t("儲存")}
        >
          {single ? t("儲存校正結果") : t("儲存組裝")}
        </button>
      </div>
      {importOpen && (
        <ImportModelDialog
          close={() => setImportOpen(false)}
          upload={uploadIntoScene}
          intoScene
        />
      )}
      {saveAs && (
        <Modal
          title={saveAs === "publish" ? t("送出作品") : t("儲存組裝")}
          close={() => setSaveAs(undefined)}
        >
          <form
            className="model-decision"
            onSubmit={(e) => {
              e.preventDefault();
              const finalName =
                saveAs === "assembly"
                  ? prefixedModelName(saveName, "ASSEMBLY-")
                  : modelDisplayName(saveName);
              if (finalName) save(saveAs, finalName);
            }}
          >
            <ModelNameField
              label={saveAs === "publish" ? t("作品名稱") : t("組裝名稱")}
              prefix={saveAs === "assembly" ? "ASSEMBLY-" : undefined}
              required
              value={saveName}
              onChange={nameAs}
            />
            {error && <p role="alert">{error}</p>}
            <footer className="dialog-actions">
              <button type="button" onClick={() => setSaveAs(undefined)}>
                {t("取消")}
              </button>
              <button
                type="submit"
                className="primary"
                disabled={
                  busy ||
                  !(saveAs === "assembly"
                    ? prefixedModelName(saveName, "ASSEMBLY-")
                    : modelDisplayName(saveName))
                }
              >
                {saveAs === "publish" ? t("送出作品") : t("儲存組裝")}
              </button>
            </footer>
          </form>
        </Modal>
      )}
      <fieldset
        disabled={busy}
        className="tree"
        id="studio-tree"
        hidden={preview || hideTree}
        data-library-guiding={libraryGuide || undefined}
        aria-label={t("場景與模型庫")}
      >
        <h3>
          <Layers3 aria-hidden="true" />
          {t("場景物件")}
          <small>{nodes.length}</small>
        </h3>
        {!nodes.length && <p className="studio-scene-empty">{t("場景為空")}</p>}
        {nodes.map((n) => (
          <button
            key={n.id}
            className="studio-scene-item"
            aria-pressed={selected === n.id}
            onClick={() => {
              closeModelPreview();
              select(n.id);
            }}
          >
            {n.parentId ? "↳ " : ""}
            {modelDisplayName(n.name)}
          </button>
        ))}
        {!single && (
          <>
            <div className="studio-library-head">
              <h3
                ref={libraryHeading}
                id="studio-library-heading"
                aria-describedby={
                  libraryGuide ? "studio-library-guide" : undefined
                }
                tabIndex={-1}
              >
                <Boxes aria-hidden="true" />
                {t("模型庫")}
              </h3>
              <button
                type="button"
                onClick={() => {
                  showLibraryGuide(false);
                  setImportOpen(true);
                }}
              >
                <Upload />
                {t("匯入並加入")}
              </button>
            </div>
            {libraryGuide && (
              <ol id="studio-library-guide" className="studio-library-guide">
                <li>{t("選擇模型")}</li>
                <li>{t("預覽")}</li>
                <li>{t("加入組裝")}</li>
              </ol>
            )}
            <input
              aria-label={searchHint("model")}
              placeholder={searchHint("model")}
              title={searchHint("model")}
              value={query}
              onChange={(e) => {
                showLibraryGuide(false);
                search(e.target.value);
              }}
            />

            {sceneCatalogScopes.map(([scope, label]) => {
              const group = catalogGroup(scope);
              return (
                <details
                  key={scope}
                  className="studio-catalog-group"
                  data-scope={scope}
                  open
                >
                  <summary>
                    {t(label)} <small>{group.total}</small>
                  </summary>
                  {catalogRows(scope)}
                </details>
              );
            })}
            <details
              className="studio-catalog-group studio-library-categories"
              data-scope="library"
              open
              onToggle={(event) => {
                if (event.target !== event.currentTarget) return;
                setLibraryExpanded(event.currentTarget.open);
                if (
                  !event.currentTarget.open &&
                  event.currentTarget.contains(previewButton.current ?? null)
                )
                  closeModelPreview();
              }}
            >
              <summary>Robot Library</summary>
              {categories.map(({ id: category, name }) => {
                const group = catalogGroup(category);
                return (
                  <details
                    key={category}
                    className="studio-catalog-group studio-library-category"
                    data-category={category}
                    onToggle={(event) => {
                      if (event.target !== event.currentTarget) return;
                      setCategoryExpanded(category, event.currentTarget.open);
                      if (
                        !event.currentTarget.open &&
                        event.currentTarget.contains(
                          previewButton.current ?? null,
                        )
                      )
                        closeModelPreview();
                    }}
                  >
                    <summary>
                      {libraryCategoryLabel(category, name)}
                      {!!group.page && <small>{group.total}</small>}
                    </summary>
                    {group.vendors?.length
                      ? group.vendors.map(
                          ({ id: vendor, name: vendorName }) => {
                            const vendorGroup = catalogGroup({
                              category,
                              vendor,
                            });
                            return (
                              <details
                                key={vendor}
                                data-vendor={vendor}
                                className="studio-library-vendor"
                                open={isVendorExpanded(category, vendor)}
                                onToggle={(event) => {
                                  if (event.target !== event.currentTarget)
                                    return;
                                  setVendorExpanded(
                                    category,
                                    vendor,
                                    event.currentTarget.open,
                                  );
                                  if (
                                    !event.currentTarget.open &&
                                    event.currentTarget.contains(
                                      previewButton.current ?? null,
                                    )
                                  )
                                    closeModelPreview();
                                }}
                              >
                                <summary>
                                  {vendor === "unclassified"
                                    ? vendorLabels().unclassified
                                    : vendorName}
                                  {!!vendorGroup.page && (
                                    <small>{vendorGroup.total}</small>
                                  )}
                                </summary>
                                {catalogRows({ category, vendor })}
                              </details>
                            );
                          },
                        )
                      : catalogRows(category)}
                  </details>
                );
              })}
            </details>
          </>
        )}
      </fieldset>
      <div className="viewport" data-empty={nodes.length === 0}>
        {error && <p role="alert">{error}</p>}
        <div className="studio-canvas-label">
          {selectedNode
            ? t("已選取 ·") + " " + modelDisplayName(selectedNode.name)
            : t("正在檢視場景")}
        </div>
        {!nodes.length && (
          <div className="studio-empty">
            <strong>{t("加入第一個模型")}</strong>
            <p>{t("從已有模型選擇，或匯入一個新模型。")}</p>
            <button
              onClick={() => {
                setPreview(false);
                foldTree(false);
                showLibraryGuide(true);
                requestLibraryFocus((request) => request + 1);
              }}
              className="primary"
              aria-controls="studio-library-heading"
            >
              {t("選擇模型")}
            </button>
            <button
              onClick={() => {
                setPreview(false);
                foldTree(false);
                showLibraryGuide(false);
                setImportOpen(true);
              }}
            >
              {t("匯入模型")}
            </button>
          </div>
        )}
        {frame && (
          <div
            className="surface"
            data-measuring={measure || undefined}
            aria-busy={loading}
            data-frame={frame.frameSeq}
            onContextMenu={(e) => e.preventDefault()}
            onAuxClick={(e) => e.preventDefault()}
            onPointerDown={(e) => {
              if (
                busy ||
                loading ||
                drag.current ||
                translating.current ||
                ![0, 2].includes(e.button)
              )
                return;
              clearTimeout(zoom.current);
              wheel.current = 0;
              e.preventDefault();
              e.currentTarget.setPointerCapture(e.pointerId);
              const button = e.shiftKey ? 2 : e.button;
              const moving = button === 2 || (toolMode === "move" && !measure);
              drag.current = {
                x: e.clientX,
                y: e.clientY,
                pointer: e.pointerId,
                button,
                visual: moving
                  ? !previewMount &&
                    !single &&
                    !measure &&
                    selected &&
                    frame.selected === selected &&
                    frame.layer &&
                    frame.background
                    ? "object"
                    : "camera"
                  : undefined,
                target: selected,
                frameSeq: frame.frameSeq,
              };
            }}
            onPointerMove={(e) => {
              const d = drag.current;
              if (
                d?.pointer === e.pointerId &&
                d.visual &&
                d.target === selected &&
                d.frameSeq === frame.frameSeq
              )
                move([e.clientX - d.x, e.clientY - d.y], d.visual);
            }}
            onPointerUp={release}
            onPointerCancel={(e) => {
              if (drag.current?.pointer !== e.pointerId) return;
              drag.current = null;
              move([0, 0]);
            }}
            onWheel={(e) => {
              if (loading || drag.current || translating.current) return;
              wheel.current += Math.sign(e.deltaY);
              clearTimeout(zoom.current);
              zoom.current = setTimeout(() => {
                view({
                  view: frame.view,
                  center: frame.center,
                  azimuth: frame.azimuth,
                  elevation: frame.elevation,
                  span: Math.max(
                    0.1,
                    Math.min(
                      1000000,
                      frame.span * Math.pow(1.13, wheel.current),
                    ),
                  ),
                });
                wheel.current = 0;
              }, 150);
            }}
          >
            {[
              ...(staged ? [{ frame: staged.frame, ready: staged.ready }] : []),
              { frame, offset, mode },
            ].map((visual) => (
              <StudioFrameVisual
                key={visual.frame.frameSeq}
                {...visual}
                highlight={
                  !preview && !!selected && visual.frame.selected === selected
                }
              />
            ))}
            {measure && points.length > 0 && (
              <div
                className="studio-measurement-overlay"
                data-testid="measurement-overlay"
                aria-hidden="true"
              >
                {points.length === 2 && (
                  <svg viewBox="0 0 1 1" preserveAspectRatio="none">
                    <line
                      x1={points[0][0]}
                      y1={points[0][1]}
                      x2={points[1][0]}
                      y2={points[1][1]}
                      vectorEffect="non-scaling-stroke"
                    />
                  </svg>
                )}
                {points.map(([x, y], index) => (
                  <i
                    key={index}
                    style={{ left: x * 100 + "%", top: y * 100 + "%" }}
                  />
                ))}
                {distance !== undefined && points.length === 2 && (
                  <span
                    className="studio-measurement-label"
                    data-testid="measurement-distance"
                    data-side={
                      (points[0][1] + points[1][1]) / 2 < 0.08
                        ? "below"
                        : "above"
                    }
                    style={{
                      left: (points[0][0] + points[1][0]) * 50 + "%",
                      top: (points[0][1] + points[1][1]) * 50 + "%",
                    }}
                  >
                    {formatLength(distance)} {unit}
                  </span>
                )}
              </div>
            )}
          </div>
        )}
        {!preview && (
          <div
            className="stage-toolbar"
            role="toolbar"
            aria-label={t("畫布工具")}
          >
            <button
              title={t("選擇 / 環視 (V)")}
              aria-label={t("選擇 / 環視")}
              aria-pressed={!measure && toolMode === "select"}
              onClick={() => selectTool("select")}
            >
              <MousePointer2 />
            </button>
            <button
              title={t("移動 (G)")}
              aria-label={t("移動")}
              aria-pressed={!measure && toolMode === "move"}
              onClick={() => selectTool("move")}
            >
              <Move3d />
            </button>
            <button
              title={t("旋轉 (R)")}
              aria-label={t("旋轉")}
              aria-pressed={!measure && toolMode === "rotate"}
              onClick={() => selectTool("rotate")}
            >
              <RotateCw />
            </button>
            <span className="stage-tool-rule" />
            <button
              title={t("兩點量測 (M)")}
              aria-label={t("量測")}
              aria-pressed={measure}
              onClick={() => selectTool(measure ? "select" : "measure")}
            >
              <Ruler />
            </button>
            <span className="stage-tool-rule" />
            <button
              title={t("復原 (Ctrl+Z)")}
              aria-label={t("復原")}
              disabled={!past.length || busy || !!previewMount}
              onClick={undoPose}
            >
              <Undo2 />
            </button>
            <button
              title={t("重做 (Ctrl+Y)")}
              aria-label={t("重做")}
              disabled={!future.length || busy || !!previewMount}
              onClick={redoPose}
            >
              <Redo2 />
            </button>
          </div>
        )}
        <div className="stage-cube" role="group" aria-label={t("視角立方體")}>
          <button
            title={t("俯視")}
            aria-label={t("立方體 · 俯視")}
            onClick={() => view(home("top"))}
          >
            {t("上")}
          </button>
          <button
            title={t("正視")}
            aria-label={t("立方體 · 正視")}
            onClick={() => view(home("front"))}
          >
            {t("前")}
          </button>
          <button
            title={t("右視")}
            aria-label={t("立方體 · 右視")}
            onClick={() => view(home("right"))}
          >
            {t("右")}
          </button>
        </div>
        {!preview && (
          <>
            <button
              className="stage-fold stage-fold-left"
              aria-label={
                hideTree ? t("展開場景與模型庫") : t("收起場景與模型庫")
              }
              aria-expanded={!hideTree}
              aria-controls="studio-tree"
              onClick={() => foldTree(!hideTree)}
            >
              {hideTree ? <ChevronRight /> : <ChevronLeft />}
            </button>
            <button
              className="stage-fold stage-fold-right"
              aria-label={hideProperties ? t("展開屬性欄") : t("收起屬性欄")}
              aria-expanded={!hideProperties}
              aria-controls="studio-properties"
              onClick={() => foldProperties(!hideProperties)}
            >
              {hideProperties ? <ChevronLeft /> : <ChevronRight />}
            </button>
          </>
        )}
        {measure && (
          <div className="reading">
            <span role="status">
              {distance === undefined
                ? points.length === 2
                  ? t("正在讀取模型…")
                  : points.length
                    ? t("選擇第二點")
                    : t("選擇第一點")
                : formatLength(distance) + " " + unit}
            </span>
            <LengthUnitSelect
              label={t("量測單位")}
              unit={unit}
              change={units}
            />
            {frame &&
              !(measuredCalibrated ?? frame.calibrated) &&
              " " + t("含未校正模型，僅供參考")}
          </div>
        )}
        <div className="views">
          <button
            aria-label={t("視角")}
            aria-expanded={opened}
            onClick={() => toggle(!opened)}
          >
            {views[frame?.view ?? camera.view] ?? t("自由視角")}{" "}
            <ChevronRight aria-hidden="true" />
          </button>
          {opened &&
            Object.entries(views).map(([k, v]) => (
              <button key={k} onClick={() => view(home(k))}>
                {v}
              </button>
            ))}
        </div>
        <div className="stage-zoom" role="group" aria-label={t("畫布縮放")}>
          <button
            title={t("縮小")}
            aria-label={t("縮小")}
            disabled={!frame}
            onClick={() => resizeCamera(1.13)}
          >
            <Minus />
          </button>
          <button
            title={t("還原 100%")}
            aria-label={t("還原 100%")}
            onClick={() => view(home(frame?.view ?? camera.view))}
          >
            {frame && fitSpan.current
              ? Math.round((fitSpan.current / frame.span) * 100)
              : 100}
            %
          </button>
          <button
            title={t("放大")}
            aria-label={t("放大")}
            disabled={!frame}
            onClick={() => resizeCamera(1 / 1.13)}
          >
            <Plus />
          </button>
          <span className="stage-tool-rule" />
          <button
            title={t("適應畫布 (F)")}
            aria-label={t("適應畫布")}
            onClick={() => view(home())}
          >
            <Focus />
          </button>
        </div>

        {detail && !preview && !hideTree && (
          <StudioCatalogPreview
            key={detail.id + ":" + (detail.asset?.version ?? "")}
            state={detail}
            anchor={previewButton.current}
            close={() => closeModelPreview(true)}
            disabled={busy || !hasRoom}
            retry={() => inspectModel(detail)}
            add={add}
          />
        )}
      </div>
      <fieldset
        disabled={busy}
        className="properties"
        id="studio-properties"
        hidden={preview || hideProperties}
        aria-label={t("屬性")}
      >
        <h3 className="studio-properties-title">
          <SlidersHorizontal aria-hidden="true" />
          {t("模型屬性")}
        </h3>
        {selectedNode && asset && dimensions ? (
          <div key={selectedNode.id}>
            <div className="studio-property-identity">
              <img
                draggable={false}
                src={media(
                  "/api/thumb/" + assetPath(asset.id) + "?v=" + asset.version,
                )}
                alt=""
              />
              <div>
                <h3>{modelDisplayName(selectedNode.name)}</h3>
                <small>
                  {single ? t("單體模型") : t("場景物件")} · {asset.version}
                </small>
              </div>
            </div>
            {asset.locked ? (
              <>
                <div className="axis-heading">
                  <h4>{t("尺寸")}</h4>
                  <LengthUnitSelect
                    label={t("尺寸單位")}
                    unit={unit}
                    change={units}
                  />
                </div>
                <p className="axis-locked-size">
                  {t("尺寸鎖定 ·")} {dimensions.map(formatLength).join(" × ")}{" "}
                  {unit}
                </p>
              </>
            ) : (
              <>
                <label>
                  <input
                    type="checkbox"
                    checked={axesLinked}
                    disabled={uniformOnly}
                    onChange={(e) => link(e.target.checked)}
                  />
                  {uniformOnly ? t("等比縮放（保留關節比例）") : t("等比縮放")}
                </label>
                <AxisInputs
                  title={t("尺寸")}
                  control={
                    <LengthUnitSelect
                      label={t("尺寸單位")}
                      unit={unit}
                      change={units}
                    />
                  }
                  precision={10}
                  values={dimensions.map((value) =>
                    fromMillimetres(value, unit),
                  )}
                  change={(next, i) => {
                    const values = replaceDimension(
                      dimensions,
                      i,
                      next[i],
                      unit,
                      axesLinked,
                    );
                    if (
                      values.some(
                        (v) => !Number.isFinite(v) || v < 0.01 || v > 100000,
                      )
                    ) {
                      fail(t("尺寸范圍 0.01 至 100000 mm"));
                      return;
                    }
                    patch({ dimensionsMm: values });
                  }}
                />
              </>
            )}
            {!single && (
              <>
                <AxisInputs
                  title={t("位置 · mm")}
                  disabled={!!previewMount}
                  values={selectedNode.positionMm}
                  change={(positionMm) => patch({ positionMm })}
                />
                <AxisInputs
                  title={t("旋轉 · °")}
                  disabled={!!previewMount}
                  values={selectedNode.rotationDeg}
                  change={(rotationDeg) => patch({ rotationDeg })}
                />

                <MountPanel
                  targets={mountTargets}
                  current={
                    currentMount
                      ? {
                          parentId: currentMount.id,
                          linkId: selectedNode.linkId,
                          name: modelDisplayName(currentMount.name),
                        }
                      : undefined
                  }
                  draft={previewMount}
                  start={() => {
                    if (!frame || loading || error) return;
                    view({
                      view: frame.view,
                      span: frame.span,
                      center: frame.center,
                      azimuth: frame.azimuth,
                      elevation: frame.elevation,
                    });
                    ruler(false);
                    setMount(
                      startMount(
                        selectedNode.id,
                        mountTargets,
                        currentMount
                          ? {
                              childId: selectedNode.id,
                              parentId: currentMount.id,
                              linkId: selectedNode.linkId,
                              positionMm:
                                selectedNode.positionMm as Pose["positionMm"],
                              rotationDeg:
                                selectedNode.rotationDeg as Pose["rotationDeg"],
                            }
                          : undefined,
                      ),
                    );
                  }}
                  update={setMount}
                  cancel={() => setMount(undefined)}
                  confirm={() => {
                    if (
                      !validDraft(previewMount, mountTargets) ||
                      loading ||
                      error ||
                      frame?.frameSeq !== seq.current
                    )
                      return;
                    change(mountScene(nodes, previewMount), true);
                    setMount(undefined);
                  }}
                  detach={() => {
                    if (
                      !previewMount &&
                      !loading &&
                      !error &&
                      frame?.frameSeq === seq.current &&
                      frame.selected === selected &&
                      validPose(frame.selectedWorldPose) &&
                      frame.selectedWorldPose.positionMm.every(
                        (v) => Math.abs(v) <= 100000,
                      )
                    )
                      patch({
                        ...frame.selectedWorldPose,
                        parentId: "",
                        linkId: "",
                      });
                  }}
                  blocked={
                    busy || (!previewMount && (loading || !frame || !!error))
                  }
                  ready={
                    !!previewMount &&
                    !loading &&
                    !error &&
                    !!frame &&
                    frame.frameSeq === seq.current &&
                    frame.selected === selected
                  }
                  loading={loading}
                  failed={!!error}
                  retry={() => draw()}
                  canDetach={
                    !loading &&
                    !error &&
                    !!frame &&
                    frame.frameSeq === seq.current &&
                    frame.selected === selected &&
                    validPose(frame.selectedWorldPose) &&
                    frame.selectedWorldPose.positionMm.every(
                      (v) => Math.abs(v) <= 100000,
                    )
                  }
                  occupied={
                    !!previewMount &&
                    nodes.some(
                      (n) =>
                        n.id !== selected &&
                        n.parentId === previewMount.parentId &&
                        n.linkId === previewMount.linkId,
                    )
                  }
                />
              </>
            )}
            {!!asset.controls?.length && (
              <div className="studio-joints">
                <h4>{t("關節控制")}</h4>
                {asset.controls.map((c) => (
                  <JointControl
                    key={c.name}
                    control={c}
                    value={selectedNode.joints[c.name] ?? c.default}
                    commit={(v) =>
                      patch({ joints: { ...selectedNode.joints, [c.name]: v } })
                    }
                  />
                ))}
              </div>
            )}
            {!single && (
              <>
                <p>
                  <button
                    onClick={() => rename(modelDisplayName(selectedNode.name))}
                  >
                    {t("重命名")}
                  </button>
                  <button
                    disabled={!hasRoom}
                    onClick={() => {
                      const cloned = {
                        ...selectedNode,
                        id: uid(),
                        name: uniqueInstanceName(
                          selectedNode.name,
                          new Set(nodes.map((n) => n.name)),
                        ),
                      };
                      change([...nodes, cloned]);
                      select(cloned.id);
                    }}
                  >
                    <Copy />
                    {t("複製")}
                  </button>
                  <button
                    disabled={nodes.some((n) => n.parentId === selected)}
                    onClick={() => {
                      change(nodes.filter((n) => n.id !== selected));
                      select("");
                    }}
                  >
                    <Trash2 />
                    {t("刪除")}
                  </button>
                </p>
              </>
            )}
          </div>
        ) : (
          <div className="studio-properties-empty">
            <MousePointer2 aria-hidden="true" />
            <strong>{t("選擇場景中的模型")}</strong>
            <p>{t("檢視並調整屬性")}</p>
          </div>
        )}
      </fieldset>
      <div className="studio-statusbar">
        <span>{t("受保護的服務器渲染")}</span>
        <span>
          {t("可見")}
          {nodes.length} / {nodes.length}
          {t("個物件")}
        </span>
        <span>{t("左鍵選擇／旋轉")}</span>
        <span>{t("右鍵／Shift + 左鍵平移")}</span>
        <span>{t("滾輪縮放")}</span>
        <span>{t("Esc 取消選擇")}</span>
      </div>

      {instanceName !== undefined && (
        <Modal title={t("重命名物件")} close={() => rename(undefined)}>
          <form
            className="model-decision"
            onSubmit={(e) => {
              e.preventDefault();
              if (
                instanceName.trim() &&
                !nodes.some(
                  (n) => n.id !== selected && n.name === instanceName.trim(),
                )
              ) {
                patch({ name: instanceName.trim() });
                rename(undefined);
              }
            }}
          >
            <label>
              {t("名稱")}
              <input
                maxLength={64}
                required
                value={instanceName}
                onChange={(e) => rename(e.target.value)}
              />
            </label>
            {nodes.some(
              (n) => n.id !== selected && n.name === instanceName.trim(),
            ) && <p role="alert">{t("已有同名物件。請選擇不同名稱。")}</p>}
            <footer className="dialog-actions">
              <button type="button" onClick={() => rename(undefined)}>
                {t("取消")}
              </button>
              <button type="submit" className="primary">
                {t("儲存名稱")}
              </button>
            </footer>
          </form>
        </Modal>
      )}
    </div>
  );
}
