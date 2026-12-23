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
} from "lucide-react";
import { newSceneHistory, sceneHistoryReducer } from "./scene-history";
import { LatestFrameQueue } from "./latest-frame-queue";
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
import { modelNameSuffix } from "../../shared/model-names";
import { sha256 } from "../generation/media-v23";
import { isDrag, rotatePart, translate } from "./handles";
import { JointControl } from "./JointControl";
import { AxisInputs } from "./AxisInputs";
import type {
  AssetSummary,
  AssetList,
  AccessContext,
} from "../../shared/request";
import { WorkspaceScopeControl } from "../../shared/WorkspaceScopeControl";
import { nameSuffix } from "../generation/media-v23";
import type { Control } from "../../shared/types";
import { useEffect, useMemo, useRef, useState, useReducer } from "react";
import { t } from "../../i18n/locale";
import { Modal } from "../../shared/components";
import { SixViewGallery, type OrthoView } from "../../shared/SixViewGallery";
import { QueueRequestError, postWorkshop } from "../../shared/stage-http";
import { orthographicViews } from "../../shared/workshop-flow";
import { QueueIssue } from "../generation/QueuePreview";
import { StudioFrameVisual } from "./StudioFrameVisual";
import { ProtectedThumbnail } from "../../shared/ProtectedThumbnail";
import { SurfaceCutDialog } from "./SurfaceCutDialog";
import { cutCapability, type CutBounds } from "./surface-cut";
import "./stage-assembly.css";

type Vec = [number, number, number];
type Point = [number, number];
type Source = {
  assetId: string;
  name: string;
  source: "workspace" | "library";
  revision: number;
  vendor?: string;
  category?: string;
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
  format: string;
  links: string[];
  controls: Control[];
  jointPreset: Record<string, number>;
};
type Camera = { span: number; center: Vec; azimuth: number; elevation: number };
type Frame = {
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
};
type StageView = "iso" | OrthoView;
type Manifest = { schemaVersion: number; instances: Instance[] };
type DisplayFrame = Frame & {
  image: string;
  camera?: Camera;
  manifest: Manifest;
  view: StageView;
  ratio?: number;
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
  const box = image.getBoundingClientRect();
  const scale = Math.min(
    box.width / image.naturalWidth,
    box.height / image.naturalHeight,
  );
  if (!scale) return;
  const width = image.naturalWidth * scale,
    height = image.naturalHeight * scale;
  return {
    width,
    height,
    left: box.left + (box.width - width) / 2,
    top: box.top + (box.height - height) / 2,
  };
}
function imagePoint(
  surface: HTMLDivElement,
  x: number,
  y: number,
): Point | undefined {
  const rect = visibleImage(surface);
  if (!rect) return;
  const px = (x - rect.left) / rect.width,
    py = (y - rect.top) / rect.height;
  if (px < 0 || py < 0 || px > 1 || py > 1) return;
  return [px, py];
}
function unitAxis(value: unknown): value is Vec {
  return (
    Array.isArray(value) &&
    value.length === 3 &&
    value.every((n) => typeof n === "number" && Number.isFinite(n)) &&
    Math.abs(Math.hypot(...value) - 1) < 0.01
  );
}
function dragBasis(frame: DisplayFrame, row: Instance) {
  const right = row.parentId === null ? frame.right : frame.localRight;
  const up = row.parentId === null ? frame.up : frame.localUp;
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
    span <= 0 ||
    span > 1000000 ||
    !Array.isArray(center) ||
    center.length !== 3 ||
    !center.every(
      (value) =>
        typeof value === "number" &&
        Number.isFinite(value) &&
        Math.abs(value) <= 100000,
    ) ||
    typeof azimuth !== "number" ||
    !Number.isFinite(azimuth) ||
    Math.abs(azimuth) > 360 ||
    typeof elevation !== "number" ||
    !Number.isFinite(elevation) ||
    Math.abs(elevation) > 90
  )
    return;
  return {
    span,
    center,
    azimuth,
    elevation: Math.max(-89.99, Math.min(89.99, elevation)),
  };
}
export function StageAssemblyEditor({
  back,
  onSaved,
  teamId,
  workspaceContext,
  assetId,
  mode = "new",
  surfaceCutEnabled = false,
  onGuard,
}: {
  back: () => void;
  onSaved: () => void;
  teamId?: string;
  workspaceContext?: AccessContext;
  assetId?: string;
  mode?: "new" | "model" | "assembly";
  surfaceCutEnabled?: boolean;
  onGuard?: (dirty: boolean, busy: boolean) => void;
}) {
  const [opened, setOpened] = useState<AssetSummary>();
  const [opening, setOpening] = useState(Boolean(assetId));
  const [initialSignature, setInitialSignature] = useState("");
  const [initialName, setInitialName] = useState("");
  const [sources, setSources] = useState<Source[]>([]);
  const [sourcePreview, setSourcePreview] = useState<Source>();
  const [leftCollapsed, setLeftCollapsed] = useState(false);
  const [rightCollapsed, setRightCollapsed] = useState(false);
  const [sourceSearch, setSourceSearch] = useState("");
  const [dimensionUnit, setDimensionUnit] = useState<LengthUnit>("mm");
  const [uniform, setUniform] = useState(true);
  const [importOpen, setImportOpen] = useState(false);
  const importAttempt = useRef<{ file: File; signature: string; id: string }>();
  const importRequest = useRef<AbortController>();
  const [sourcePages, setSourcePages] = useState({
    single: 1,
    assembly: 1,
    library: 1,
  });
  const [sourceMore, setSourceMore] = useState({
    single: true,
    assembly: true,
    library: true,
  });
  const moreRequest = useRef<AbortController>();
  async function loadMore(scope: "single" | "assembly" | "library") {
    if (moreRequest.current) return;
    const c = new AbortController();
    moreRequest.current = c;
    try {
      const next = sourcePages[scope] + 1;
      const data = await postWorkshop<AssetList>(
        "asset/list",
        { scope, page: next, pageSize: 9 },
        { teamId, signal: c.signal },
      );
      if (c.signal.aborted) return;
      setSourcePages((prev) => ({ ...prev, [scope]: next }));
      setSourceMore((prev) => ({ ...prev, [scope]: next * 9 < data.total }));
      setSources((prev) =>
        Array.from(
          new Map(
            [
              ...prev,
              ...data.items.map((item) => ({
                assetId: item.id,
                name: item.name,
                revision: item.revision,
                vendor: data.vendors?.find((v) => v.id === item.vendorId)
                  ?.displayName,
                category: data.categories?.find((v) => v.id === item.categoryId)
                  ?.displayName,
                source: (scope === "library"
                  ? "library"
                  : "workspace") as Source["source"],
              })),
            ].map((item) => [item.source + item.assetId, item]),
          ).values(),
        ),
      );
    } catch (error) {
      if (!c.signal.aborted) setSourceIssue(issueFor(error));
    } finally {
      if (moreRequest.current === c) moreRequest.current = undefined;
    }
  }
  const [profiles, setProfiles] = useState<Record<string, Profile>>({});
  const [mount, setMount] = useState("");
  const [adding, setAdding] = useState(false);
  const addRequest = useRef<AbortController>();
  const [history, dispatchHistory] = useReducer(
    sceneHistoryReducer<Instance>,
    newSceneHistory<Instance>(),
  );
  const rows = history.present;
  const fieldGesture = useRef<string>();
  function setRows(
    update: (current: Instance[]) => Instance[],
    group?: string,
  ) {
    dispatchHistory({ type: "edit", update, group });
  }
  const [selected, select] = useState("");
  const [view, setView] = useState<"iso" | OrthoView>("iso");
  const [camera, setCamera] = useState<Camera>();
  const canvas = useRef<HTMLDivElement>(null);
  const pickRequest = useRef<AbortController>();
  const pointerStart = useRef<Point>();
  const drag = useRef<Drag>();
  const cancelClick = useRef(false);
  const [points, setPoints] = useState<Point[]>([]);
  const [measure, setMeasure] = useState(false);
  const [distance, setDistance] = useState<number>();
  const [current, display] = useState<DisplayFrame>();
  const [name, setName] = useState("");
  const [pictures, setPictures] = useState<Record<OrthoView, string>>();
  const [picturesApproximate, setPicturesApproximate] = useState(false);
  const [issue, setIssue] = useState<QueueRequestError>();
  const [sourceIssue, setSourceIssue] = useState<QueueRequestError>();
  const [waiting, setWaiting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [cutOpen, setCutOpen] = useState(false);
  const [cutBusy, setCutBusy] = useState(false);
  const [cutGate, setCutGate] = useState<{ key: string; bounds?: CutBounds }>();
  const action = useRef<AbortController>();
  const sequence = useRef(0);
  const frameQueue = useRef(new LatestFrameQueue());
  const attempt = useRef<{ id: string; signature: string }>();
  const manifest = useMemo<Manifest>(
    () => ({ schemaVersion: 1, instances: rows }),
    [rows],
  );
  const sourceProfile = (
    data: AssetSummary,
    source: Source["source"],
  ): Profile => ({
    assetId: data.id,
    source,
    dimensions_mm: (data.dimensionsMm ?? []) as Vec,
    revision: data.revision,
    locked: data.locked,
    format: data.format,
    links: data.links ?? [],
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
        view: requestedView === "iso" ? "orbit" : requestedView,
        frameSeq: seq,
        selected: selectedId || undefined,
        points: pts,
        interactive: pts.length === 0,
        azimuth: cam?.azimuth ?? 45,
        elevation: cam?.elevation ?? 30,
        spanMm: cam?.span,
        centerMm: cam?.center,
      },
      { teamId, signal, timeout: 45000 },
    );
    return {
      ...data,
      image: data.imageBase64,
      background: data.backgroundBase64,
      layer: data.layerBase64,
      distance: data.distanceMm,
      span: data.spanMm,
      center: data.centerMm,
      azimuth: data.azimuth ?? cam?.azimuth ?? 45,
      elevation: data.elevation ?? cam?.elevation ?? 30,
    };
  }
  useEffect(() => {
    const controller = new AbortController();
    const signal = controller.signal;
    const load = async (scope: "single" | "assembly" | "library") => {
      const page = 1;
      const data = await postWorkshop<AssetList>(
        "asset/list",
        { scope, page, pageSize: 9 },
        { teamId, signal },
      );
      if (!signal.aborted)
        setSourceMore((prev) => ({ ...prev, [scope]: data.total > 9 }));
      return data.items.map((item) => ({
        assetId: item.id,
        name: item.name,
        revision: item.revision,
        vendor: data.vendors?.find((v) => v.id === item.vendorId)?.displayName,
        category: data.categories?.find((v) => v.id === item.categoryId)
          ?.displayName,
        source: (scope === "library"
          ? "library"
          : "workspace") as Source["source"],
      }));
    };
    void Promise.allSettled([
      load("single"),
      load("assembly"),
      load("library"),
    ]).then((results) => {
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
    });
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
      }>("editor/open", { assetId }, { teamId, signal })
        .then((data) => {
          if (signal.aborted) return;
          if (!data.editable) throw Error("This model cannot be edited.");
          const details = new Map(
            data.sources.map((source) => [source.id, source]),
          );
          details.set(data.asset.id, data.asset);
          const loaded: Instance[] = data.scene.instances.map((row, index) => {
            const detail =
              data.sources[index]?.id === row.assetId &&
              data.sources[index]?.revision === row.assetRevision
                ? data.sources[index]
                : (data.sources.find(
                    (source) =>
                      source.id === row.assetId &&
                      source.revision === row.assetRevision,
                  ) ?? (row.pin ? undefined : details.get(row.assetId)));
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
              sourceProfile(
                (data.sources[index]?.id === row.assetId &&
                data.sources[index]?.revision === row.assetRevision
                  ? data.sources[index]
                  : data.sources.find(
                      (source) =>
                        source.id === row.assetId &&
                        source.revision === row.assetRevision,
                    )) ?? details.get(row.assetId)!,
                row.source,
              ),
            ]),
          );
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
  }, [assetId, teamId, mode]);
  useEffect(() => {
    onGuard?.(
      cutOpen ||
        ((rows.length > 0 || Boolean(initialSignature)) &&
          (JSON.stringify(rows) !== initialSignature || name !== initialName)),
      saving || opening || cutBusy,
    );
    return () => onGuard?.(false, false);
  }, [
    rows,
    name,
    initialSignature,
    initialName,
    saving,
    opening,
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
  useEffect(() => {
    const ctrl = new AbortController(),
      signal = ctrl.signal;
    setDistance(undefined);
    if (!rows.length) {
      display(undefined);
      setWaiting(false);
      return;
    }
    if (points.length === 1) {
      setWaiting(false);
      return;
    }
    const frameSeq = ++sequence.current;
    setWaiting(true);
    const timer = setTimeout(() => {
      frameQueue.current.enqueue(async (requestSignal) => {
        if (signal.aborted || requestSignal.aborted) return;
        await requestFrame(
          manifest,
          selected,
          view,
          frameSeq,
          points,
          camera,
          requestSignal,
        )
          .then(async (data) => {
            if (signal.aborted || data.frameSeq !== frameSeq) return;
            if (points.length === 2) {
              if (
                typeof data.distance === "number" &&
                Number.isFinite(data.distance) &&
                data.distance >= 0
              )
                setDistance(data.distance);
              else
                throw new QueueRequestError(
                  "Measurement is unavailable.",
                  "error",
                );
              return;
            }
            if (!validImage(data.image))
              throw new QueueRequestError("Invalid preview response.", "error");
            const frame: DisplayFrame = {
              frameSeq,
              approximate: data.approximate === true,
              originalTriangles: data.originalTriangles,
              renderedTriangles: data.renderedTriangles,
              manifest,
              view,
              image: data.image,
              selected: data.selected,
              right: unitAxis(data.right) ? data.right : undefined,
              up: unitAxis(data.up) ? data.up : undefined,
              localRight: unitAxis(data.localRight)
                ? data.localRight
                : undefined,
              localUp: unitAxis(data.localUp) ? data.localUp : undefined,
              camera: cameraReceipt(data),
            };
            if (validImage(data.layer) && validImage(data.background)) {
              frame.layer = data.layer;
              frame.background = data.background;
            }
            const decoded = await Promise.all(
              [frame.image, frame.layer, frame.background]
                .filter((value): value is string => Boolean(value))
                .map(async (value) => {
                  const img = new Image();
                  img.src = png(value);
                  await img.decode();
                  return img;
                }),
            );
            const composite = decoded[0];
            if (composite.naturalWidth && composite.naturalHeight)
              frame.ratio = composite.naturalWidth / composite.naturalHeight;
            if (!signal.aborted) display(frame);
          })
          .catch((error) => {
            if (!signal.aborted) setIssue(issueFor(error));
          })
          .finally(() => {
            if (!signal.aborted) setWaiting(false);
          });
      });
    }, 100);
    return () => {
      ctrl.abort(); // ignore an obsolete response, not the server's active render
      clearTimeout(timer);
      frameQueue.current.clearPending();
    };
  }, [manifest, rows.length, selected, points, view, camera, opened, teamId]);
  useEffect(() => {
    const surface = canvas.current;
    const receipt = current?.camera;
    if (!surface || !receipt || measure || saving || waiting) return;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    let steps = 0;
    function zoom(event: WheelEvent) {
      if (
        drag.current ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        !Number.isFinite(event.deltaY) ||
        event.deltaY === 0 ||
        !receipt
      )
        return;
      if (event.cancelable) event.preventDefault();
      steps = Math.min(12, Math.max(-12, steps + Math.sign(event.deltaY)));
      clearTimeout(timeout);
      timeout = setTimeout(() => {
        if (!steps) return;
        const span = Math.max(
          0.1,
          Math.min(1_000_000, receipt.span * 1.13 ** steps),
        );
        if (span !== receipt.span) {
          pickRequest.current?.abort();
          setCamera({ ...receipt, span });
        }
        steps = 0;
      }, 150);
    }
    surface.addEventListener("wheel", zoom, { passive: false });
    return () => {
      surface.removeEventListener("wheel", zoom);
      clearTimeout(timeout);
    };
  }, [current, measure, saving, waiting]);
  function interact() {
    pickRequest.current?.abort();
    setPoints((previous) => (previous.length ? [] : previous));
    setDistance(undefined);
    setIssue(undefined);
  }
  function startPointer(event: React.PointerEvent<HTMLDivElement>) {
    const selectedRow = rows.find((row) => row.id === selected);
    cancelClick.current = false;
    pointerStart.current =
      event.button === 0 ? [event.clientX, event.clientY] : undefined;
    if (
      ![0, 2].includes(event.button) ||
      measure ||
      waiting ||
      saving ||
      drag.current ||
      !current?.camera ||
      current.manifest !== manifest ||
      current.view !== view ||
      current.frameSeq !== sequence.current ||
      current.selected !== selected ||
      !selectedRow ||
      !dragBasis(current, selectedRow) ||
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
      mode: event.button === 2 || event.shiftKey ? "move" : "rotate",
    };
  }
  function endPointer(event: React.PointerEvent<HTMLDivElement>) {
    const start = drag.current;
    if (!start || start.pointerId !== event.pointerId) return;
    drag.current = undefined;
    if (event.currentTarget.hasPointerCapture(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId);
    const [dx, dy] = [
      event.clientX - start.point[0],
      event.clientY - start.point[1],
    ];
    if (!isDrag(dx, dy)) return;
    cancelClick.current = true;
    if (
      measure ||
      waiting ||
      saving ||
      !current?.camera ||
      current.frameSeq !== start.frameSeq ||
      current.frameSeq !== sequence.current ||
      current.manifest !== manifest ||
      current.view !== view ||
      selected !== start.target
    )
      return;
    const selectedRow = rows.find((row) => row.id === start.target);
    const basis = selectedRow && dragBasis(current, selectedRow);
    if (!basis || current.selected !== start.target) return;
    const { right, up } = basis;
    const span = current.camera.span;
    updatePose((row) => {
      if (start.mode === "rotate")
        return {
          ...row,
          rotationDeg: rotatePart(row.rotationDeg, right, up, dx, dy) as Vec,
        };
      const delta = right.map(
        (axis, i) => ((axis * dx - up[i] * dy) * span) / start.height,
      );
      const value = translate(row.positionMm, delta, "move");
      if (
        value.some((axis) => !Number.isFinite(axis) || Math.abs(axis) > 100000)
      )
        return row;
      return { ...row, positionMm: value as Vec };
    });
  }
  async function pick(point: Point) {
    if (
      waiting ||
      measure ||
      saving ||
      !current?.camera ||
      current.view !== view ||
      current.manifest !== manifest ||
      current.frameSeq !== sequence.current
    )
      return;
    pickRequest.current?.abort();
    const ctrl = new AbortController();
    pickRequest.current = ctrl;
    try {
      const data = await requestFrame(
        current.manifest,
        undefined,
        current.view,
        current.frameSeq,
        [point],
        current.camera,
        ctrl.signal,
      );
      if (
        ctrl.signal.aborted ||
        data.frameSeq !== current.frameSeq ||
        sequence.current !== current.frameSeq
      )
        return;
      if (
        data.hit !== null &&
        (!data.hit ||
          !current.manifest.instances.some(
            (row) => row.id === data.hit?.instanceId,
          ))
      )
        throw new QueueRequestError("Invalid selection response.", "error");
      const hit = data.hit?.instanceId ?? "";
      select(hit);
      setMount(rows.find((row) => row.id === hit)?.parentId ?? "");
      setIssue(undefined);
    } catch (error) {
      if (!ctrl.signal.aborted) setIssue(issueFor(error));
    } finally {
      if (pickRequest.current === ctrl) pickRequest.current = undefined;
    }
  }
  async function add(source: Source) {
    if (rows.length >= 24 || addRequest.current) return;
    const id = crypto.randomUUID().replaceAll("-", "");
    const ctrl = new AbortController();
    addRequest.current = ctrl;
    setAdding(true);
    setIssue(undefined);
    try {
      if (source.name.startsWith("ASSEMBLY-")) {
        const opened = await postWorkshop<{
          asset: AssetSummary;
          scene: Manifest;
          sources: AssetSummary[];
        }>(
          "editor/open",
          { assetId: source.assetId },
          { teamId, signal: ctrl.signal },
        );
        if (ctrl.signal.aborted) return;
        if (
          opened.asset.revision !== source.revision ||
          rows.length + opened.scene.instances.length > 24
        )
          throw new QueueRequestError("Request failed.", "error");
        const idMap = new Map(
          opened.scene.instances.map((row) => [
            row.id,
            crypto.randomUUID().replaceAll("-", ""),
          ]),
        );
        const added = opened.scene.instances.map((row, index) => {
          const detail =
            opened.sources[index]?.id === row.assetId &&
            opened.sources[index]?.revision === row.assetRevision
              ? opened.sources[index]
              : opened.sources.find(
                  (x) =>
                    x.id === row.assetId && x.revision === row.assetRevision,
                );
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
        setProfiles((prev) => ({
          ...prev,
          ...Object.fromEntries(
            added.map(({ detail, instance }) => [
              instance.id,
              sourceProfile(detail, instance.source),
            ]),
          ),
        }));
        setRows((prev) => [...prev, ...added.map((x) => x.instance)]);
        select(added[0].instance.id);
        setSourcePreview(undefined);
        setMount("");
        interact();
        return;
      }
      const detail = await postWorkshop<AssetSummary>(
        "asset/detail",
        { assetId: source.assetId, source: source.source },
        { teamId, signal: ctrl.signal },
      );
      const data = sourceProfile(detail, source.source);
      if (ctrl.signal.aborted) return;
      if (
        data.assetId !== source.assetId ||
        data.source !== source.source ||
        !Array.isArray(data.controls) ||
        !Array.isArray(data.links)
      )
        throw new QueueRequestError("Invalid source metadata.", "error");
      setProfiles((previous) => ({ ...previous, [id]: data }));
      setRows((current) => [
        ...current,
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
      select(id);
      setSourcePreview(undefined);
      setMount("");
      interact();
    } catch (error) {
      if (!ctrl.signal.aborted) setIssue(issueFor(error));
    } finally {
      if (!ctrl.signal.aborted) {
        addRequest.current = undefined;
        setAdding(false);
      }
    }
  }
  async function importIntoScene(
    file: File,
    displayName: string,
    kind: ImportKind,
  ) {
    if (mode === "model" || rows.length >= 24 || importRequest.current)
      throw Error(t("操作失敗，請重試。"));
    const suffix = nameSuffix(
      modelNameSuffix(
        displayName,
        kind === "assembly" ? "ASSEMBLY-" : "SINGLE-",
      ),
    );
    const signature = JSON.stringify([kind, suffix]);
    if (
      importAttempt.current?.file !== file ||
      importAttempt.current.signature !== signature
    )
      importAttempt.current = { file, signature, id: crypto.randomUUID() };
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
        signal: controller.signal,
        timeout: 240000,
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
    } finally {
      if (importRequest.current === controller)
        importRequest.current = undefined;
    }
  }
  function removeInstance(id: string) {
    if (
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
    if (!Number.isFinite(value)) return;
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
  async function command(kind: "preview" | "save") {
    if (!rows.length || action.current || waiting || adding || opening) return;
    const ctrl = new AbortController();
    action.current = ctrl;
    setSaving(true);
    setIssue(undefined);
    try {
      if (kind === "preview") {
        const views = {} as Record<OrthoView, string>;
        let approximate = false;
        for (const [requestedView] of orthographicViews) {
          const data = await requestFrame(
            manifest,
            undefined,
            requestedView,
            sequence.current +
              orthographicViews.findIndex(([v]) => v === requestedView) +
              1,
            [],
            undefined,
            ctrl.signal,
          );
          if (!validImage(data.image))
            throw new QueueRequestError("Invalid preview response.", "error");
          views[requestedView] = data.image;
          approximate ||= data.approximate === true;
        }
        if (!ctrl.signal.aborted) {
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
          attempt.current = { id: crypto.randomUUID(), signature };
        await postWorkshop(
          "editor/save",
          { ...payload, requestId: attempt.current.id },
          { teamId, signal: ctrl.signal, timeout: 240000 },
        );
        if (!ctrl.signal.aborted) {
          onGuard?.(false, false);
          onSaved();
        }
      }
    } catch (error) {
      if (!ctrl.signal.aborted) setIssue(issueFor(error));
    } finally {
      if (!ctrl.signal.aborted) {
        action.current = undefined;
        setSaving(false);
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
    drag.current = undefined;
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
  // The standalone, persisted asset is the only safe mutation target; never
  // replace an assembly instance, pinned revision, protected library model, or dirty draft.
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
    ? JSON.stringify([teamId, opened!.id, opened!.revision])
    : "";
  const cutReady =
    cutEligible && !!current && !waiting && current.manifest === manifest;
  useEffect(() => {
    if (!cutReady || !opened || cutGate?.key === cutKey) return;
    const ctrl = new AbortController();
    void postWorkshop<unknown>(
      "editor/surface-cut-capability",
      { assetId: opened.id, expectedRevision: opened.revision },
      { teamId, signal: ctrl.signal },
    )
      .then((value) => {
        if (!ctrl.signal.aborted) {
          const bounds = cutCapability(value);
          setCutGate({ key: cutKey, bounds });
        }
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setCutGate({ key: cutKey });
      });
    return () => ctrl.abort();
  }, [cutKey, cutReady, cutGate?.key, opened, teamId]);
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
  const mountProfile = parents.some((row) => row.id === mount)
    ? profiles[mount]
    : undefined;
  function sourceList(items: Source[]) {
    return (
      <ul className="stage-source-list">
        {items
          .filter((source) =>
            source.name
              .toLocaleLowerCase()
              .includes(sourceSearch.trim().toLocaleLowerCase()),
          )
          .map((source) => (
            <li key={source.source + source.assetId}>
              <button
                type="button"
                aria-pressed={sourcePreview?.assetId === source.assetId}
                disabled={mode === "model" || opening || saving}
                onClick={() =>
                  setSourcePreview((previous) =>
                    previous?.assetId === source.assetId ? undefined : source,
                  )
                }
              >
                {source.name}
              </button>
              {sourcePreview?.assetId === source.assetId && (
                <div className="stage-source-preview">
                  <ProtectedThumbnail
                    assetId={source.assetId}
                    revision={source.revision}
                    source={source.source}
                    teamId={teamId}
                    name={source.name}
                  />
                  {[source.category, source.vendor].filter(Boolean).length >
                    0 && (
                    <small>
                      {[source.category, source.vendor]
                        .filter(Boolean)
                        .join(" · ")}
                    </small>
                  )}
                  <button
                    type="button"
                    disabled={rows.length >= 24 || adding || saving}
                    onClick={() => void add(source)}
                  >
                    {t("加入到場景")}
                  </button>
                </div>
              )}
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
            onClick={() => setLeftCollapsed(!leftCollapsed)}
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
      </header>
      <QueueIssue issue={issue} />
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
            <h3>{t("場景物件")}</h3>
            <span>{rows.length}</span>
          </div>
          {!rows.length && (
            <p className="stage-drawer-empty">{t("場景為空")}</p>
          )}
          <ul>
            {rows.map((row, i) => (
              <li className="stage-scene-instance" key={row.id}>
                <button
                  type="button"
                  aria-pressed={selected === row.id}
                  disabled={saving}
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
                </button>
                {mode !== "model" &&
                  selected === row.id &&
                  !rows.some((child) => child.parentId === row.id) && (
                    <button
                      type="button"
                      className="stage-instance-remove"
                      aria-label={t("從場景移除")}
                      title={t("從場景移除")}
                      disabled={waiting || saving || opening || adding}
                      onClick={() => removeInstance(row.id)}
                    >
                      <X size={14} aria-hidden="true" />
                    </button>
                  )}
              </li>
            ))}
          </ul>
          <h3>
            <Boxes size={17} />
            {t("模型庫")}
          </h3>
          <div className="stage-left-tools">
            <label>
              <Search size={15} />
              <input
                type="search"
                aria-label={t("搜尋模型名稱")}
                placeholder={t("搜尋模型名稱")}
                value={sourceSearch}
                onChange={(e) => setSourceSearch(e.target.value)}
              />
            </label>
            {mode !== "model" && (
              <button
                type="button"
                disabled={saving || adding || rows.length >= 24}
                onClick={() => setImportOpen(true)}
              >
                <Upload size={15} />
                {t("匯入模型")}
              </button>
            )}
          </div>
          <div className="generation-controls">
            {(["single", "assembly", "library"] as const)
              .filter((scope) => sourceMore[scope])
              .map((scope) => (
                <button
                  key={scope}
                  type="button"
                  disabled={opening || saving || mode === "model"}
                  onClick={() => void loadMore(scope)}
                >
                  {t("載入更多")}{" "}
                  {scope === "library"
                    ? "Robot Library"
                    : t(scope === "single" ? "單體模型" : "組裝模型")}
                </button>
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
          <details open>
            <summary>Robot Library</summary>
            {Array.from(
              new Set(
                sources
                  .filter((source) => source.source === "library")
                  .map((source) => source.category ?? t("未分類")),
              ),
            ).map((category) => {
              const group = sources.filter(
                (source) =>
                  source.source === "library" &&
                  (source.category ?? t("未分類")) === category,
              );
              return (
                <details open key={category} className="stage-source-category">
                  <summary>{category}</summary>
                  {Array.from(
                    new Set(group.map((source) => source.vendor ?? t("未知"))),
                  ).map((vendor) => (
                    <details open key={vendor} className="stage-source-vendor">
                      <summary>{vendor}</summary>
                      {sourceList(
                        group.filter(
                          (source) => (source.vendor ?? t("未知")) === vendor,
                        ),
                      )}
                    </details>
                  ))}
                </details>
              );
            })}
          </details>
        </aside>
        <div className="stage-view-column">
          <div className="stage-editor-toolbar">
            <button
              type="button"
              aria-label={t("選擇 / 環視")}
              aria-pressed={!measure}
              onClick={() => {
                setMeasure(false);
                interact();
              }}
            >
              <MousePointer2 size={18} />
            </button>
            <button
              type="button"
              aria-label={t("復原")}
              title={t("復原")}
              disabled={!canUndo}
              onClick={() => moveHistory("undo")}
            >
              <Undo2 size={18} />
            </button>
            <button
              type="button"
              aria-label={t("重做")}
              title={t("重做")}
              disabled={!canRedo}
              onClick={() => moveHistory("redo")}
            >
              <Redo2 size={18} />
            </button>
            <select
              aria-label={t("切換視角")}
              value={view}
              onChange={(event) => {
                setView(event.target.value as typeof view);
                setCamera(undefined);
                interact();
              }}
            >
              <option value="iso">ISO</option>
              {orthographicViews.map(([id, label]) => (
                <option key={id} value={id}>
                  {t(label)}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={
                saving || !current || (!measure && current.approximate === true)
              }
              aria-pressed={measure}
              onClick={() => {
                setMeasure(!measure);
                interact();
              }}
            >
              <Ruler size={18} />
              {t("量測")}
            </button>
          </div>
          <div className="stage-view-surface">
            <div
              ref={canvas}
              className="stage-assembly-canvas"
              aria-busy={waiting}
              data-frame={current?.frameSeq}
              style={
                current?.ratio ? { aspectRatio: current.ratio } : undefined
              }
              onContextMenu={(event) => event.preventDefault()}
              onPointerDown={startPointer}
              onPointerUp={endPointer}
              onPointerCancel={() => {
                drag.current = undefined;
                pointerStart.current = undefined;
                cancelClick.current = true;
              }}
              onLostPointerCapture={() => {
                drag.current = undefined;
              }}
              onClick={(event) => {
                if (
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
                if (point) void pick(point);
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
              {current && (
                <StudioFrameVisual
                  frame={current}
                  highlight={!!current.layer}
                />
              )}
              {waiting && (
                <small role="status" className="stage-render-wait">
                  <span aria-hidden="true" />
                  {t("載入中…")}
                </small>
              )}
              {current?.approximate && (
                <small className="stage-approximate" role="status">
                  {t("已簡化互動顯示（原始模型未變更）")}
                  <span>
                    {t("簡化顯示時無法精確量測，請減少場景中的模型。")}
                  </span>
                </small>
              )}
              {current && measure && !current.approximate && (
                <button
                  type="button"
                  className="stage-assembly-hit"
                  aria-label={t("量測")}
                  onClick={(event) => {
                    if (waiting && points.length === 0) return;
                    const surface = canvas.current;
                    const point =
                      surface &&
                      imagePoint(surface, event.clientX, event.clientY);
                    if (!point) return;
                    setPoints((current) =>
                      current.length >= 2 ? [point] : [...current, point],
                    );
                  }}
                />
              )}
              {points.length === 2 && (
                <svg
                  className="stage-assembly-line"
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
              {distance !== undefined && points.length === 2 && (
                <output
                  style={{
                    left: (points[0][0] + points[1][0]) * 50 + "%",
                    top: (points[0][1] + points[1][1]) * 50 + "%",
                  }}
                >
                  {distance.toFixed(2)} mm
                </output>
              )}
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
          <h3>{t("模型屬性")}</h3>
          {!active && (
            <div className="stage-drawer-empty">
              <MousePointer2 size={25} />
              <p>{t("選擇場景中的模型")}</p>
              <small>{t("檢視並調整屬性")}</small>
            </div>
          )}
          {active &&
            (["positionMm", "rotationDeg"] as const).map((key) => (
              <fieldset
                className="stage-axis-fieldset"
                key={key}
                disabled={saving}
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
                        fieldGesture.current = crypto.randomUUID();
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
              {!profile.locked && profile.dimensions_mm.length === 3 && (
                <div className="stage-dimension-panel">
                  <AxisInputs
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
                  <label className="stage-uniform">
                    <input
                      type="checkbox"
                      checked={uniform || profile.format !== "glb"}
                      disabled={profile.format !== "glb" || saving}
                      onChange={(e) => setUniform(e.target.checked)}
                    />
                    {t(
                      profile.controls.length
                        ? "等比縮放（保留關節比例）"
                        : "等比縮放",
                    )}
                  </label>
                </div>
              )}
              {cutBounds && active.assetId === opened?.id && (
                <div className="surface-cut-trigger">
                  <button
                    type="button"
                    disabled={
                      cutDirty ||
                      saving ||
                      opening ||
                      waiting ||
                      adding ||
                      cutOpen
                    }
                    onClick={() => {
                      if (!cutDirty && cutBounds) setCutOpen(true);
                    }}
                  >
                    <BoxSelect size={17} />
                    {t("移除表面")}
                  </button>
                  {cutDirty && (
                    <small>{t("先儲存目前的修改，再移除表面。")}</small>
                  )}
                </div>
              )}
              {profile.controls.length > 0 && (
                <fieldset disabled={saving}>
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
              {parents.length > 0 && (
                <fieldset disabled={saving}>
                  <label>
                    {t("選擇模型")}{" "}
                    <select
                      aria-label={t("選擇模型")}
                      value={mount}
                      onChange={(event) => {
                        const id = event.target.value;
                        setMount(id);
                        if (!id)
                          updatePose((row) => ({
                            ...row,
                            parentId: null,
                            linkId: null,
                          }));
                      }}
                    >
                      <option value="">—</option>
                      {parents.map((row) => (
                        <option key={row.id} value={row.id}>
                          {rows.indexOf(row) + 1}.{" "}
                          {row.name ||
                            sources.find(
                              (source) =>
                                source.assetId === row.assetId &&
                                source.source === row.source,
                            )?.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  {mountProfile && (
                    <label>
                      {t("選擇連桿")}{" "}
                      <select
                        aria-label={t("選擇連桿")}
                        value={
                          active.parentId === mount ? (active.linkId ?? "") : ""
                        }
                        onChange={(event) => {
                          const link = event.target.value;
                          if (mountProfile.links.includes(link))
                            updatePose((row) => ({
                              ...row,
                              parentId: mount,
                              linkId: link,
                            }));
                        }}
                      >
                        <option value="" disabled>
                          —
                        </option>
                        {mountProfile.links.map((link) => (
                          <option key={link}>{link}</option>
                        ))}
                      </select>
                    </label>
                  )}
                </fieldset>
              )}
            </>
          )}
        </aside>
      </div>
      <footer className="stage-editor-footer">
        <ModelNameField
          prefix={mode === "model" ? "SINGLE-" : "ASSEMBLY-"}
          suffixLimit={128}
          value={name}
          disabled={saving}
          onChange={setName}
        />
        <button
          type="button"
          disabled={!rows.length || saving || waiting || adding || opening}
          onClick={() => {
            setLeftCollapsed(true);
            setRightCollapsed(true);
            void command("preview");
          }}
        >
          <Eye size={16} />
          {t("預覽")}
        </button>
        <button
          type="button"
          disabled={
            !rows.length ||
            saving ||
            waiting ||
            adding ||
            opening ||
            !name.trim()
          }
          className="primary"
          onClick={() => void command("save")}
        >
          {t("儲存")}
        </button>
      </footer>
      {cutOpen && cutBounds && opened && (
        <SurfaceCutDialog
          assetId={opened.id}
          revision={opened.revision}
          name={opened.name}
          bounds={cutBounds}
          teamId={teamId}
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
          title={t("六視角預覽")}
          className="asset-six-modal"
          close={() => setPictures(undefined)}
        >
          {picturesApproximate && (
            <p role="status">{t("已簡化互動顯示（原始模型未變更）")}</p>
          )}
          <SixViewGallery
            allowOverview={false}
            name={name}
            source={(view) => png(pictures[view])}
          />
        </Modal>
      )}
    </section>
  );
}
