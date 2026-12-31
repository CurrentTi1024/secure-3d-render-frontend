import { schemaCopy } from "../../i18n/workbench-schema";
import { searchHint } from "../../i18n/search-hints";
import { RobotRunner } from "../../shared/RobotRunner";
import { randomRequestId } from "../../shared/browser-crypto";
import {
  X,
  ArrowLeft,
  PanelLeft,
  PanelRight,
  Ruler,
  MousePointer2,
  Upload,
  Eye,
  Search,
  Boxes,
  Undo2,
  Redo2,
  BoxSelect,
  Move,
  Rotate3D,
  Minus,
  Plus,
  ChevronLeft,
  ChevronRight,
  Layers,
  SlidersHorizontal,
  Pencil,
  Maximize2,
  Compass,
  AlertCircle,
  Minimize2,
} from "lucide-react";
import {
  newSceneHistory,
  sceneHistoryReducer,
  type SceneHistory,
} from "./scene-history";
import { libraryPurpose } from "../../i18n/library-purpose";
import {
  sceneInstanceLimit,
  canAddSceneInstances,
} from "../../shared/scene-capacity";
import { sceneCapacityCopy } from "../../i18n/scene-capacity";
import { LatestFrameQueue } from "./latest-frame-queue";
import {
  containedRasterRect,
  normalizedRasterPoint,
  frameViewport,
  DEFAULT_FRAME_VIEWPORT,
  type FrameViewport,
} from "./frame-geometry";
import { LengthUnitSelect } from "./LengthUnitSelect";
import {
  fromMillimetres,
  replaceDimension,
  type LengthUnit,
} from "./length-units";
import { ModelNameField } from "../../shared/ModelNameField";
import {
  ImportModelDialog,
  type ImportKind,
} from "../catalog/ImportModelDialog";
import {
  workspaceNameFromDisplay,
  workspaceNameProblem,
} from "../../shared/model-names";
import { sha256 } from "../generation/media";
import { isDrag, orbitDrag, rotatePart, translate } from "./handles";
import type { RasterMotion } from "./raster-motion";
import { JointControl } from "./JointControl";
import { AxisInputs } from "./AxisInputs";
import type {
  AssetSummary,
  AssetList,
  AccessContext,
  LibraryAssetType,
} from "../../shared/request";
import { WorkspaceScopeControl } from "../../shared/WorkspaceScopeControl";
import { nameSuffix } from "../generation/media";
import type { Control } from "../../shared/types";
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useReducer,
} from "react";
import { locale, t } from "../../i18n/locale";
import { Modal } from "../../shared/components";
import { SixViewGallery, type OrthoView } from "../../shared/SixViewGallery";
import {
  QueueRequestError,
  isTerminalUploadFailure,
  postWorkshop,
} from "../../shared/stage-http";
import { orthographicViews } from "../../shared/workshop-flow";
import { previewViews, type PreviewView } from "../../shared/preview-views";
import { QueueIssue } from "../generation/QueuePreview";
import { StudioFrameVisual } from "./StudioFrameVisual";
import { StageCatalogPreview } from "./StageCatalogPreview";
import { GuidedButton } from "../../shared/GuidedButton";
import { editorGuidance as guidance } from "../../i18n/editor-guidance";
import { SurfaceCutDialog } from "./SurfaceCutDialog";
import { cutCapability, type CutBounds } from "./surface-cut";
import { MountPanel } from "./MountPanel";
import {
  mountScene,
  startMount,
  validDraft,
  validPose,
  type MountDraft,
  type MountPoint,
  type Pose,
  type MountTarget,
} from "./mount-model";
import "./stage-assembly.css";

type Vec = [number, number, number];
type Point = [number, number];
type Source = {
  assetId: string;
  name: string;
  source: "workspace" | "library";
  revision: number;
  vendor?: string;
  vendorId?: string;
  category?: string;
  categoryId?: string;
  availableViews?: PreviewView[];
  assetType?: LibraryAssetType;
};
type Instance = Pick<Source, "assetId" | "source"> & {
  id: string;
  name?: string;
  positionMm: Vec;
  rotationDeg: Vec;
  scaleXYZ: Vec;
  assetRevision: number;
  dimensionsMm?: Vec;
  pin?: { assemblyId: string; instanceId: string };
  parentId: string | null;
  linkId: string | null;
  joints: Record<string, number>;
};
type Profile = {
  assetId: string;
  source: Source["source"];
  dimensions_mm: Vec;
  revision: number;
  locked: boolean;
  editable: boolean;
  instanceResizeAllowed: boolean;
  kind: AssetSummary["kind"];
  format: string;
  links: string[];
  mountPoints?: MountPoint[];
  controls: Control[];
  jointPreset: Record<string, number>;
};
type Camera = { span: number; center: Vec; azimuth: number; elevation: number };
type Frame = {
  view?: StageView;
  frameSeq: number;
  approximate?: boolean;
  originalTriangles?: number;
  renderedTriangles?: number;
  image?: string;
  layer?: string;
  background?: string;
  distance?: number;
  span?: number;
  center?: Vec;
  azimuth?: number;
  elevation?: number;
  right?: Vec;
  up?: Vec;
  localRight?: Vec;
  localUp?: Vec;
  selected?: string;
  selectedWorldPose?: Pose;
};
type StageView = "iso" | "orbit" | OrthoView;
type Manifest = { schemaVersion: number; instances: Instance[] };
type DisplayFrame = Frame & {
  image: string;
  camera?: Camera;
  manifest: Manifest;
  view: StageView;
  canonicalView: StageView;
  intent: object;
  baseIntent: object;
  viewport: FrameViewport;
};
type PickResult = {
  frameSeq: number;
  hit: null | { instanceId: string; linkId: string | null };
};
function visibleImage(surface: HTMLDivElement) {
  const image = surface.querySelector<HTMLImageElement>(
    '[data-frame-bitmap="composite"]',
  );
  if (!image || !image.naturalWidth || !image.naturalHeight) return;
  return containedRasterRect(
    image.getBoundingClientRect(),
    image.naturalWidth,
    image.naturalHeight,
  );
}
function imagePoint(
  surface: HTMLDivElement,
  x: number,
  y: number,
): Point | undefined {
  const rect = visibleImage(surface);
  if (!rect) return;
  return normalizedRasterPoint(rect, x, y);
}
function unitAxis(value: unknown): value is Vec {
  return (
    Array.isArray(value) &&
    value.length === 3 &&
    value.every((n) => typeof n === "number" && Number.isFinite(n)) &&
    Math.abs(Math.hypot(...value) - 1) < 0.01
  );
}
function dragBasis(frame: DisplayFrame, row?: Instance) {
  const right = row?.parentId ? frame.localRight : frame.right;
  const up = row?.parentId ? frame.localUp : frame.up;
  if (
    !right ||
    !up ||
    Math.abs(right.reduce((total, n, i) => total + n * up[i], 0)) > 0.01
  )
    return;
  return { right, up };
}
type Drag = {
  pointerId: number;
  point: Point;
  target: string;
  frameSeq: number;
  height: number;
  mode: "move" | "rotate";
  kind: "camera" | "object";
};

type VisualMotionState = {
  frameSeq: number;
  target: string;
  motion: RasterMotion;
  expected?: { rows: string; camera: Camera; view: StageView };
};

const zero: Vec = [0, 0, 0];
const unit: Vec = [1, 1, 1];
const png = (data: string) => "data:image/png;base64," + data;
const issueFor = (error: unknown) =>
  error instanceof QueueRequestError
    ? error
    : new QueueRequestError("Request failed.", "error");
const validImage = (value: unknown): value is string =>
  typeof value === "string" &&
  value.startsWith("iVBORw0KGgo") &&
  value.length <= 16 * 1024 * 1024;
function cameraReceipt(frame: Frame): Camera | undefined {
  const { span, center, azimuth, elevation } = frame;
  if (
    typeof span !== "number" ||
    !Number.isFinite(span) ||
    span < 0.01 ||
    span > 10_000_000 ||
    !Array.isArray(center) ||
    center.length !== 3 ||
    !center.every(
      (value) =>
        typeof value === "number" &&
        Number.isFinite(value) &&
        Math.abs(value) <= 10_000_000,
    ) ||
    typeof azimuth !== "number" ||
    !Number.isFinite(azimuth) ||
    Math.abs(azimuth) > 360 ||
    typeof elevation !== "number" ||
    !Number.isFinite(elevation) ||
    Math.abs(elevation) > 89.99
  )
    return;
  return {
    span,
    center,
    azimuth,
    elevation,
  };
}
export function StageAssemblyEditor({
  back,
  onSaved,
  teamId,
  expectedTeamId,
  workspaceContext,
  assetId,
  mode = "new",
  surfaceCutEnabled = false,
  onOpenModel,
  onStartAssembly,
  onGuard,
}: {
  back: () => void;
  onSaved: () => void;
  teamId?: string;
  expectedTeamId?: string;
  workspaceContext?: AccessContext;
  assetId?: string;
  mode?: "new" | "model" | "assembly";
  surfaceCutEnabled?: boolean;
  onOpenModel?: (id: string) => void;
  onStartAssembly?: (id: string) => void;
  onGuard?: (dirty: boolean, busy: boolean) => void;
}) {
  const [opened, setOpened] = useState<AssetSummary>();
  const [opening, setOpening] = useState(Boolean(assetId));
  const [initialSignature, setInitialSignature] = useState("");
  const [initialName, setInitialName] = useState("");
  const [sources, setSources] = useState<Source[]>([]);
  const [sourcePreview, setSourcePreview] = useState<Source>();
  const sourceAnchor = useRef<HTMLButtonElement>();
  const [leftCollapsed, setLeftCollapsed] = useState(false);
  const [rightCollapsed, setRightCollapsed] = useState(false);
  const [sourceSearch, setSourceSearch] = useState("");
  const [libraryQuery, setLibraryQuery] = useState("");
  const [libraryLoading, setLibraryLoading] = useState(true);
  const libraryQueryGeneration = useRef(0);
  const [fullscreen, setFullscreen] = useState(false);
  const nameInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const sync = () =>
      setFullscreen(
        document.fullscreenElement?.classList.contains("workshop-editor") ??
          false,
      );
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);
  const [dimensionUnit, setDimensionUnit] = useState<LengthUnit>("mm");
  const [uniform, setUniform] = useState(true);
  const [importOpen, setImportOpen] = useState(false);
  const importAttempt = useRef<{ file: File; signature: string; id: string }>();
  const importRequest = useRef<AbortController>();
  const [sourcePages, setSourcePages] = useState({
    single: 1,
    assembly: 1,
    library: 1,
    fab: 1,
  });
  const [sourceMore, setSourceMore] = useState({
    single: true,
    assembly: true,
    library: true,
    fab: false,
  });
  const moreRequest = useRef<AbortController>();
  const [loadingMore, setLoadingMore] = useState(false);
  type Scope = "single" | "assembly" | "library" | "fab";
  function libraryScope(scope: Scope) {
    return scope === "library" || scope === "fab";
  }
  function sourceFilter(scope: Scope, page: number, keyword = libraryQuery) {
    return {
      scope: scope === "fab" ? "library" : scope,
      page,
      pageSize: 9,
      ...(scope === "fab" ? { assetType: "fab_static" } : {}),
      ...(libraryScope(scope) && keyword ? { keyword } : {}),
    };
  }
  function sourceRows(data: AssetList, scope: Scope): Source[] {
    return data.items
      .filter(
        (item) =>
          !item.isDeleted &&
          (!libraryScope(scope) ||
            (item.assetType ?? "robot") ===
              (scope === "fab" ? "fab_static" : "robot")),
      )
      .map((item) => ({
        assetId: item.id,
        name: item.name,
        revision: item.revision,
        availableViews: item.availableViews,
        vendor: data.vendors?.find((v) => v.id === item.vendorId)?.displayName,
        vendorId: item.vendorId,
        category: data.categories?.find((v) => v.id === item.categoryId)
          ?.displayName,
        categoryId: item.categoryId,
        assetType: libraryScope(scope)
          ? (item.assetType ?? "robot")
          : undefined,
        source: libraryScope(scope) ? "library" : "workspace",
      }));
  }
  async function loadMore(scope: Scope) {
    if (moreRequest.current) return;
    const c = new AbortController();
    moreRequest.current = c;
    setLoadingMore(true);
    try {
      const next = sourcePages[scope] + 1;
      const data = await postWorkshop<AssetList>(
        "asset/list",
        sourceFilter(scope, next),
        { teamId, expectedTeamId, signal: c.signal },
      );
      if (c.signal.aborted) return;
      setSourcePages((prev) => ({ ...prev, [scope]: next }));
      setSourceMore((prev) => ({ ...prev, [scope]: next * 9 < data.total }));
      setSources((prev) =>
        Array.from(
          new Map(
            [...prev, ...sourceRows(data, scope)].map((item) => [
              item.source + item.assetId,
              item,
            ]),
          ).values(),
        ),
      );
    } catch (error) {
      if (!c.signal.aborted) setSourceIssue(issueFor(error));
    } finally {
      if (moreRequest.current === c) {
        moreRequest.current = undefined;
        if (!c.signal.aborted) setLoadingMore(false);
      }
    }
  }
  const [profiles, setProfiles] = useState<Record<string, Profile>>({});
  const [mount, setMount] = useState("");
  const [mountDraft, setMountDraft] = useState<MountDraft>();
  const [adding, setAdding] = useState(false);
  const addRequest = useRef<AbortController>();
  const [history, dispatchHistory] = useReducer(
    sceneHistoryReducer<Instance>,
    newSceneHistory<Instance>(),
  );
  const rows = history.present;
  const maxSceneInstances = sceneInstanceLimit(workspaceContext?.editorLimits);
  const currentSceneLimit = useRef(maxSceneInstances);
  useLayoutEffect(() => {
    currentSceneLimit.current = maxSceneInstances;
  }, [maxSceneInstances]);
  const capacityUnavailable = maxSceneInstances === undefined;
  const hasRoom = canAddSceneInstances(rows.length, 1, maxSceneInstances);
  const pendingAddition = useRef<{
    history: SceneHistory<Instance>;
    selected: string;
    mount: string;
  }>();
  const [additionIssue, setAdditionIssue] = useState(false);
  const fieldGesture = useRef<string>();
  function setRows(
    update: (current: Instance[]) => Instance[],
    group?: string,
  ) {
    if (!pendingAddition.current && !adding && !mountDraft)
      dispatchHistory({ type: "edit", update, group });
  }
  const [selected, select] = useState("");
  const previewDraft =
    mountDraft?.childId === selected ? mountDraft : undefined;
  useEffect(() => {
    setMountDraft(undefined);
  }, [selected, rows]);
  useEffect(() => {
    if (!previewDraft) return;
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setMountDraft(undefined);
      }
    };
    window.addEventListener("keydown", escape, true);
    return () => window.removeEventListener("keydown", escape, true);
  }, [previewDraft]);
  const sceneList = useRef<HTMLUListElement>(null);
  useLayoutEffect(() => {
    const list = sceneList.current,
      selection = list?.querySelector('[aria-pressed="true"]');
    if (!list || !selection) return;
    const viewport = list.getBoundingClientRect(),
      target = selection.getBoundingClientRect();
    if (target.top < viewport.top) list.scrollTop += target.top - viewport.top;
    else if (target.bottom > viewport.bottom)
      list.scrollTop += target.bottom - viewport.bottom;
  }, [selected, rows]);
  const [view, setView] = useState<"iso" | OrthoView>("iso");
  const [viewPickerOpen, setViewPickerOpen] = useState(false);
  const [camera, setCamera] = useState<Camera>();
  const canvas = useRef<HTMLDivElement>(null);
  const [viewport, setViewport] = useState<FrameViewport>();
  const pickRequest = useRef<AbortController>();
  const pointerStart = useRef<Point>();
  const drag = useRef<Drag>();
  // Screen-space only: transient Canvas2D feedback is never model geometry.
  // Keep it until the corresponding decoded authoritative raster is ready.
  const [visualMove, setVisualMove] = useState<VisualMotionState>();
  const visualRaf = useRef<number>();
  const queuedVisual = useRef<VisualMotionState>();
  function cancelVisualRaf() {
    if (visualRaf.current !== undefined)
      cancelAnimationFrame(visualRaf.current);
    visualRaf.current = undefined;
    queuedVisual.current = undefined;
  }
  function scheduleVisualMove(value: VisualMotionState | undefined) {
    queuedVisual.current = value;
    if (visualRaf.current !== undefined) return;
    visualRaf.current = requestAnimationFrame(() => {
      visualRaf.current = undefined;
      const next = queuedVisual.current;
      queuedVisual.current = undefined;
      setVisualMove(next);
    });
  }
  const cancelClick = useRef(false);
  const [points, setPoints] = useState<Point[]>([]);
  const [measure, setMeasure] = useState(false);
  const [pointerTool, setPointerTool] = useState<"select" | "move" | "rotate">(
    "select",
  );
  const anchor = useRef<DisplayFrame>();
  const [exactIntent, setExactIntent] = useState<DisplayFrame>();
  const [retryGeneration, setRetryGeneration] = useState(0);
  const [overlayRect, setOverlayRect] = useState<{
    left: number;
    top: number;
    width: number;
    height: number;
  }>();
  const [precisionNotice, setPrecisionNotice] = useState(false);
  const [distance, setDistance] = useState<number>();
  const [current, display] = useState<DisplayFrame>();
  const [staged, setStaged] = useState<{
    frame: DisplayFrame;
    ready: (ok: boolean) => void;
  }>();
  const [name, setName] = useState("");
  const [nameIssue, setNameIssue] = useState("");
  const [pictures, setPictures] = useState<Record<PreviewView, string>>();
  const [picturesApproximate, setPicturesApproximate] = useState(false);
  const pictureSnapshot = useRef<{
    manifest: Manifest;
    cameras: Record<PreviewView, Camera>;
  }>();
  const [issue, setIssue] = useState<QueueRequestError>();
  const [latestAudit, setLatestAudit] = useState<AssetSummary>();
  const [saveBusy, setSaveBusy] = useState(false);
  const [sourceIssue, setSourceIssue] = useState<QueueRequestError>();
  const [waiting, setWaiting] = useState(false);
  const [activeCommand, setActiveCommand] = useState<"preview" | "save">();
  const saving = activeCommand !== undefined;
  useEffect(() => {
    if (!saving && nameIssue) nameInput.current?.focus();
  }, [saving, nameIssue]);
  const [cutOpen, setCutOpen] = useState(false);
  const [cutBusy, setCutBusy] = useState(false);
  const [cutGate, setCutGate] = useState<{
    key: string;
    bounds?: CutBounds;
    reason?: string;
    retryable?: boolean;
  }>();
  const action = useRef<AbortController>();
  const sequence = useRef(0);
  const frameQueue = useRef(new LatestFrameQueue());
  const attempt = useRef<{ id: string; signature: string }>();
  const manifest = useMemo<Manifest>(
    () => ({
      schemaVersion: 1,
      instances:
        previewDraft?.linkId && previewDraft.parentId
          ? mountScene(rows, previewDraft)
          : rows,
    }),
    [rows, previewDraft],
  );
  const actionIntent = useMemo(
    () => ({ manifest, opened, teamId }),
    [manifest, opened, teamId],
  );
  const activeActionIntent = useRef(actionIntent);
  useLayoutEffect(() => {
    activeActionIntent.current = actionIntent;
  }, [actionIntent]);
  const baseIntent = useMemo(
    () => ({ manifest, selected, view, camera, opened, teamId, viewport }),
    [manifest, selected, view, camera, opened, teamId, viewport],
  );
  const exact =
    exactIntent?.manifest === manifest &&
    exactIntent.view === view &&
    exactIntent.selected === selected &&
    exactIntent.baseIntent === baseIntent
      ? exactIntent
      : undefined;
  const intent = useMemo(
    () => ({ baseIntent, exact, retryGeneration }),
    [baseIntent, exact, retryGeneration],
  );
  const previewMotion =
    visualMove &&
    current?.frameSeq === visualMove.frameSeq &&
    selected === visualMove.target &&
    current.viewport === viewport &&
    (visualMove.expected
      ? JSON.stringify(rows) === visualMove.expected.rows &&
        camera === visualMove.expected.camera &&
        view === visualMove.expected.view
      : current.baseIntent === baseIntent && current.view === view)
      ? visualMove.motion
      : undefined;
  const latest = useRef(intent);
  const shown = useRef<DisplayFrame>();
  const mounted = useRef(true);
  useLayoutEffect(() => {
    latest.current = intent;
    setWaiting(Boolean(rows.length));
    pickRequest.current?.abort();
    anchor.current = undefined;
    setPoints([]);
    setDistance(undefined);
    setPrecisionNotice(false);
  }, [intent]);
  useLayoutEffect(() => {
    shown.current = current;
  }, [current]);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      cancelVisualRaf();
      shown.current = undefined;
      pickRequest.current?.abort();
      frameQueue.current.dispose();
    };
  }, []);
  useLayoutEffect(() => {
    const surface = canvas.current;
    if (!surface) return;
    const update = () => {
      const size = frameViewport(surface.clientWidth, surface.clientHeight);
      setViewport((previous) =>
        previous?.[0] === size?.[0] && previous?.[1] === size?.[1]
          ? previous
          : size,
      );
    };
    const observer = new ResizeObserver(update);
    observer.observe(surface);
    update();
    return () => observer.disconnect();
  }, []);
  useLayoutEffect(() => {
    // Cancel any gesture against a changed physical raster, even before its replacement arrives.
    const active = drag.current;
    cancelVisualRaf();
    drag.current = undefined;
    if (active && canvas.current?.hasPointerCapture(active.pointerId))
      canvas.current.releasePointerCapture(active.pointerId);
    setVisualMove(undefined);
    pointerStart.current = undefined;
  }, [viewport]);
  useLayoutEffect(() => {
    const surface = canvas.current;
    if (!surface || !current) return;
    const update = () => {
      const rect = visibleImage(surface);
      const box = surface.getBoundingClientRect();
      if (rect)
        setOverlayRect({
          left: rect.left - box.left,
          top: rect.top - box.top,
          width: rect.width,
          height: rect.height,
        });
    };
    const observer = new ResizeObserver(update);
    observer.observe(surface);
    update();
    return () => observer.disconnect();
  }, [current]);
  const sourceProfile = (
    data: AssetSummary,
    source: Source["source"],
  ): Profile => ({
    assetId: data.id,
    source,
    dimensions_mm: (data.dimensionsMm ?? []) as Vec,
    revision: data.revision,
    locked: data.locked,
    editable: data.editable,
    instanceResizeAllowed:
      source === "library" &&
      data.assetType === "fab_static" &&
      data.format === "glb" &&
      data.instanceResizeAllowed === true,
    kind: data.kind,
    format: data.format,
    links: data.links ?? [],
    mountPoints: data.mountPoints,
    controls: data.controls ?? [],
    jointPreset: data.jointPreset ?? {},
  });
  const sceneFor = (value: Manifest) => ({
    schemaVersion: 1,
    instances: value.instances.map((row) => ({
      id: row.id,
      assetId: row.assetId,
      assetRevision: row.assetRevision,
      name:
        row.name ||
        sources.find(
          (source) =>
            source.assetId === row.assetId && source.source === row.source,
        )?.name ||
        t("模型名稱"),
      positionMm: row.positionMm,
      rotationDeg: row.rotationDeg,
      dimensionsMm: row.dimensionsMm,
      joints: row.joints,
      parentId: row.parentId ?? undefined,
      linkId: row.linkId ?? undefined,
      pin: row.pin,
    })),
  });
  async function requestFrame(
    value: Manifest,
    selectedId: string | undefined,
    requestedView: StageView,
    seq: number,
    pts: Point[],
    cam: Camera | undefined,
    signal: AbortSignal,
    exactDisplay = false,
    galleryIso = false,
    raster: FrameViewport = DEFAULT_FRAME_VIEWPORT,
    detailPreview = false,
  ): Promise<Frame & Partial<PickResult>> {
    const data = await postWorkshop<
      Frame &
        Partial<PickResult> & {
          imageBase64?: string;
          backgroundBase64?: string;
          layerBase64?: string;
          distanceMm?: number;
          spanMm?: number;
          centerMm?: Vec;
        }
    >(
      "editor/frame",
      {
        ...(opened && mode !== "new"
          ? { draftId: opened.id, draftRevision: opened.revision }
          : {}),
        scene: sceneFor(value),
        view: requestedView,
        frameSeq: seq,
        viewport: raster,
        selected: selectedId || undefined,
        points: pts,
        interactive: pts.length === 0,
        ...(exactDisplay ? { exactDisplay: true } : {}),
        ...(detailPreview ? { detailPreview: true } : {}),
        azimuth: cam?.azimuth ?? 45,
        elevation:
          cam?.elevation ??
          (galleryIso ? (Math.atan(1 / Math.sqrt(2)) * 180) / Math.PI : 30),
        spanMm: cam?.span,
        centerMm: cam?.center,
      },
      { teamId, expectedTeamId, signal, inlineIssue: detailPreview },
    );
    return {
      ...data,
      image: data.imageBase64,
      background: data.backgroundBase64,
      layer: data.layerBase64,
      distance: data.distanceMm,
      span: data.spanMm,
      center: data.centerMm,
    };
  }
  useEffect(() => {
    const generation = ++libraryQueryGeneration.current;
    const controller = new AbortController();
    const keyword = sourceSearch.trim();
    const signal = controller.signal;
    // A stale library page cannot merge into another search.
    moreRequest.current?.abort();
    moreRequest.current = undefined;
    setLoadingMore(false);
    setLibraryLoading(true);
    setSources((old) => old.filter((item) => item.source !== "library"));
    setSourcePages((old) => ({ ...old, library: 1, fab: 1 }));
    setSourceMore((old) => ({ ...old, library: false, fab: false }));
    const timer = setTimeout(
      () => {
        const load = async (scope: "library" | "fab") => {
          const data = await postWorkshop<AssetList>(
            "asset/list",
            sourceFilter(scope, 1, keyword),
            { teamId, expectedTeamId, signal },
          );
          return {
            scope,
            items: sourceRows(data, scope),
            more: data.total > 9,
          };
        };
        void Promise.allSettled([load("library"), load("fab")]).then(
          (results) => {
            if (signal.aborted || libraryQueryGeneration.current !== generation)
              return;
            const good = results.flatMap((result) =>
              result.status === "fulfilled" ? [result.value] : [],
            );
            setSources((old) => [
              ...old.filter((item) => item.source !== "library"),
              ...good.flatMap((result) => result.items),
            ]);
            setSourceMore((old) => ({
              ...old,
              ...Object.fromEntries(
                good.map((result) => [result.scope, result.more]),
              ),
            }));
            setLibraryQuery(keyword);
            setLibraryLoading(false);
            const failure = results.find(
              (result) => result.status === "rejected",
            );
            if (failure?.status === "rejected")
              setSourceIssue(issueFor(failure.reason));
          },
        );
      },
      keyword ? 250 : 0,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [teamId, expectedTeamId, sourceSearch]);
  useEffect(() => {
    const controller = new AbortController();
    const signal = controller.signal;
    const load = async (scope: "single" | "assembly") => {
      const page = 1;
      const data = await postWorkshop<AssetList>(
        "asset/list",
        sourceFilter(scope, page),
        { teamId, expectedTeamId, signal },
      );
      if (!signal.aborted)
        setSourceMore((prev) => ({ ...prev, [scope]: data.total > 9 }));
      return sourceRows(data, scope);
    };
    void Promise.allSettled([load("single"), load("assembly")]).then(
      (results) => {
        if (signal.aborted) return;
        setSources((previous) =>
          Array.from(
            new Map(
              [
                ...previous,
                ...results.flatMap((r) =>
                  r.status === "fulfilled" ? r.value : [],
                ),
              ].map((item) => [item.source + item.assetId, item]),
            ).values(),
          ),
        );
        const failure = results.find((r) => r.status === "rejected");
        if (failure?.status === "rejected")
          setSourceIssue(issueFor(failure.reason));
      },
    );
    if (assetId) {
      void postWorkshop<{
        asset: AssetSummary;
        scene: {
          schemaVersion: number;
          instances: (Omit<Instance, "source" | "scaleXYZ"> & {
            parentId?: string | null;
            linkId?: string | null;
          })[];
        };
        sources: AssetSummary[];
        editable: boolean;
      }>("editor/open", { assetId }, { teamId, expectedTeamId, signal })
        .then((data) => {
          if (signal.aborted) return;
          if (!data.editable) throw Error("This model cannot be edited.");
          const loaded: Instance[] = data.scene.instances.map((row, index) => {
            const detail =
              data.sources[index]?.id === row.assetId &&
              data.sources[index]?.revision === row.assetRevision
                ? data.sources[index]
                : undefined;
            if (!detail) throw Error("Missing source metadata.");
            return {
              ...row,
              name: row.name || detail.name || t("模型名稱"),
              parentId: row.parentId ?? null,
              linkId: row.linkId ?? null,
              joints: row.joints ?? {},
              source: detail.source === "library" ? "library" : "workspace",
              scaleXYZ: unit,
            };
          });
          const profiles = Object.fromEntries(
            loaded.map((row, index) => [
              row.id,
              sourceProfile(data.sources[index], row.source),
            ]),
          );
          if (
            mode === "new" &&
            loaded.length &&
            !canAddSceneInstances(0, loaded.length, currentSceneLimit.current)
          ) {
            setIssue(
              new QueueRequestError(
                sceneCapacityCopy(maxSceneInstances),
                "warning",
                409,
                "business",
              ),
            );
            return;
          }
          setProfiles(profiles);
          dispatchHistory({ type: "reset", rows: loaded });
          setOpened(data.asset);
          const label =
            mode === "new"
              ? ""
              : data.asset.name.replace(/^(?:SINGLE|ASSEMBLY)-/u, "");
          setName(label);
          setInitialName(label);
          setInitialSignature(JSON.stringify(loaded));
          if (loaded[0]) select(loaded[0].id);
        })
        .catch((error) => {
          if (!signal.aborted) setIssue(issueFor(error));
        })
        .finally(() => {
          if (!signal.aborted) setOpening(false);
        });
    }
    return () => controller.abort();
  }, [assetId, teamId, expectedTeamId, mode]);
  useEffect(() => {
    onGuard?.(
      cutOpen ||
        ((rows.length > 0 || Boolean(initialSignature)) &&
          (JSON.stringify(rows) !== initialSignature || name !== initialName)),
      saving || opening || cutBusy || adding,
    );
    return () => onGuard?.(false, false);
  }, [
    rows,
    name,
    initialSignature,
    initialName,
    saving,
    opening,
    adding,
    cutOpen,
    cutBusy,
    onGuard,
  ]);
  useEffect(
    () => () => {
      moreRequest.current?.abort();
      action.current?.abort();
      addRequest.current?.abort();
      pickRequest.current?.abort();
      importRequest.current?.abort();
      frameQueue.current.dispose();
    },
    [],
  );
  // Each render intent owns one replacement; native work remains serialized.
  useEffect(() => {
    // Save and fixed gallery are foreground operations. Viewport-only changes
    // while they run do not interrupt them or start competing native renders.
    if (saving) return;
    if (shown.current?.intent === intent) {
      setWaiting(false);
      return;
    }
    const ctrl = new AbortController();
    const signal = ctrl.signal;
    const live = () =>
      mounted.current && !signal.aborted && latest.current === intent;
    if (!rows.length || !viewport) {
      setVisualMove(undefined);
      setStaged(undefined);
      display(undefined);
      setWaiting(false);
      return;
    }
    const frameSeq = ++sequence.current;
    setWaiting(true);
    const timer = setTimeout(() => {
      frameQueue.current.enqueue(async (requestSignal) => {
        if (!live() || requestSignal.aborted) return;
        try {
          const invoke = () =>
            requestFrame(
              manifest,
              selected,
              exact?.canonicalView ?? (view === "iso" ? "orbit" : view),
              frameSeq,
              [],
              exact?.camera ?? camera,
              requestSignal,
              Boolean(exact),
              false,
              viewport,
            );
          let data: Frame;
          try {
            data = await invoke();
          } catch (error) {
            if (
              !live() ||
              !(error instanceof QueueRequestError) ||
              error.code !== 503
            )
              throw error;
            await new Promise((resolve) =>
              setTimeout(
                resolve,
                Math.min(
                  2000,
                  Math.max(error.retryAfterMs ?? 0, 250 + Math.random() * 500),
                ),
              ),
            );
            if (!live() || requestSignal.aborted) return;
            data = await invoke();
          }
          if (!live()) return;
          const receipt = cameraReceipt(data);
          const canonicalView = data.view;
          if (
            data.frameSeq !== frameSeq ||
            !receipt ||
            !canonicalView ||
            ![
              "iso",
              "orbit",
              "front",
              "back",
              "left",
              "right",
              "top",
              "bottom",
            ].includes(canonicalView) ||
            !validImage(data.image) ||
            typeof data.approximate !== "boolean" ||
            !Number.isSafeInteger(data.originalTriangles) ||
            !Number.isSafeInteger(data.renderedTriangles) ||
            data.renderedTriangles! <= 0 ||
            data.originalTriangles! < data.renderedTriangles! ||
            data.approximate !==
              data.renderedTriangles! < data.originalTriangles! ||
            (exact && data.approximate)
          )
            throw new QueueRequestError("Invalid preview response.", "error");
          const frame: DisplayFrame = {
            frameSeq,
            approximate: data.approximate,
            originalTriangles: data.originalTriangles,
            renderedTriangles: data.renderedTriangles,
            manifest,
            view,
            canonicalView,
            intent,
            baseIntent,
            image: data.image,
            selected: data.selected ?? "",
            selectedWorldPose: validPose(data.selectedWorldPose)
              ? data.selectedWorldPose
              : undefined,
            right: unitAxis(data.right) ? data.right : undefined,
            up: unitAxis(data.up) ? data.up : undefined,
            localRight: unitAxis(data.localRight) ? data.localRight : undefined,
            localUp: unitAxis(data.localUp) ? data.localUp : undefined,
            camera: receipt,
            viewport,
          };
          if (
            (data.layer !== undefined || data.background !== undefined) &&
            (!validImage(data.layer) || !validImage(data.background))
          )
            throw new QueueRequestError("Invalid preview response.", "error");
          if (validImage(data.layer) && validImage(data.background)) {
            frame.layer = data.layer;
            frame.background = data.background;
          }
          await Promise.all(
            [frame.image, frame.layer, frame.background]
              .filter((value): value is string => Boolean(value))
              .map(async (value) => {
                const img = new Image();
                img.src = png(value);
                await img.decode();
                if (
                  img.naturalWidth !== viewport[0] ||
                  img.naturalHeight !== viewport[1]
                )
                  throw new QueueRequestError(
                    "Invalid preview response.",
                    "error",
                  );
              }),
          );
          if (!live()) return;
          // Pre-decode the exact keyed DOM layer which will become visible.
          // The old layer and local drag offset remain until this succeeds.
          const decoded = await new Promise<boolean>((resolve) => {
            const settle = (ok: boolean) => {
              signal.removeEventListener("abort", cancelled);
              resolve(ok);
            };
            const cancelled = () => settle(false);
            signal.addEventListener("abort", cancelled, { once: true });
            if (signal.aborted) {
              cancelled();
              return;
            }
            setStaged({ frame, ready: settle });
          });
          if (!live()) return;
          if (!decoded)
            throw new QueueRequestError("Invalid preview response.", "error");
          display(frame);
          setStaged(undefined);
          setVisualMove(undefined);
          setIssue(undefined);
          if (pendingAddition.current) {
            pendingAddition.current = undefined;
            setAdding(false);
          }
          if (exact) setPrecisionNotice(true);
        } catch (error) {
          if (live()) {
            setStaged(undefined);
            setVisualMove(undefined);
            const pending = pendingAddition.current;
            if (pending) {
              pendingAddition.current = undefined;
              dispatchHistory({ type: "restore", snapshot: pending.history });
              select(pending.selected);
              setMount(pending.mount);
              setAdding(false);
              setAdditionIssue(true);
            } else setIssue(issueFor(error));
            // Exact capacity failure deliberately leaves the approximate raster available.
            // A list selection or scene edit creates a fresh ordinary display intent.
          }
        } finally {
          if (live()) setWaiting(false);
        }
      });
    }, 100);
    return () => {
      ctrl.abort();
      clearTimeout(timer);
      setStaged((previous) =>
        previous?.frame.frameSeq === frameSeq ? undefined : previous,
      );
      frameQueue.current.clearPending();
    };
  }, [intent, saving]);
  useLayoutEffect(() => {
    const surface = canvas.current;
    const receipt = current?.camera;
    if (!surface || !receipt || !current || measure || saving) return;
    const continuing =
      visualMove?.motion.operation === "zoom" &&
      visualMove.frameSeq === current.frameSeq &&
      visualMove.expected?.camera === camera &&
      visualMove.expected?.view === view &&
      visualMove.expected?.rows === JSON.stringify(rows) &&
      selected === visualMove.target &&
      current.viewport === viewport;
    // Repeated wheel events may update the newest zoom intent while a render
    // is pending; do not allow unrelated stale frames to become zoom anchors.
    if (!continuing && (waiting || current.baseIntent !== baseIntent)) return;
    let activeCamera = continuing && camera ? camera : receipt;
    function zoom(event: WheelEvent) {
      if (
        drag.current ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        !Number.isFinite(event.deltaY) ||
        event.deltaY === 0
      )
        return;
      if (event.cancelable) event.preventDefault();
      const span = Math.max(
        0.01,
        Math.min(
          10_000_000,
          activeCamera.span * 1.13 ** Math.sign(event.deltaY),
        ),
      );
      if (span === activeCamera.span) return;
      const nextCamera = { ...activeCamera, span };
      activeCamera = nextCamera;
      if (!current || !receipt) return;
      cancelVisualRaf();
      setVisualMove({
        frameSeq: current.frameSeq,
        target: selected,
        motion: {
          target: "camera",
          operation: "zoom",
          offset: [0, 0],
          cssHeight: 1,
          scale: receipt.span / span,
        },
        expected: { rows: JSON.stringify(rows), camera: nextCamera, view },
      });
      setCamera(nextCamera);
      interact();
    }
    surface.addEventListener("wheel", zoom, { passive: false });
    return () => surface.removeEventListener("wheel", zoom);
  }, [
    current,
    measure,
    saving,
    waiting,
    baseIntent,
    visualMove,
    camera,
    rows,
    selected,
    view,
    viewport,
  ]);
  function interact(resetExact = true) {
    if (pickRequest.current) {
      pickRequest.current.abort();
      setWaiting(false);
    }
    if (resetExact) setExactIntent(undefined);
    setPrecisionNotice(false);
    anchor.current = undefined;
    setPoints((previous) => (previous.length ? [] : previous));
    setDistance(undefined);
    setIssue(undefined);
  }
  function startPointer(event: React.PointerEvent<HTMLDivElement>) {
    const selectedRow = rows.find((row) => row.id === selected);
    const kind =
      previewDraft || mode === "model" || !selectedRow ? "camera" : "object";
    cancelClick.current = false;
    pointerStart.current =
      event.button === 0 ? [event.clientX, event.clientY] : undefined;
    if (
      ![0, 2].includes(event.button) ||
      measure ||
      waiting ||
      saving ||
      adding ||
      drag.current ||
      !current?.camera ||
      current.manifest !== manifest ||
      current.view !== view ||
      current.baseIntent !== baseIntent ||
      current.selected !== selected ||
      !dragBasis(current, kind === "object" ? selectedRow : undefined) ||
      !imagePoint(event.currentTarget, event.clientX, event.clientY)
    )
      return;
    const viewport = visibleImage(event.currentTarget);
    if (!viewport) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = {
      pointerId: event.pointerId,
      point: [event.clientX, event.clientY],
      target: selected,
      frameSeq: current.frameSeq,
      height: viewport.height,
      kind,
      mode:
        event.button === 2 || event.shiftKey || pointerTool === "move"
          ? "move"
          : "rotate",
    };
  }

  function gestureMotion(start: Drag, dx: number, dy: number): RasterMotion {
    return {
      target: start.kind,
      operation: start.mode,
      offset: [dx, dy],
      cssHeight: start.height,
    };
  }

  function canPreviewGesture(start: Drag, frame: DisplayFrame) {
    return start.kind === "camera" || Boolean(frame.layer && frame.background);
  }

  function movePointer(event: React.PointerEvent<HTMLDivElement>) {
    const start = drag.current;
    if (
      !start ||
      start.pointerId !== event.pointerId ||
      !current ||
      current.frameSeq !== start.frameSeq ||
      current.baseIntent !== baseIntent ||
      current.selected !== start.target ||
      waiting ||
      saving
    )
      return;
    const dx = event.clientX - start.point[0];
    const dy = event.clientY - start.point[1];
    scheduleVisualMove(
      isDrag(dx, dy) && canPreviewGesture(start, current)
        ? {
            frameSeq: start.frameSeq,
            target: start.target,
            motion: gestureMotion(start, dx, dy),
          }
        : undefined,
    );
  }

  function endPointer(event: React.PointerEvent<HTMLDivElement>) {
    const start = drag.current;
    if (!start || start.pointerId !== event.pointerId) return;
    cancelVisualRaf();
    drag.current = undefined;
    if (event.currentTarget.hasPointerCapture(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId);
    const [dx, dy] = [
      event.clientX - start.point[0],
      event.clientY - start.point[1],
    ];
    if (!isDrag(dx, dy)) {
      setVisualMove(undefined);
      return;
    }
    cancelClick.current = true;
    if (
      measure ||
      waiting ||
      saving ||
      adding ||
      !current?.camera ||
      current.frameSeq !== start.frameSeq ||
      current.baseIntent !== baseIntent ||
      current.manifest !== manifest ||
      current.view !== view ||
      selected !== start.target ||
      current.selected !== start.target ||
      action.current
    ) {
      setVisualMove(undefined);
      return;
    }
    const selectedRow = rows.find((row) => row.id === start.target);
    const basis = dragBasis(
      current,
      start.kind === "object" ? selectedRow : undefined,
    );
    if (!basis || (start.kind === "object" && !selectedRow)) {
      setVisualMove(undefined);
      return;
    }
    const { right, up } = basis;
    const span = current.camera.span;
    const motion = gestureMotion(start, dx, dy);
    const retain = (
      nextRows: Instance[],
      nextCamera: Camera,
      nextView: StageView,
    ) =>
      setVisualMove(
        canPreviewGesture(start, current)
          ? {
              frameSeq: start.frameSeq,
              target: start.target,
              motion,
              expected: {
                rows: JSON.stringify(nextRows),
                camera: nextCamera,
                view: nextView,
              },
            }
          : undefined,
      );
    if (start.kind === "camera") {
      if (start.mode === "rotate") {
        // Camera orbit must be inverse to the movement of the visible surface.
        const nextCamera = {
          ...current.camera,
          ...orbitDrag(
            current.camera.azimuth,
            current.camera.elevation,
            dx,
            dy,
          ),
        };
        retain(rows, nextCamera, "iso");
        setCamera(nextCamera);
        setView("iso");
      } else {
        const displacement = right.map(
          (axis, index) => ((axis * dx - up[index] * dy) * span) / start.height,
        );
        const center = translate(current.camera.center, displacement, "pan");
        if (
          !center.every(
            (value) => Number.isFinite(value) && Math.abs(value) <= 10000000,
          )
        ) {
          setVisualMove(undefined);
          return;
        }
        const nextCamera = { ...current.camera, center: center as Vec };
        retain(rows, nextCamera, view);
        setCamera(nextCamera);
      }
      interact();
      return;
    }
    // Keep the resolved camera fixed while changing a model's pose, otherwise
    // auto-fit would recenter and visually cancel an actual translation.
    if (!selectedRow) {
      setVisualMove(undefined);
      return;
    }
    if (start.mode === "rotate") {
      const change = (row: Instance) => ({
        ...row,
        rotationDeg: rotatePart(row.rotationDeg, right, up, dx, dy) as Vec,
      });
      retain(
        rows.map((row) => (row.id === start.target ? change(row) : row)),
        current.camera,
        view,
      );
      setCamera(current.camera);
      updatePose(change);
      return;
    }
    const delta = right.map(
      (axis, i) => ((axis * dx - up[i] * dy) * span) / start.height,
    );
    const value = translate(selectedRow.positionMm, delta, "move");
    if (
      value.some((axis) => !Number.isFinite(axis) || Math.abs(axis) > 100000)
    ) {
      setVisualMove(undefined);
      return;
    }
    const change = (row: Instance) => ({ ...row, positionMm: value as Vec });
    retain(
      rows.map((row) => (row.id === start.target ? change(row) : row)),
      current.camera,
      view,
    );
    setCamera(current.camera);
    updatePose(change);
  }
  function requestExact(frame: DisplayFrame) {
    if (waiting || saving || frame.baseIntent !== baseIntent || !frame.camera)
      return;
    setIssue(undefined);
    setExactIntent(frame);
    setRetryGeneration((value) => value + 1);
  }
  function precise(point: Point, measuring: boolean) {
    if (
      waiting ||
      saving ||
      adding ||
      !current?.camera ||
      current.baseIntent !== baseIntent
    )
      return;
    if (current.approximate) {
      requestExact(current);
      return; // Never replay the proxy pixel on the exact geometry.
    }
    if (current.intent !== intent) return;
    const frame = current;
    if (measuring && (points.length !== 1 || anchor.current !== frame)) {
      anchor.current = frame;
      setPoints([point]);
      setDistance(undefined);
      setPrecisionNotice(false);
      return;
    }
    const pts = measuring ? [points[0], point] : [point];
    pickRequest.current?.abort();
    const ctrl = new AbortController();
    pickRequest.current = ctrl;
    setWaiting(true);
    setPrecisionNotice(false);
    if (measuring) setPoints(pts);
    const live = () =>
      mounted.current &&
      !ctrl.signal.aborted &&
      latest.current === intent &&
      shown.current === frame;
    frameQueue.current.enqueue(async (requestSignal) => {
      if (!live() || requestSignal.aborted) return;
      try {
        const invoke = () =>
          requestFrame(
            frame.manifest,
            undefined,
            frame.canonicalView,
            frame.frameSeq,
            pts,
            frame.camera,
            requestSignal,
            false,
            false,
            frame.viewport,
          );
        let data: Frame & Partial<PickResult>;
        try {
          data = await invoke();
        } catch (error) {
          if (
            !live() ||
            !(error instanceof QueueRequestError) ||
            error.code !== 503
          )
            throw error;
          await new Promise((resolve) =>
            setTimeout(
              resolve,
              Math.min(
                2000,
                Math.max(error.retryAfterMs ?? 0, 250 + Math.random() * 500),
              ),
            ),
          );
          if (!live() || requestSignal.aborted) return;
          data = await invoke();
        }
        if (!live()) return;
        if (data.frameSeq !== frame.frameSeq)
          throw new QueueRequestError("Invalid preview response.", "error");
        if (measuring) {
          if (
            typeof data.distance !== "number" ||
            !Number.isFinite(data.distance) ||
            data.distance < 0
          )
            throw new QueueRequestError("Measurement is unavailable.", "error");
          setDistance(data.distance);
        } else {
          if (
            data.hit !== null &&
            (!data.hit ||
              !frame.manifest.instances.some(
                (row) => row.id === data.hit?.instanceId,
              ))
          )
            throw new QueueRequestError("Invalid selection response.", "error");
          const hit = data.hit?.instanceId ?? "";
          select(hit);
          setMount(rows.find((row) => row.id === hit)?.parentId ?? "");
        }
        setIssue(undefined);
      } catch (error) {
        if (live()) {
          setIssue(issueFor(error));
          if (measuring) {
            setPoints([]);
            setDistance(undefined);
            anchor.current = undefined;
          }
        }
      } finally {
        if (live()) setWaiting(false);
        if (pickRequest.current === ctrl) pickRequest.current = undefined;
      }
    });
  }
  async function add(source: Source) {
    if (
      previewDraft ||
      mode === "model" ||
      !hasRoom ||
      adding ||
      addRequest.current
    )
      return;
    setAdditionIssue(false);
    const stageAddition = (items: Instance[]) => {
      if (
        !canAddSceneInstances(
          rows.length,
          items.length,
          currentSceneLimit.current,
        )
      )
        throw new QueueRequestError(
          sceneCapacityCopy(currentSceneLimit.current),
          "warning",
          409,
          "business",
        );
      pendingAddition.current = { history, selected, mount };
      dispatchHistory({ type: "edit", update: (old) => [...old, ...items] });
    };
    const id = randomRequestId().replaceAll("-", "");
    const ctrl = new AbortController();
    addRequest.current = ctrl;
    setAdding(true);
    setIssue(undefined);
    try {
      if (
        source.source === "workspace" &&
        source.name.startsWith("ASSEMBLY-")
      ) {
        const opened = await postWorkshop<{
          asset: AssetSummary;
          scene: Manifest;
          sources: AssetSummary[];
        }>(
          "editor/open",
          { assetId: source.assetId },
          { teamId, expectedTeamId, signal: ctrl.signal },
        );
        if (ctrl.signal.aborted) return;
        if (opened.asset.revision !== source.revision)
          throw new QueueRequestError("Request failed.", "error");
        if (
          !canAddSceneInstances(
            rows.length,
            opened.scene.instances.length,
            maxSceneInstances,
          )
        ) {
          setIssue(
            new QueueRequestError(
              sceneCapacityCopy(maxSceneInstances),
              "warning",
              409,
              "business",
            ),
          );
          setAdditionIssue(true);
          return;
        }
        const idMap = new Map(
          opened.scene.instances.map((row) => [
            row.id,
            randomRequestId().replaceAll("-", ""),
          ]),
        );
        const added = opened.scene.instances.map((row, index) => {
          const detail =
            opened.sources[index]?.id === row.assetId &&
            opened.sources[index]?.revision === row.assetRevision
              ? opened.sources[index]
              : undefined;
          if (!detail || !row.pin)
            throw new QueueRequestError("Invalid source metadata.", "error");
          const nextId = idMap.get(row.id)!;
          const parent = row.parentId ? idMap.get(row.parentId) : null;
          if (row.parentId && !parent)
            throw new QueueRequestError("Invalid source metadata.", "error");
          const scope: Source["source"] =
            detail.source === "library" ? "library" : "workspace";
          return {
            detail,
            instance: {
              ...row,
              name: row.name || detail.name || t("模型名稱"),
              id: nextId,
              parentId: parent ?? null,
              linkId: row.linkId ?? null,
              source: scope,
              scaleXYZ: unit,
              joints: row.joints ?? {},
            } as Instance,
          };
        });
        if (!added.length)
          throw new QueueRequestError("Invalid source metadata.", "error");
        stageAddition(added.map((x) => x.instance));
        setProfiles((prev) => ({
          ...prev,
          ...Object.fromEntries(
            added.map(({ detail, instance }) => [
              instance.id,
              sourceProfile(detail, instance.source),
            ]),
          ),
        }));
        select(added[0].instance.id);
        setSourcePreview(undefined);
        setMount("");
        interact();
        return;
      }
      const detail = await postWorkshop<AssetSummary>(
        "asset/detail",
        { assetId: source.assetId, source: source.source },
        { teamId, expectedTeamId, signal: ctrl.signal },
      );
      const data = sourceProfile(detail, source.source);
      if (ctrl.signal.aborted) return;
      if (
        data.assetId !== source.assetId ||
        data.revision !== source.revision ||
        (source.source === "library" &&
          (detail.source !== "library" ||
            (detail.assetType ?? "robot") !== (source.assetType ?? "robot"))) ||
        data.source !== source.source ||
        !Array.isArray(data.controls) ||
        !Array.isArray(data.links)
      )
        throw new QueueRequestError("Invalid source metadata.", "error");
      stageAddition([
        {
          assetId: source.assetId,
          source: source.source,
          name: source.name,
          id,
          positionMm: zero,
          rotationDeg: zero,
          scaleXYZ: unit,
          assetRevision: data.revision,
          parentId: null,
          linkId: null,
          joints: { ...data.jointPreset },
        },
      ]);
      setProfiles((previous) => ({ ...previous, [id]: data }));
      select(id);
      setSourcePreview(undefined);
      setMount("");
      interact();
    } catch (error) {
      if (!ctrl.signal.aborted) setIssue(issueFor(error));
    } finally {
      if (!ctrl.signal.aborted) {
        addRequest.current = undefined;
        if (!pendingAddition.current) setAdding(false);
      }
    }
  }
  async function importIntoScene(
    file: File,
    displayName: string,
    kind: ImportKind,
  ) {
    if (mode === "model" || !hasRoom || importRequest.current)
      throw Error(t("操作失敗，請重試。"));
    const suffix = nameSuffix(workspaceNameFromDisplay(displayName));
    const signature = JSON.stringify([kind, suffix]);
    if (
      importAttempt.current?.file !== file ||
      importAttempt.current.signature !== signature
    )
      importAttempt.current = { file, signature, id: randomRequestId() };
    const controller = new AbortController();
    importRequest.current = controller;
    try {
      const form = new FormData();
      form.append("requestId", importAttempt.current.id);
      form.append("name", suffix);
      form.append("kind", kind);
      form.append("mediaSha256", await sha256(file));
      form.append("file", file);
      const result = await postWorkshop<{
        id: string;
        name?: string;
        revision: number;
      }>("asset/import", form, {
        teamId,
        expectedTeamId,
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      if (!result.id) throw Error(t("上傳響應缺少模型編號。"));
      const source: Source = {
        assetId: result.id,
        source: "workspace",
        name:
          result.name ??
          (kind === "assembly" ? "ASSEMBLY-" : "SINGLE-") + suffix,
        revision: result.revision,
      };
      setSources((prev) => [...prev, source]);
      importAttempt.current = undefined;
      setImportOpen(false);
      await add(source);
    } catch (cause) {
      if (!controller.signal.aborted && isTerminalUploadFailure(cause))
        importAttempt.current = undefined;
      throw cause;
    } finally {
      if (importRequest.current === controller)
        importRequest.current = undefined;
    }
  }
  function removeInstance(id: string) {
    if (
      !!previewDraft ||
      mode === "model" ||
      waiting ||
      saving ||
      opening ||
      adding ||
      rows.some((row) => row.parentId === id)
    )
      return;
    setRows((current) => current.filter((row) => row.id !== id));

    if (selected === id) {
      select("");
      setMount("");
    }
    setMeasure(false);
    interact();
  }
  function updatePose(update: (row: Instance) => Instance) {
    if (previewDraft || action.current || pendingAddition.current || adding)
      return;
    setRows((current) =>
      current.map((row) => (row.id === selected ? update(row) : row)),
    );
    interact();
  }
  function transform(
    key: "positionMm" | "rotationDeg",
    ix: number,
    value: number,
    group?: string,
  ) {
    if (!Number.isFinite(value) || pendingAddition.current || adding) return;
    setRows(
      (current) =>
        current.map((row) => {
          if (row.id !== selected) return row;
          const vec = [...row[key]] as Vec;
          vec[ix] = value;
          return { ...row, [key]: vec };
        }),
      group,
    );
    interact();
  }
  async function fullscreenDetail(view: PreviewView, signal: AbortSignal) {
    const snapshot = pictureSnapshot.current;
    if (!snapshot) throw new Error("Missing preview snapshot");
    await frameQueue.current.whenIdle();
    if (signal.aborted || !mounted.current)
      throw new Error("Preview cancelled");
    const canonical = view === "iso" ? "orbit" : view;
    const frameSeq = ++sequence.current;
    const raster: FrameViewport = [1600, 1120];
    const data = await requestFrame(
      snapshot.manifest,
      undefined,
      canonical,
      frameSeq,
      [],
      snapshot.cameras[view],
      signal,
      false,
      view === "iso",
      raster,
      true,
    );
    if (
      signal.aborted ||
      pictureSnapshot.current !== snapshot ||
      data.frameSeq !== frameSeq ||
      data.view !== canonical ||
      !cameraReceipt(data) ||
      !validImage(data.image) ||
      data.layer ||
      data.background
    )
      throw new Error("Invalid detail preview response");
    const image = new Image();
    image.src = png(data.image);
    await image.decode();
    if (
      signal.aborted ||
      pictureSnapshot.current !== snapshot ||
      image.naturalWidth !== raster[0] ||
      image.naturalHeight !== raster[1]
    )
      throw new Error("Invalid detail preview raster");
    return image.src;
  }

  async function command(kind: "preview" | "save") {
    if (
      previewDraft ||
      !rows.length ||
      action.current ||
      waiting ||
      adding ||
      opening
    )
      return;
    if (kind === "save") {
      try {
        nameSuffix(name);
        setNameIssue("");
      } catch {
        setNameIssue(
          t(
            workspaceNameProblem(name) === "invalid"
              ? "名稱不得包含不支援字元，且最多 {0} 個字元。"
              : mode === "model"
                ? "請填寫模型名稱。"
                : "請填寫組裝名稱。",
            [128],
          ),
        );
        nameInput.current?.focus();
        return;
      }
    }
    const ctrl = new AbortController();
    action.current = ctrl;
    setActiveCommand(kind);
    if (kind === "save") setSaveBusy(false);
    setIssue(undefined);
    try {
      // Foreground save/preview shares one CPU admission lane with the
      // editor frame and optional cut capability. Aborting an HTTP fetch
      // cannot stop native work already running on Render.
      await frameQueue.current.whenIdle();
      if (
        ctrl.signal.aborted ||
        !mounted.current ||
        activeActionIntent.current !== actionIntent
      )
        return;
      if (kind === "preview") {
        const views = {} as Record<PreviewView, string>;
        const cameras = {} as Record<PreviewView, Camera>;
        let approximate = false;
        for (const [requestedView] of previewViews) {
          if (
            ctrl.signal.aborted ||
            !mounted.current ||
            activeActionIntent.current !== actionIntent
          )
            return;
          const frameSeq = ++sequence.current;
          const canonical = requestedView === "iso" ? "orbit" : requestedView;
          const data = await requestFrame(
            manifest,
            undefined,
            canonical,
            frameSeq,
            [],
            undefined,
            ctrl.signal,
            false,
            requestedView === "iso",
          );
          const receipt = cameraReceipt(data);
          if (
            data.frameSeq !== frameSeq ||
            data.view !== canonical ||
            !receipt ||
            !validImage(data.image)
          )
            throw new QueueRequestError("Invalid preview response.", "error");
          const img = new Image();
          img.src = png(data.image);
          await img.decode();
          if (img.naturalWidth !== 1000 || img.naturalHeight !== 700)
            throw new QueueRequestError("Invalid preview response.", "error");
          views[requestedView] = data.image;
          cameras[requestedView] = receipt;
          approximate ||= data.approximate === true;
        }
        if (
          !ctrl.signal.aborted &&
          mounted.current &&
          activeActionIntent.current === actionIntent
        ) {
          pictureSnapshot.current = { manifest, cameras };
          setPicturesApproximate(approximate);
          setPictures(views);
        }
      } else {
        const modelName = nameSuffix(name);
        const targetKind = mode === "model" ? "single" : "assembly";
        const payload = {
          kind: targetKind,
          ...(opened && mode !== "new"
            ? { id: opened.id, expectedRevision: opened.revision }
            : {}),
          name: modelName,
          scene: sceneFor(manifest),
        };
        const signature = JSON.stringify(payload);
        if (attempt.current?.signature !== signature)
          attempt.current = { id: randomRequestId(), signature };
        const receipt = await postWorkshop<{ id: string; revision: number }>(
          "editor/save",
          { ...payload, requestId: attempt.current.id },
          {
            teamId,
            expectedTeamId,
            signal: ctrl.signal,
            inlineIssue: true,
          },
        );
        if (
          !receipt ||
          typeof receipt.id !== "string" ||
          !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(
            receipt.id,
          ) ||
          !Number.isSafeInteger(receipt.revision) ||
          (payload.id
            ? receipt.id !== payload.id ||
              receipt.revision !== payload.expectedRevision! + 1
            : receipt.revision !== 0)
        )
          throw new QueueRequestError("Invalid save receipt.", "error");
        if (!ctrl.signal.aborted) {
          onGuard?.(false, false);
          onSaved();
        }
      }
    } catch (error) {
      if (!ctrl.signal.aborted) {
        const failure = issueFor(error);
        if (
          kind === "save" &&
          failure.origin === "business" &&
          failure.code === 409 &&
          failure.message ===
            "This model name is already in use in the workspace."
        ) {
          setNameIssue(t("此名稱已存在，請輸入其他名稱。"));
          return;
        }
        setIssue(failure);
        if (kind === "save" && failure.code === 503) setSaveBusy(true);
        if (kind === "save" && failure.code === 409 && opened) {
          try {
            const latest = await postWorkshop<AssetSummary>(
              "asset/detail",
              { assetId: opened.id, source: "workspace" },
              { teamId, expectedTeamId, signal: ctrl.signal },
            );
            if (!ctrl.signal.aborted && latest.id === opened.id)
              setLatestAudit(latest);
          } catch {
            /* The original authoritative conflict remains visible. */
          }
        }
      }
    } finally {
      if (!ctrl.signal.aborted) {
        action.current = undefined;
        setActiveCommand(undefined);
      }
    }
  }
  // Keep profiles through undo/redo, then reclaim metadata for rows outside
  // the bounded history. The same immutable instance ID always has one profile.
  useEffect(() => {
    const kept = new Set(
      [...history.past, history.present, ...history.future].flatMap((scene) =>
        scene.map((row) => row.id),
      ),
    );
    setProfiles((previous) => {
      const unused = Object.keys(previous).filter((id) => !kept.has(id));
      if (!unused.length) return previous;
      const next = { ...previous };
      unused.forEach((id) => delete next[id]);
      return next;
    });
  }, [history]);
  const historyBlocked =
    !!previewDraft ||
    saving ||
    opening ||
    adding ||
    waiting ||
    importOpen ||
    !!pictures ||
    cutOpen;
  const canUndo = !historyBlocked && history.past.length > 0;
  const canRedo = !historyBlocked && history.future.length > 0;
  function moveHistory(direction: "undo" | "redo") {
    if (historyBlocked) return;
    const target =
      direction === "undo" ? history.past.at(-1) : history.future[0];
    if (!target) return;
    const next = target.find((row) => row.id === selected) ?? target[0];
    select(next?.id ?? "");
    setMount(next?.parentId ?? "");
    cancelVisualRaf();
    drag.current = undefined;
    setVisualMove(undefined);
    pointerStart.current = undefined;
    cancelClick.current = true;
    fieldGesture.current = undefined;
    setMeasure(false);
    interact();
    dispatchHistory({ type: direction });
  }
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (
        event.defaultPrevented ||
        event.isComposing ||
        event.altKey ||
        !(event.ctrlKey || event.metaKey)
      )
        return;
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        (target.closest(
          "input,textarea,select,[contenteditable]:not([contenteditable='false'])",
        ) ||
          target.isContentEditable)
      )
        return;
      const key = event.key.toLowerCase();
      const direction =
        key === "z"
          ? event.shiftKey
            ? "redo"
            : "undo"
          : key === "y" && !event.shiftKey
            ? "redo"
            : undefined;
      if (
        !direction ||
        historyBlocked ||
        (direction === "undo" ? !canUndo : !canRedo)
      )
        return;
      event.preventDefault();
      moveHistory(direction);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [history, historyBlocked, canUndo, canRedo, selected]);
  const active = rows.find((row) => row.id === selected);
  const profile = active ? profiles[active.id] : undefined;
  const canResizeInstance =
    !!active &&
    !!profile &&
    (active.source === "library"
      ? mode !== "model" && profile.instanceResizeAllowed
      : !profile.locked);
  // The standalone, persisted asset is the only safe mutation target; never
  // replace an assembly instance, pinned revision, protected library model, or dirty draft.
  const cutCandidate =
    mode === "model" &&
    !!opened &&
    opened.kind === "single" &&
    opened.format === "glb";
  const cutEligible =
    surfaceCutEnabled &&
    mode === "model" &&
    !!opened &&
    opened.kind === "single" &&
    opened.format === "glb" &&
    opened.editable &&
    !opened.locked &&
    (opened.source === "ai" || opened.source === "upload") &&
    rows.length === 1 &&
    rows[0].assetId === opened.id &&
    rows[0].assetRevision === opened.revision &&
    rows[0].source === "workspace" &&
    !rows[0].pin &&
    rows[0].parentId === null;
  const cutKey = cutEligible
    ? JSON.stringify([teamId, expectedTeamId, opened!.id, opened!.revision])
    : "";
  const cutReady =
    cutEligible &&
    !!current &&
    !waiting &&
    !saving &&
    current.manifest === manifest;
  const latestCutKey = useRef(cutKey);
  useLayoutEffect(() => {
    latestCutKey.current = cutKey;
  }, [cutKey]);
  useEffect(() => {
    if (!cutReady || !opened || cutGate?.key === cutKey || action.current)
      return;
    // Capability probing can consume the same native render slot as a frame
    // or preview-six. Keep its running transport alive despite camera/pose
    // changes; a stale queued probe may be replaced by the newest frame.
    frameQueue.current.enqueue(async (signal) => {
      if (
        !mounted.current ||
        signal.aborted ||
        latestCutKey.current !== cutKey ||
        action.current
      )
        return;
      const live = () =>
        mounted.current && !signal.aborted && latestCutKey.current === cutKey;
      try {
        const value = await postWorkshop<unknown>(
          "editor/surface-cut-capability",
          { assetId: opened.id, expectedRevision: opened.revision },
          { teamId, expectedTeamId, signal },
        );
        if (live()) setCutGate({ key: cutKey, bounds: cutCapability(value) });
      } catch (error) {
        if (live())
          setCutGate({
            key: cutKey,
            reason: issueFor(error).message,
            retryable: true,
          });
      }
    });
  }, [cutKey, cutReady, cutGate?.key, opened, teamId, expectedTeamId]);
  const cutBounds =
    cutEligible && cutGate?.key === cutKey ? cutGate.bounds : undefined;
  const cutDirty =
    JSON.stringify(rows) !== initialSignature || name !== initialName;
  const parents = rows.filter((row) => {
    if (row.id === selected || !profiles[row.id]?.links.length) return false;
    for (let parent = row.parentId; parent; ) {
      if (parent === selected) return false;
      parent =
        rows.find((candidate) => candidate.id === parent)?.parentId ?? null;
    }
    return true;
  });
  const mountTargets: MountTarget[] = parents.map((row) => ({
    id: row.id,
    name:
      row.name ||
      sources.find(
        (source) =>
          source.assetId === row.assetId && source.source === row.source,
      )?.name ||
      t("模型名稱"),
    locations: profiles[row.id].links,
    mountPoints: profiles[row.id].mountPoints,
  }));
  const mountedTarget = rows.find((row) => row.id === active?.parentId);
  const mountReady =
    !waiting &&
    !issue &&
    current?.intent === intent &&
    current.selected === selected;
  const worldPose =
    mountReady && validPose(current?.selectedWorldPose)
      ? current.selectedWorldPose
      : undefined;
  const canDetach =
    !!worldPose && worldPose.positionMm.every((v) => Math.abs(v) <= 100000);
  function beginMount() {
    if (
      !active ||
      !current?.camera ||
      waiting ||
      issue ||
      current.intent !== intent
    )
      return;
    setCamera(current.camera);
    setMeasure(false);
    interact();
    setMountDraft(
      startMount(
        active.id,
        mountTargets,
        active.parentId && active.linkId
          ? {
              childId: active.id,
              parentId: active.parentId,
              linkId: active.linkId,
              positionMm: active.positionMm,
              rotationDeg: active.rotationDeg,
            }
          : undefined,
      ),
    );
  }
  function confirmMount() {
    if (!validDraft(previewDraft, mountTargets) || !mountReady) return;
    const next = previewDraft;
    setMountDraft(undefined);
    dispatchHistory({ type: "edit", update: (old) => mountScene(old, next) });
    setMount(next.parentId);
    interact();
  }
  function detachMount() {
    if (!worldPose || !canDetach || !active || previewDraft || !current?.camera)
      return;
    setCamera(current.camera);
    updatePose((row) => ({
      ...row,
      ...worldPose,
      parentId: null,
      linkId: null,
    }));
    setMount("");
  }

  const waitReason = saving
    ? t(activeCommand === "preview" ? "預覽" : "儲存") + " · " + t("載入中…")
    : opening
      ? t("正在讀取模型…")
      : adding
        ? t("加入到場景") + " · " + t("載入中…")
        : waiting
          ? guidance("frame")
          : undefined;
  const saveReason =
    (previewDraft ? t("請先確認或取消安裝") : undefined) ||
    waitReason ||
    (!rows.length ? t("加入第一個模型") : undefined);
  const addReason = previewDraft
    ? t("請先確認或取消安裝")
    : mode === "model"
      ? guidance("singleMode")
      : !hasRoom
        ? sceneCapacityCopy(maxSceneInstances)
        : saving || adding
          ? waitReason
          : undefined;
  const historyReason = historyBlocked
    ? previewDraft
      ? t("請先確認或取消安裝")
      : waitReason || t("載入中…")
    : undefined;
  const frameReason =
    (previewDraft ? t("請先確認或取消安裝") : undefined) ||
    waitReason ||
    (!rows.length ? t("加入第一個模型") : guidance("frame"));
  const assemblyCutReason = previewDraft
    ? t("請先確認或取消安裝")
    : !surfaceCutEnabled
      ? guidance("cutOff")
      : !onOpenModel
        ? t("我的模型") + " · " + t("重新開啟模型")
        : active?.source !== "workspace" || profile?.locked
          ? guidance("cutProtected")
          : active?.pin
            ? guidance("cutPinned")
            : profile?.kind !== "single"
              ? t("僅支援可編輯的單一 GLB 模型。")
              : !profile.editable
                ? guidance("cutPermission")
                : waitReason;
  const standaloneCutReason = !surfaceCutEnabled
    ? guidance("cutOff")
    : !opened?.editable
      ? guidance("cutPermission")
      : opened?.locked || active?.source !== "workspace"
        ? guidance("cutProtected")
        : active?.pin
          ? guidance("cutPinned")
          : !cutEligible
            ? guidance("cutRevision")
            : cutDirty
              ? t("先儲存目前的修改，再移除表面。")
              : waitReason ||
                (cutGate?.key !== cutKey
                  ? t("載入中…")
                  : !cutBounds
                    ? cutGate?.retryable
                      ? (cutGate.reason || guidance("cutCapability")) +
                        " · " +
                        t("重試")
                      : guidance("cutCapability")
                    : cutOpen
                      ? t("載入中…")
                      : undefined);
  function sourceList(items: Source[]) {
    return (
      <ul className="stage-source-list">
        {items
          .filter(
            (source) =>
              source.source === "library" ||
              source.name
                .toLocaleLowerCase()
                .includes(sourceSearch.trim().toLocaleLowerCase()),
          )
          .map((source) => (
            <li key={source.source + source.assetId}>
              <GuidedButton
                type="button"
                aria-pressed={sourcePreview?.assetId === source.assetId}
                disabled={opening || saving}
                reason={waitReason}
                onClick={(event) => {
                  sourceAnchor.current = event.currentTarget;
                  setSourcePreview((previous) =>
                    previous?.assetId === source.assetId ? undefined : source,
                  );
                }}
              >
                {source.name}
              </GuidedButton>
            </li>
          ))}
      </ul>
    );
  }
  return (
    <section className="stage-assembly-editor" aria-label={t("3D 編輯器")}>
      <header className="stage-editor-header">
        <div>
          <button type="button" onClick={back}>
            <ArrowLeft size={16} />
            {t("返回工作臺")}
          </button>
          <h2>{t("3D 編輯器")}</h2>
        </div>
        {workspaceContext?.isAdmin && (
          <WorkspaceScopeControl context={workspaceContext} />
        )}
        <div className="stage-editor-header-drawers">
          <button
            type="button"
            aria-label={t(
              leftCollapsed ? "展開場景與模型庫" : "收起場景與模型庫",
            )}
            aria-expanded={!leftCollapsed}
            onClick={() => {
              if (!leftCollapsed) setSourcePreview(undefined);
              setLeftCollapsed(!leftCollapsed);
            }}
          >
            <PanelLeft size={18} />
          </button>
          <button
            type="button"
            aria-label={t(rightCollapsed ? "展開屬性欄" : "收起屬性欄")}
            aria-expanded={!rightCollapsed}
            onClick={() => setRightCollapsed(!rightCollapsed)}
          >
            <PanelRight size={18} />
          </button>
        </div>
        <div className="stage-editor-footer">
          <ModelNameField
            inputRef={nameInput}
            label={t(mode === "model" ? "模型名稱" : "組裝名稱")}
            placeholder={t(mode === "model" ? "模型名稱" : "組裝名稱")}
            prefix={mode === "model" ? "SINGLE-" : "ASSEMBLY-"}
            suffixLimit={128}
            value={name}
            disabled={saving}
            title={saving ? waitReason : undefined}
            aria-invalid={!!nameIssue}
            aria-describedby={nameIssue ? "stage-editor-name-issue" : undefined}
            onChange={(value) => {
              setName(value);
              if (nameIssue) setNameIssue("");
            }}
          />
          <button
            type="button"
            className="stage-name-edit"
            aria-label={t("\u6a21\u578b\u540d\u7a31")}
            title={t("\u6a21\u578b\u540d\u7a31")}
            onClick={() => nameInput.current?.focus()}
          >
            <Pencil size={15} />
          </button>
          <GuidedButton
            type="button"
            className="stage-fullscreen"
            aria-label={t(
              fullscreen ? "\u9000\u51fa\u5168\u5c4f" : "\u5168\u5c4f",
            )}
            title={t(fullscreen ? "\u9000\u51fa\u5168\u5c4f" : "\u5168\u5c4f")}
            disabled={!document.fullscreenEnabled}
            reason={guidance("fullscreen")}
            onClick={() => {
              const target = canvas.current?.closest(".workshop-editor");
              if (fullscreen) {
                void document.exitFullscreen().catch(() => {});
              } else if (target) {
                void target.requestFullscreen().catch(() => {});
              }
            }}
          >
            {fullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
          </GuidedButton>

          <GuidedButton
            type="button"
            className="stage-preview-action"
            disabled={
              !!previewDraft ||
              !rows.length ||
              saving ||
              waiting ||
              adding ||
              opening
            }
            reason={saveReason}
            onClick={() => {
              setSourcePreview(undefined);
              setLeftCollapsed(true);
              setRightCollapsed(true);
              void command("preview");
            }}
          >
            <Eye size={16} />
            {t("預覽")}
          </GuidedButton>
          <GuidedButton
            type="button"
            disabled={
              !!previewDraft ||
              !rows.length ||
              saving ||
              waiting ||
              adding ||
              opening
            }
            reason={saveReason}
            className="primary"
            onClick={() => void command("save")}
          >
            {t("儲存")}
          </GuidedButton>
        </div>
      </header>
      {nameIssue && (
        <p
          id="stage-editor-name-issue"
          className="stage-name-error"
          role="alert"
        >
          <AlertCircle size={18} aria-hidden="true" />
          {nameIssue}
        </p>
      )}
      <QueueIssue issue={issue} />
      {additionIssue && (
        <p className="stage-editor-guidance" role="alert">
          {libraryPurpose("addFailed")}
        </p>
      )}
      {(latestAudit || opened)?.updatedBy && (
        <p
          className="stage-editor-audit"
          role={latestAudit ? "status" : undefined}
        >
          {schemaCopy("updated")} ·{" "}
          <bdi>{(latestAudit || opened)!.updatedBy}</bdi> ·{" "}
          {new Date((latestAudit || opened)!.updatedAt).toLocaleString(locale)}
        </p>
      )}
      {saveBusy && (
        <p
          className="stage-save-busy"
          role="status"
          data-testid="save-busy-notice"
        >
          {t("伺服器暫時忙碌。修改仍保留在此頁，請稍後再按儲存。")}
        </p>
      )}
      <div
        className={
          "stage-assembly-layout" +
          (leftCollapsed ? " left-collapsed" : "") +
          (rightCollapsed ? " right-collapsed" : "")
        }
      >
        <aside
          className="stage-editor-drawer stage-left"
          hidden={leftCollapsed}
        >
          <div className="stage-scene-heading">
            <h3>
              <Layers size={17} />
              {t("\u5834\u666f\u7269\u4ef6")}
            </h3>
            <span>{rows.length}</span>
          </div>
          {mode !== "model" && !hasRoom && (
            <p className="stage-editor-guidance" role="status">
              {sceneCapacityCopy(maxSceneInstances)}
            </p>
          )}
          {!rows.length && (
            <p className="stage-drawer-empty">{t("場景為空")}</p>
          )}
          <ul className="stage-scene-list" ref={sceneList}>
            {rows.map((row, i) => (
              <li className="stage-scene-instance" key={row.id}>
                <GuidedButton
                  type="button"
                  aria-pressed={selected === row.id}
                  disabled={saving || adding}
                  reason={waitReason}
                  onClick={() => {
                    select(row.id);
                    setMount(row.parentId ?? "");
                    interact();
                  }}
                >
                  {i + 1}.{" "}
                  {row.name ||
                    sources.find(
                      (source) =>
                        source.assetId === row.assetId &&
                        source.source === row.source,
                    )?.name}
                </GuidedButton>
                {mode !== "model" &&
                  selected === row.id &&
                  !rows.some((child) => child.parentId === row.id) && (
                    <GuidedButton
                      type="button"
                      className="stage-instance-remove"
                      aria-label={t("從場景移除")}
                      title={t("從場景移除")}
                      disabled={
                        !!previewDraft || waiting || saving || opening || adding
                      }
                      reason={waitReason}
                      onClick={() => removeInstance(row.id)}
                    >
                      <X size={14} aria-hidden="true" />
                    </GuidedButton>
                  )}
              </li>
            ))}
          </ul>
          <div className="stage-library-heading">
            <h3>
              <Boxes size={17} />
              {t("\u6a21\u578b\u5eab")} <span>{sources.length}</span>
            </h3>
            {mode !== "model" && (
              <GuidedButton
                type="button"
                disabled={saving || adding || !hasRoom}
                reason={addReason}
                onClick={() => setImportOpen(true)}
              >
                <Upload size={14} />
                {t("\u532f\u5165\u6a21\u578b")}
              </GuidedButton>
            )}
          </div>
          {mode === "model" && (
            <div className="stage-editor-guidance">
              <p>{guidance("singleMode")}</p>
              {opened && onStartAssembly && (
                <GuidedButton
                  type="button"
                  className="primary"
                  disabled={!!waitReason || capacityUnavailable}
                  reason={
                    waitReason ||
                    (capacityUnavailable
                      ? sceneCapacityCopy(maxSceneInstances)
                      : undefined)
                  }
                  onClick={() => onStartAssembly(opened.id)}
                >
                  <Plus size={15} /> {t("加入組裝")}
                </GuidedButton>
              )}
            </div>
          )}
          <div className="stage-left-tools">
            <label>
              <Search size={15} />
              <input
                type="search"
                aria-label={searchHint("model")}
                placeholder={searchHint("model")}
                title={searchHint("model")}
                value={sourceSearch}
                onChange={(e) => {
                  setSourceSearch(e.target.value);
                  setSourcePreview(undefined);
                }}
              />
            </label>
          </div>
          <div className="generation-controls">
            {(["single", "assembly", "library", "fab"] as const)
              .filter((scope) => sourceMore[scope])
              .map((scope) => (
                <GuidedButton
                  key={scope}
                  type="button"
                  disabled={
                    loadingMore ||
                    opening ||
                    saving ||
                    (libraryScope(scope) && libraryLoading)
                  }
                  reason={
                    loadingMore
                      ? t("載入更多") + " · " + t("載入中…")
                      : waitReason
                  }
                  onClick={() => void loadMore(scope)}
                >
                  {t("載入更多")}{" "}
                  {scope === "library"
                    ? "Robot Library"
                    : scope === "fab"
                      ? libraryPurpose("fab")
                      : t(scope === "single" ? "單體模型" : "組裝模型")}
                </GuidedButton>
              ))}
          </div>
          <QueueIssue issue={sourceIssue} />
          <details open>
            <summary>{t("單體模型")}</summary>
            {sourceList(
              sources.filter(
                (source) =>
                  source.source === "workspace" &&
                  !source.name.startsWith("ASSEMBLY-"),
              ),
            )}
          </details>
          <details open>
            <summary>{t("組裝模型")}</summary>
            {sourceList(
              sources.filter(
                (source) =>
                  source.source === "workspace" &&
                  source.assetId !== assetId &&
                  source.name.startsWith("ASSEMBLY-"),
              ),
            )}
          </details>
          {(["robot", "fab_static"] as const).map((purpose) => {
            const items = sources.filter(
              (source) =>
                source.source === "library" &&
                (source.assetType ?? "robot") === purpose,
            );
            return (
              <details open key={purpose} data-testid={"catalog-" + purpose}>
                <summary>
                  {purpose === "robot"
                    ? "Robot Library"
                    : libraryPurpose("fab")}
                </summary>
                {libraryLoading ? (
                  <small role="status">{t("載入中…")}</small>
                ) : !items.length ? (
                  <small>{t("沒有匹配的模型")}</small>
                ) : null}
                {Array.from(
                  new Set(
                    items.map(
                      (source) => source.categoryId ?? source.category ?? "",
                    ),
                  ),
                ).map((categoryKey) => {
                  const group = items.filter(
                    (source) =>
                      (source.categoryId ?? source.category ?? "") ===
                      categoryKey,
                  );
                  return (
                    <details
                      open
                      key={categoryKey}
                      className="stage-source-category"
                    >
                      <summary>{group[0].category ?? t("未分類")}</summary>
                      {Array.from(
                        new Set(
                          group.map(
                            (source) => source.vendorId ?? source.vendor ?? "",
                          ),
                        ),
                      ).map((vendorKey) => {
                        const sameVendor = group.filter(
                          (source) =>
                            (source.vendorId ?? source.vendor ?? "") ===
                            vendorKey,
                        );
                        return (
                          <details
                            open
                            key={vendorKey}
                            className="stage-source-vendor"
                          >
                            <summary>
                              {sameVendor[0].vendor ?? t("未知")}
                            </summary>
                            {sourceList(sameVendor)}
                          </details>
                        );
                      })}
                    </details>
                  );
                })}
              </details>
            );
          })}
        </aside>
        <div className="stage-view-column">
          {sourcePreview && !leftCollapsed && (
            <StageCatalogPreview
              key={
                sourcePreview.source +
                sourcePreview.assetId +
                sourcePreview.revision
              }
              source={sourcePreview}
              anchor={sourceAnchor.current}
              teamId={teamId}
              expectedTeamId={expectedTeamId}
              close={() => setSourcePreview(undefined)}
              disabled={!!addReason}
              disabledReason={addReason}
              add={() => void add(sourcePreview)}
            />
          )}
          <div className="stage-editor-toolbar">
            <button
              type="button"
              aria-label={t("選擇 / 環視")}
              aria-pressed={!measure && pointerTool === "select"}
              onClick={() => {
                setPointerTool("select");
                setMeasure(false);
                interact(false);
              }}
            >
              <MousePointer2 size={18} />
            </button>
            <button
              type="button"
              aria-label={t("\u79fb\u52d5")}
              title={t("\u79fb\u52d5")}
              aria-pressed={!measure && pointerTool === "move"}
              onClick={() => {
                setPointerTool("move");
                setMeasure(false);
                interact(false);
              }}
            >
              <Move size={18} />
            </button>
            <button
              type="button"
              aria-label={t("\u65cb\u8f49")}
              title={t("\u65cb\u8f49")}
              aria-pressed={!measure && pointerTool === "rotate"}
              onClick={() => {
                setPointerTool("rotate");
                setMeasure(false);
                interact(false);
              }}
            >
              <Rotate3D size={18} />
            </button>
            <GuidedButton
              type="button"
              aria-label={t("復原")}
              title={t("復原")}
              disabled={!canUndo}
              reason={historyReason || guidance("undoEmpty")}
              onClick={() => moveHistory("undo")}
            >
              <Undo2 size={18} />
            </GuidedButton>
            <GuidedButton
              type="button"
              aria-label={t("重做")}
              title={t("重做")}
              disabled={!canRedo}
              reason={historyReason || guidance("redoEmpty")}
              onClick={() => moveHistory("redo")}
            >
              <Redo2 size={18} />
            </GuidedButton>

            <GuidedButton
              type="button"
              disabled={!!previewDraft || saving || waiting || !current}
              reason={frameReason}
              aria-pressed={measure}
              onClick={() => {
                setMeasure(!measure);
                setPointerTool("select");
                interact(false);
                if (!measure && current?.approximate) requestExact(current);
              }}
            >
              <Ruler size={18} />
              {t("量測")}
            </GuidedButton>
          </div>
          <div className="stage-view-surface">
            <div
              className="stage-view-cube"
              role="group"
              aria-label={t("\u5207\u63db\u8996\u89d2")}
            >
              {(["top", "front", "right"] as const).map((id) => (
                <GuidedButton
                  key={id}
                  className={"cube-face cube-" + id}
                  type="button"
                  disabled={saving}
                  reason={waitReason}
                  aria-pressed={view === id}
                  title={t(orthographicViews.find(([key]) => key === id)![1])}
                  aria-label={t(
                    orthographicViews.find(([key]) => key === id)![1],
                  )}
                  onClick={() => {
                    setView(id);
                    setCamera(undefined);
                    interact();
                  }}
                >
                  {id === "top" ? "Z" : id === "front" ? "Y" : "X"}
                </GuidedButton>
              ))}
            </div>

            <div
              ref={canvas}
              className="stage-assembly-canvas"
              aria-busy={waiting}
              data-frame={current?.frameSeq}
              onContextMenu={(event) => event.preventDefault()}
              onDragStart={(event) => event.preventDefault()}
              onPointerDown={startPointer}
              onPointerMove={movePointer}
              onPointerUp={endPointer}
              onPointerCancel={() => {
                cancelVisualRaf();
                drag.current = undefined;
                setVisualMove(undefined);
                pointerStart.current = undefined;
                cancelClick.current = true;
              }}
              onLostPointerCapture={() => {
                if (drag.current) {
                  cancelVisualRaf();
                  drag.current = undefined;
                  setVisualMove(undefined);
                }
              }}
              onClick={(event) => {
                if (
                  !!previewDraft ||
                  cancelClick.current ||
                  measure ||
                  event.detail === 0 ||
                  event.shiftKey ||
                  event.altKey ||
                  event.metaKey ||
                  event.ctrlKey
                )
                  return;
                const start = pointerStart.current;
                pointerStart.current = undefined;
                if (
                  !start ||
                  Math.hypot(
                    event.clientX - start[0],
                    event.clientY - start[1],
                  ) > 5
                )
                  return;
                const point = imagePoint(
                  event.currentTarget,
                  event.clientX,
                  event.clientY,
                );
                if (point) precise(point, false);
              }}
            >
              {!rows.length && !opening && (
                <div className="stage-editor-empty">
                  <strong>{t("加入第一個模型")}</strong>
                  <p>{t("從已有模型選擇，或匯入一個新模型。")}</p>
                  <div>
                    <button
                      type="button"
                      className="primary"
                      onClick={() => {
                        setLeftCollapsed(false);
                        requestAnimationFrame(() =>
                          document
                            .querySelector<HTMLInputElement>(
                              ".stage-left-tools input",
                            )
                            ?.focus(),
                        );
                      }}
                    >
                      {t("選擇模型")}
                    </button>
                    <button type="button" onClick={() => setImportOpen(true)}>
                      {t("匯入模型")}
                    </button>
                  </div>
                </div>
              )}
              {[
                ...(current
                  ? [
                      {
                        frame: current,
                        motion: previewMotion,
                        ready: undefined,
                      },
                    ]
                  : []),
                ...(staged
                  ? [
                      {
                        frame: staged.frame,
                        ready: staged.ready,
                        motion: undefined,
                      },
                    ]
                  : []),
              ].map((visual) => (
                <StudioFrameVisual
                  key={visual.frame.frameSeq}
                  {...visual}
                  highlight={!!visual.frame.layer}
                />
              ))}
              {(waiting || saving || opening || adding) && (
                <small role="status" className="stage-render-wait">
                  <RobotRunner compact />
                  {t(saving || adding ? "處理中" : "載入中…")}
                </small>
              )}
              {precisionNotice && (
                <small className="stage-approximate" role="status">
                  {t("已切換至精確顯示，請重新點選。")}
                </small>
              )}
              {current?.approximate && (
                <small className="stage-approximate" role="status">
                  {t("已簡化互動顯示（原始模型未變更）")}
                  <span>
                    {t(
                      "點選畫布或量測以切換精確顯示；也可從場景清單選取模型。",
                    )}
                  </span>
                </small>
              )}
              {current && measure && (
                <button
                  type="button"
                  className="stage-assembly-hit"
                  aria-label={t("量測")}
                  onClick={(event) => {
                    if (waiting) return;
                    const surface = canvas.current;
                    const point =
                      surface &&
                      imagePoint(surface, event.clientX, event.clientY);
                    if (!point) return;
                    precise(point, true);
                  }}
                />
              )}
              {points.length === 2 &&
                overlayRect &&
                current?.intent === intent && (
                  <svg
                    className="stage-assembly-line"
                    style={{ ...overlayRect, right: "auto", bottom: "auto" }}
                    aria-hidden="true"
                    viewBox="0 0 100 100"
                    preserveAspectRatio="none"
                  >
                    <line
                      x1={points[0][0] * 100}
                      y1={points[0][1] * 100}
                      x2={points[1][0] * 100}
                      y2={points[1][1] * 100}
                    />
                  </svg>
                )}
              {distance !== undefined &&
                points.length === 2 &&
                overlayRect &&
                current?.intent === intent && (
                  <output
                    style={{
                      left:
                        overlayRect.left +
                        ((points[0][0] + points[1][0]) * overlayRect.width) / 2,
                      top:
                        overlayRect.top +
                        ((points[0][1] + points[1][1]) * overlayRect.height) /
                          2,
                    }}
                  >
                    {distance.toFixed(2)} mm
                  </output>
                )}
            </div>
            <button
              type="button"
              className="stage-fold stage-fold-left"
              aria-label={t(
                leftCollapsed
                  ? "\u5c55\u958b\u5834\u666f\u8207\u6a21\u578b\u5eab"
                  : "\u6536\u8d77\u5834\u666f\u8207\u6a21\u578b\u5eab",
              )}
              onClick={() => {
                if (!leftCollapsed) setSourcePreview(undefined);
                setLeftCollapsed(!leftCollapsed);
              }}
            >
              {leftCollapsed ? (
                <ChevronRight size={16} />
              ) : (
                <ChevronLeft size={16} />
              )}
            </button>
            <button
              type="button"
              className="stage-fold stage-fold-right"
              aria-label={t(
                rightCollapsed
                  ? "\u5c55\u958b\u5c6c\u6027\u6b04"
                  : "\u6536\u8d77\u5c6c\u6027\u6b04",
              )}
              onClick={() => setRightCollapsed(!rightCollapsed)}
            >
              {rightCollapsed ? (
                <ChevronLeft size={16} />
              ) : (
                <ChevronRight size={16} />
              )}
            </button>
            <div
              className="stage-zoom"
              role="group"
              aria-label={t("\u756b\u5e03\u7e2e\u653e")}
            >
              <GuidedButton
                type="button"
                aria-label={t("\u7e2e\u5c0f")}
                disabled={!current?.camera || waiting || saving}
                reason={frameReason}
                onClick={() => {
                  if (current?.camera) {
                    setCamera({
                      ...current.camera,
                      span: Math.min(10000000, current.camera.span * 1.13),
                    });
                    interact();
                  }
                }}
              >
                <Minus size={16} />
              </GuidedButton>
              <GuidedButton
                type="button"
                aria-label={t("\u9084\u539f 100%")}
                title={t("\u9084\u539f 100%")}
                disabled={!current?.camera || waiting || saving}
                reason={frameReason}
                onClick={() => {
                  setCamera(undefined);
                  interact();
                }}
              >
                100%
              </GuidedButton>
              <GuidedButton
                type="button"
                aria-label={t("\u653e\u5927")}
                disabled={!current?.camera || waiting || saving}
                reason={frameReason}
                onClick={() => {
                  if (current?.camera) {
                    setCamera({
                      ...current.camera,
                      span: Math.max(0.01, current.camera.span / 1.13),
                    });
                    interact();
                  }
                }}
              >
                <Plus size={16} />
              </GuidedButton>
            </div>
            <div className="stage-view-picker">
              {viewPickerOpen && (
                <div
                  id="stage-view-options"
                  className="stage-view-options"
                  role="group"
                  aria-label={t("切換視角")}
                >
                  {previewViews.map(([id, label]) => (
                    <GuidedButton
                      key={id}
                      type="button"
                      disabled={saving}
                      reason={waitReason}
                      data-view={id}
                      aria-pressed={view === id}
                      onClick={() => {
                        setView(id);
                        setCamera(undefined);
                        interact();
                      }}
                    >
                      <span
                        className="stage-view-option-axis"
                        aria-hidden="true"
                      >
                        {
                          {
                            iso: "ISO",
                            front: "F",
                            back: "B",
                            left: "←",
                            right: "→",
                            top: "↑",
                            bottom: "↓",
                          }[id]
                        }
                      </span>
                      {t(label)}
                    </GuidedButton>
                  ))}
                </div>
              )}
              <button
                type="button"
                className="stage-view-toggle"
                data-testid="view-picker-toggle"
                aria-label={t("切換視角")}
                title={
                  t("切換視角") +
                  " · " +
                  t(previewViews.find(([id]) => id === view)![1])
                }
                aria-expanded={viewPickerOpen}
                aria-controls={
                  viewPickerOpen ? "stage-view-options" : undefined
                }
                onClick={() => setViewPickerOpen((previous) => !previous)}
              >
                <Compass size={20} aria-hidden="true" />
                <span>
                  {
                    {
                      iso: "ISO",
                      front: "F",
                      back: "B",
                      left: "←",
                      right: "→",
                      top: "↑",
                      bottom: "↓",
                    }[view]
                  }
                </span>
              </button>
            </div>
          </div>
          <div className="stage-editor-help">
            {t("左鍵選擇／旋轉")} · {t("右鍵／Shift + 左鍵平移")} ·{" "}
            {t("滾輪縮放")}
          </div>
        </div>
        <aside
          className="stage-editor-drawer stage-right"
          hidden={rightCollapsed}
        >
          <h3>
            <SlidersHorizontal size={17} />
            {t("\u6a21\u578b\u5c6c\u6027")}
          </h3>
          {!active && (
            <div className="stage-drawer-empty">
              <MousePointer2 size={25} />
              <p>{t("選擇場景中的模型")}</p>
              <small>{t("檢視並調整屬性")}</small>
            </div>
          )}
          {active && (
            <div className="stage-property-model">
              <span className="stage-property-icon">
                <Boxes size={24} />
              </span>
              <div>
                <strong>{active.name}</strong>
                {profile && <small>{profile.format.toUpperCase()}</small>}
              </div>
            </div>
          )}
          {active && profile && (
            <>
              {mode !== "model" && (
                <MountPanel
                  targets={mountTargets}
                  current={
                    active.parentId && active.linkId && mountedTarget
                      ? {
                          parentId: active.parentId,
                          linkId: active.linkId,
                          name: mountedTarget.name || "—",
                        }
                      : undefined
                  }
                  draft={previewDraft}
                  start={beginMount}
                  update={(next) => {
                    interact();
                    setMountDraft(next);
                  }}
                  cancel={() => {
                    interact();
                    setMountDraft(undefined);
                  }}
                  confirm={confirmMount}
                  detach={detachMount}
                  blocked={
                    saving ||
                    adding ||
                    opening ||
                    (!previewDraft && (!mountReady || !current?.camera))
                  }
                  ready={
                    !!mountReady &&
                    !!previewDraft &&
                    validDraft(previewDraft, mountTargets)
                  }
                  loading={waiting}
                  failed={!!issue}
                  retry={() => {
                    setIssue(undefined);
                    setRetryGeneration((v) => v + 1);
                  }}
                  canDetach={canDetach}
                  detachReason={
                    worldPose && !canDetach
                      ? t("目前位置超出場景座標範圍，無法保持原位解除安裝。")
                      : undefined
                  }
                  occupied={
                    !!previewDraft &&
                    rows.some(
                      (r) =>
                        r.id !== selected &&
                        r.parentId === previewDraft.parentId &&
                        r.linkId === previewDraft.linkId,
                    )
                  }
                />
              )}
            </>
          )}
          {active &&
            mode !== "model" &&
            (["positionMm", "rotationDeg"] as const).map((key) => (
              <fieldset
                className="stage-axis-fieldset"
                key={key}
                disabled={!!previewDraft || saving || adding}
              >
                <legend>
                  {key === "positionMm" ? t("位置 · mm") : t("旋轉")}
                </legend>
                {active[key].map((value, i) => (
                  <label key={i}>
                    {"XYZ"[i]}{" "}
                    <input
                      type="number"
                      min={key === "positionMm" ? -100000 : -360}
                      max={key === "positionMm" ? 100000 : 360}
                      step="any"
                      value={value}
                      onFocus={() => {
                        fieldGesture.current = randomRequestId();
                      }}
                      onBlur={() => {
                        fieldGesture.current = undefined;
                      }}
                      onChange={(event) => {
                        const n = event.target.valueAsNumber,
                          max = key === "positionMm" ? 100000 : 360;
                        if (Math.abs(n) <= max)
                          transform(key, i, n, fieldGesture.current);
                      }}
                    />
                  </label>
                ))}
              </fieldset>
            ))}
          {active && profile && (
            <>
              {saving && (
                <p className="stage-editor-guidance" role="status">
                  {waitReason}
                </p>
              )}
              {canResizeInstance && profile.dimensions_mm.length === 3 && (
                <div className="stage-dimension-panel">
                  <AxisInputs
                    disabled={!!previewDraft || saving || adding}
                    title={t("尺寸")}
                    control={
                      <LengthUnitSelect
                        label={t("尺寸")}
                        unit={dimensionUnit}
                        change={setDimensionUnit}
                      />
                    }
                    values={(active.dimensionsMm ?? profile.dimensions_mm).map(
                      (value) => fromMillimetres(value, dimensionUnit),
                    )}
                    precision={6}
                    change={(value, index) => {
                      const base = active.dimensionsMm ?? profile.dimensions_mm;
                      const next = replaceDimension(
                        base,
                        index,
                        value[index],
                        dimensionUnit,
                        uniform || profile.format !== "glb",
                      );
                      if (
                        next.some(
                          (v) => !Number.isFinite(v) || v <= 0.01 || v > 100000,
                        )
                      )
                        return;
                      updatePose((row) => ({
                        ...row,
                        dimensionsMm: next as Vec,
                      }));
                    }}
                  />
                  <label
                    className="stage-uniform"
                    title={
                      profile.format !== "glb"
                        ? guidance("uniform")
                        : saving
                          ? waitReason
                          : undefined
                    }
                  >
                    <input
                      type="checkbox"
                      checked={uniform || profile.format !== "glb"}
                      disabled={profile.format !== "glb" || saving || adding}
                      onChange={(e) => setUniform(e.target.checked)}
                    />
                    {t(
                      profile.controls.length
                        ? "等比縮放（保留關節比例）"
                        : "等比縮放",
                    )}
                  </label>
                  {profile.format !== "glb" && (
                    <small>{guidance("uniform")}</small>
                  )}
                </div>
              )}
              {mode !== "model" && profile.format === "glb" && (
                <div className="surface-cut-trigger">
                  <GuidedButton
                    type="button"
                    disabled={
                      !!previewDraft ||
                      !surfaceCutEnabled ||
                      !onOpenModel ||
                      active.source !== "workspace" ||
                      !!active.pin ||
                      profile.kind !== "single" ||
                      !profile.editable ||
                      profile.locked ||
                      saving ||
                      waiting ||
                      adding ||
                      opening
                    }
                    reason={assemblyCutReason}
                    onClick={() => onOpenModel?.(active.assetId)}
                  >
                    <BoxSelect size={17} />
                    {t("移除表面")}
                  </GuidedButton>
                  <small>
                    {assemblyCutReason ||
                      t("在單一模型編輯器中裁切，避免更改組裝引用。")}
                  </small>
                </div>
              )}
              {cutCandidate && active.assetId === opened?.id && (
                <div className="surface-cut-trigger">
                  <GuidedButton
                    type="button"
                    disabled={
                      !cutBounds ||
                      cutDirty ||
                      saving ||
                      opening ||
                      waiting ||
                      adding ||
                      cutOpen
                    }
                    reason={standaloneCutReason}
                    onClick={() => {
                      if (!cutDirty && cutBounds) setCutOpen(true);
                    }}
                  >
                    <BoxSelect size={17} />
                    {t("移除表面")}
                  </GuidedButton>
                  {!surfaceCutEnabled || !cutEligible ? (
                    <small>{standaloneCutReason}</small>
                  ) : cutDirty ? (
                    <small>{t("先儲存目前的修改，再移除表面。")}</small>
                  ) : cutGate?.key !== cutKey ? (
                    <small role="status">{t("載入中…")}</small>
                  ) : !cutBounds ? (
                    <>
                      <small role="status">{standaloneCutReason}</small>
                      {cutGate.retryable && (
                        <GuidedButton
                          type="button"
                          disabled={saving || waiting}
                          reason={waitReason}
                          onClick={() => setCutGate(undefined)}
                        >
                          {t("重試")}
                        </GuidedButton>
                      )}
                    </>
                  ) : null}
                </div>
              )}
              {profile.controls.length > 0 && (
                <fieldset disabled={!!previewDraft || saving || adding}>
                  <legend>{t("關節控制")}</legend>
                  {profile.controls.map((control) => (
                    <JointControl
                      key={active.id + ":" + control.name}
                      control={control}
                      value={active.joints[control.name] ?? control.default}
                      commit={(value) => {
                        if (
                          Number.isFinite(value) &&
                          value >= control.lower &&
                          value <= control.upper
                        )
                          updatePose((row) => ({
                            ...row,
                            joints: { ...row.joints, [control.name]: value },
                          }));
                      }}
                    />
                  ))}
                </fieldset>
              )}
            </>
          )}
        </aside>
      </div>

      {cutOpen && cutBounds && opened && (
        <SurfaceCutDialog
          assetId={opened.id}
          revision={opened.revision}
          name={opened.name}
          teamId={teamId}
          expectedTeamId={expectedTeamId}
          onBusy={setCutBusy}
          close={() => {
            setCutOpen(false);
            setCutBusy(false);
          }}
          onSaved={() => {
            onGuard?.(false, false);
            onSaved();
          }}
        />
      )}
      {importOpen && (
        <ImportModelDialog
          intoScene
          hideFilename
          upload={importIntoScene}
          close={() => setImportOpen(false)}
        />
      )}
      {pictures && (
        <Modal
          title={t("多視角預覽")}
          className="asset-six-modal"
          close={() => {
            pictureSnapshot.current = undefined;
            setPictures(undefined);
          }}
        >
          {picturesApproximate && (
            <p role="status">{t("已簡化互動顯示（原始模型未變更）")}</p>
          )}
          <SixViewGallery
            allowOverview={false}
            name={name}
            source={(view) => png(pictures[view])}
            detailSource={fullscreenDetail}
            availableViews={previewViews.map(([id]) => id)}
          />
        </Modal>
      )}
    </section>
  );
}
