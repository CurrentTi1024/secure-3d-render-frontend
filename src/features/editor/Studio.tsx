import { AxisInputs } from "./AxisInputs";
import { JointControl } from "./JointControl";
import { sceneCatalogScopes, useModelCatalog } from "./useModelCatalog";
import { useEffect, useRef, useState } from "react";
import { Modal, Pager, Preview } from "../../shared/components";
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
  iso: "等轴测",
  front: "正视",
  back: "后视",
  left: "左视",
  right: "右视",
  top: "俯视",
  bottom: "仰视",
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
};
export type StudioDestination =
  | "home"
  | "image"
  | "text"
  | "tasks"
  | "library"
  | "single";
const studioNavigation = [
  [["home", "工作台", LayoutGrid]],
  [
    ["image", "Image/Video to CAD", Images],
    ["text", "Text to CAD", TextCursorInput],
  ],
  [["tasks", "任务中心", ListChecks]],
  [
    ["library", "Robot Library", Bot],
    ["single", "我的模型", Box],
  ],
] as const;
const uid = () => crypto.randomUUID().replaceAll("-", "");
const png = (v: string) => "data:image/png;base64," + v;
export function Studio({
  draft,
  request,
  close,
  navigate,
}: {
  draft: Draft;
  request: RequestFn;
  close: (saved?: boolean) => void;
  navigate: (destination: StudioDestination) => void;
}) {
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
  const [revision, rev] = useState(draft.revision),
    [id, identify] = useState(draft.asset?.id || "");
  const [sources, register] = useState(draft.sources),
    [nodes, set] = useState(draft.scene.instances);
  const [past, undo] = useState<Part[][]>([]),
    [future, redo] = useState<Part[][]>([]);
  const [selected, select] = useState(single ? (nodes[0]?.id ?? "") : ""),
    [camera, view] = useState(home()),
    [frame, display] = useState<Frame>();
  const [detail, show] = useState<Asset>(),
    [error, fail] = useState(""),
    [busy, wait] = useState(false),
    [full, expand] = useState(false),
    [preview, setPreview] = useState(false);
  const [opened, toggle] = useState(false),
    [ratio, link] = useState(true),
    [measure, ruler] = useState(false),
    [toolMode, setToolMode] = useState<"select" | "move" | "rotate">("select"),
    [unit, units] = useState("mm");
  const [points, mark] = useState<number[][]>([]),
    [distance, read] = useState<number>();
  const [saved, remember] = useState(JSON.stringify(nodes)),
    [notice, notify] = useState("");
  const dirty = saved !== JSON.stringify(nodes);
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
  const uploadInput = useRef<HTMLInputElement>(null);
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
  } | null>(null);
  const [offset, move] = useState([0, 0]);
  const [loading, loadingFrame] = useState(false);
  const { query, search, pages, turn, catalog } = useModelCatalog(
    request,
    id,
    revision,
    single,
    fail,
  );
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
        !detail &&
        !saveAs &&
        instanceName === undefined
      ) {
        if (preview) setPreview(false);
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
  }, [dirty, detail, full, preview, saveAs, instanceName]);
  function draw(hits: number[][] = []) {
    const frameSeq = ++seq.current;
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
          scene: { schemaVersion: 1, instances: nodes },
        });
        if (result.frameSeq !== seq.current) return;
        if (!camera.span && result.span > 0) fitSpan.current = result.span;
        if (hits.length === 2) {
          read(result.distance);
          mark([]);
        } else {
          display(result);
          if (hits.length === 1 && !single && result.selected !== selected) {
            pickedFrame.current = result;
            select(result.selected);
          }
        }
        fail("");
      } catch (e) {
        if (frameSeq !== seq.current) return;
        if (hits.length === 1 && !single) select("");
        fail((e as Error).message);
        if (hits.length === 2) mark([]);
        if (!hits.length) display(undefined);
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
  useEffect(() => {
    if (selected && !selectedNode) {
      select("");
      return;
    }
    mark([]);
    read(undefined);
    const picked = pickedFrame.current;
    pickedFrame.current = null;
    if (picked && picked === frame && picked.selected === selected) return;
    draw();
  }, [camera, nodes, selected, revision]);
  function change(next: Part[]) {
    if (next.length > 24) {
      fail("最多 24 个实例");
      return;
    }
    for (const n of next) {
      const seen = new Set<string>();
      let cursor: Part | undefined = n;
      while (cursor) {
        if (seen.has(cursor.id)) {
          fail("安装关系不能形成循环");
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
    run(async () => {
      const other: Draft = await request("drafts/" + assetPath(a.id));
      if (other.revision !== revision)
        throw Error("项目版本已变化，请重新打开");
      const batch = copyInstances(other.scene.instances, nodes);
      if (nodes.length + batch.length > 24) throw Error("最多 24 个实例");
      register(mergeSources(sources, other.sources));
      change([...nodes, ...batch]);
      select(batch[0].id);
      show(undefined);
      view(home());
    });
  }
  function save(kind: "single" | "assembly" | "publish", name?: string) {
    if (
      kind !== "single" &&
      (!id || kind === "publish") &&
      name === undefined
    ) {
      setSaveAs(kind);
      nameAs("");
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
        close();
        return;
      }
      setSaveAs(undefined);
      if (kind !== "publish") {
        identify(res.id);
        noteSave(true);
      }
      rev(res.revision);
      remember(JSON.stringify(nodes));
      notify(kind === "publish" ? "已提交独立快照" : "已保存");
    });
  }
  function release(e: React.PointerEvent<HTMLDivElement>) {
    const start = drag.current;
    if (!start || !frame || start.pointer !== e.pointerId) return;
    drag.current = null;
    move([0, 0]);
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
      if (start.button !== 0) return;
      const point = [
        (e.clientX - rect.left) / rect.width,
        (e.clientY - rect.top) / rect.height,
      ];
      if (measure && !points.length) {
        mark([point]);
        read(undefined);
      } else if (measure || !single) draw([...points, point]);
      return;
    }
    const part = !single && !measure && selectedNode;
    const right = (part && frame.localRight) || frame.right;
    const up = (part && frame.localUp) || frame.up;
    if (start.button === 2 || (toolMode === "move" && !measure)) {
      const delta = right.map(
        (x, i) => ((x * dx - up[i] * dy) * frame.span) / rect.height,
      );
      if (part)
        patch({ positionMm: translate(part.positionMm, delta, "move") });
      else view({ ...cam, center: translate(cam.center, delta, "pan") });
    } else if (part)
      patch({
        rotationDeg: rotatePart(part.rotationDeg, right, up, dx, dy),
      });
    else
      view({
        ...cam,
        view: "orbit",
        azimuth: (cam.azimuth - dx * 0.4) % 360,
        elevation: Math.max(-89.99, Math.min(89.99, cam.elevation + dy * 0.4)),
      });
  }
  const zoom = useRef<ReturnType<typeof setTimeout> | undefined>(undefined),
    wheel = useRef(0);
  useEffect(() => () => clearTimeout(zoom.current), [frame]);
  function selectTool(tool: "select" | "move" | "rotate" | "measure") {
    mark([]);
    read(undefined);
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
    if (!past.length || busy) return;
    redo([nodes, ...future]);
    set(past.at(-1)!);
    undo(past.slice(0, -1));
  }
  function redoPose() {
    if (!future.length || busy) return;
    undo([...past, nodes]);
    set(future[0]);
    redo(future.slice(1));
  }
  useEffect(() => {
    function shortcuts(e: KeyboardEvent) {
      if (
        e.defaultPrevented ||
        detail ||
        saveAs ||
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
  }, [past, future, nodes, busy, detail, saveAs, instanceName, measure]);
  function uploadIntoScene(file: File) {
    void run(async () => {
      if (
        !file.size ||
        file.size > 32 * 1024 ** 2 ||
        !/\.(glb|urdf|zip)$/i.test(file.name)
      )
        throw new Error("请选择 32 MiB 以内的 GLB、URDF 或 ZIP。");
      if (nodes.length >= 24) throw new Error("最多 24 个实例");
      const payload = new FormData();
      payload.set("file", file);
      payload.set("name", file.name.replace(/\.[^.]+$/, ""));
      payload.set("revision", String(revision));
      const receipt = await request<{ id: string }>("upload", payload);
      try {
        const imported = await request<Draft>(
          "drafts/" + assetPath(receipt.id),
        );
        const batch = copyInstances(imported.scene.instances, nodes);
        if (!batch.length || nodes.length + batch.length > 24)
          throw new Error("所选模型无法加入当前场景。");
        rev(imported.revision);
        register(mergeSources(sources, imported.sources));
        change([...nodes, ...batch]);
        select(batch[0].id);
        view(home());
      } catch (e) {
        throw new Error(
          "模型已导入我的模型；暂时无法添加到场景：" + (e as Error).message,
        );
      }
    });
  }
  function leave(destination?: StudioDestination) {
    if (busy || (dirty && !confirm("放弃未保存的修改？"))) return;
    if (destination) navigate(destination);
    else close(didSave);
  }
  return (
    <div
      className={
        "studio" +
        (full ? " expanded" : "") +
        (preview || hideTree ? " fold-tree" : "") +
        (preview || hideProperties ? " fold-properties" : "")
      }
    >
      {!full && (
        <div className="narrow studio-rail">
          <span className="rail-logo">
            <Boxes aria-hidden="true" />
          </span>
          <nav aria-label="编辑器主菜单" className="studio-nav">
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
                title="3D 编辑器"
              >
                <Move3d aria-hidden="true" />
                <span className="studio-sr-only">3D 编辑器</span>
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
          返回
        </button>
        <b>{single ? "尺寸校准" : "3D 编辑器"}</b>
        <span className="studio-draft-name">
          {draft.asset?.name || "assembly-新组合"}
        </span>
        {(!id || dirty) && <span className="studio-save-state">未保存</span>}
        <button
          className="studio-toolbar-drawer"
          title="场景与模型库"
          aria-label="场景与模型库"
          aria-controls="studio-tree"
          aria-expanded={!preview && !hideTree}
          disabled={preview}
          onClick={() => foldTree(!hideTree)}
        >
          <PanelLeft />
        </button>
        <button
          className="studio-toolbar-drawer"
          title="属性"
          aria-label="属性"
          aria-controls="studio-properties"
          aria-expanded={!preview && !hideProperties}
          disabled={preview}
          onClick={() => foldProperties(!hideProperties)}
        >
          <PanelRight />
        </button>
        <span className="spacer" />
        <span className="studio-draft-status" role="status">
          {notice || (dirty ? "有待保存修改" : "无待保存修改")}
        </span>
        <button
          aria-pressed={preview}
          title={preview ? "退出预览" : "预览"}
          onClick={() => setPreview(!preview)}
        >
          <Eye />
          {preview ? "退出预览" : "预览"}
        </button>
        <button
          title={full ? "退出全屏" : "全屏"}
          aria-label={full ? "退出全屏" : "全屏"}
          aria-pressed={full}
          onClick={() => expand(!full)}
        >
          <Maximize2 />
          {full ? "退出全屏" : "全屏"}
        </button>
        {!single && id && (
          <>
            <button disabled={busy || dirty} onClick={() => save("publish")}>
              提交作品
            </button>
          </>
        )}
        <button
          disabled={busy || !nodes.length || (!dirty && !!id)}
          className="primary"
          onClick={() => save(single ? "single" : "assembly")}
          aria-label="保存"
        >
          {single ? "保存校准结果" : "保存组装"}
        </button>
      </div>
      {saveAs && (
        <Modal
          title={saveAs === "publish" ? "提交作品" : "保存组装"}
          close={() => setSaveAs(undefined)}
        >
          <form
            className="model-decision"
            onSubmit={(e) => {
              e.preventDefault();
              if (saveName.trim()) save(saveAs, saveName.trim());
            }}
          >
            <label>
              名称
              <input
                maxLength={64}
                required
                value={saveName}
                onChange={(e) => nameAs(e.target.value)}
              />
            </label>
            {error && <p role="alert">{error}</p>}
            <footer className="dialog-actions">
              <button type="button" onClick={() => setSaveAs(undefined)}>
                取消
              </button>
              <button
                type="submit"
                className="primary"
                disabled={busy || !saveName.trim()}
              >
                {saveAs === "publish" ? "提交作品" : "保存组装"}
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
        aria-label="场景与模型库"
      >
        <h3>
          <Layers3 aria-hidden="true" /> 场景实例 <small>{nodes.length}</small>
        </h3>
        {!nodes.length && <p className="studio-scene-empty">场景为空</p>}
        {nodes.map((n) => (
          <button
            key={n.id}
            className={selected === n.id ? "active" : ""}
            onClick={() => select(n.id)}
          >
            {n.parentId ? "↳ " : ""}
            {n.name}
          </button>
        ))}
        {!single && (
          <>
            <div className="studio-library-head">
              <h3>
                <Boxes aria-hidden="true" /> 模型库{" "}
                <small>
                  {Object.values(catalog).reduce(
                    (count, group) => count + group.total,
                    0,
                  )}
                </small>
              </h3>
              <button
                type="button"
                onClick={() => uploadInput.current?.click()}
              >
                <Upload />
                导入并添加
              </button>
            </div>
            <input
              aria-label="导入场景模型"
              hidden
              ref={uploadInput}
              type="file"
              accept=".glb,.urdf,.zip"
              onChange={(e) => {
                const file = e.currentTarget.files?.[0];
                e.currentTarget.value = "";
                if (file) uploadIntoScene(file);
              }}
            />
            <input
              aria-label="搜索单体、组装或机器人"
              placeholder="搜索单体、组装或机器人"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
            {sceneCatalogScopes.map(([scope, label]) => (
              <details key={scope} className="studio-catalog-group" open>
                <summary>
                  {label} <small>{catalog[scope].total}</small>
                </summary>
                {catalog[scope].items
                  .filter((a) => a.id !== id)
                  .map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() =>
                        run(async () =>
                          show(
                            await request<Asset>("catalog/" + assetPath(a.id)),
                          ),
                        )
                      }
                    >
                      {a.name}
                    </button>
                  ))}
                {!catalog[scope].total && (
                  <p>{query ? "没有匹配的模型" : "暂无已保存模型"}</p>
                )}
                {catalog[scope].total > 9 && (
                  <Pager
                    page={pages[scope]}
                    total={catalog[scope].total}
                    turn={(page) => turn(scope, page)}
                  />
                )}
              </details>
            ))}
          </>
        )}
      </fieldset>
      <div className="viewport">
        {error && <p role="alert">{error}</p>}
        <div className="studio-canvas-label">
          {selectedNode ? "已选中 · " + selectedNode.name : "正在查看场景"}
        </div>
        {!nodes.length && (
          <div className="studio-empty">
            <strong>添加第一个模型</strong>
            <p>从已有模型选择，或导入一个新模型。</p>
            <button
              onClick={() => {
                setPreview(false);
                foldTree(false);
              }}
              className="primary"
            >
              从模型库添加
            </button>
            <button
              onClick={() => {
                setPreview(false);
                foldTree(false);
                uploadInput.current?.click();
              }}
            >
              导入模型
            </button>
          </div>
        )}
        {frame && (
          <div
            className="surface"
            aria-busy={loading}
            data-frame={frame.frameSeq}
            onContextMenu={(e) => e.preventDefault()}
            onAuxClick={(e) => e.preventDefault()}
            onPointerDown={(e) => {
              if (busy || loading || ![0, 2].includes(e.button)) return;
              e.preventDefault();
              e.currentTarget.setPointerCapture(e.pointerId);
              drag.current = {
                x: e.clientX,
                y: e.clientY,
                pointer: e.pointerId,
                button: e.shiftKey ? 2 : e.button,
              };
            }}
            onPointerMove={(e) => {
              const d = drag.current;
              if (d && (d.button === 2 || (toolMode === "move" && !measure)))
                move([e.clientX - d.x, e.clientY - d.y]);
            }}
            onPointerUp={release}
            onPointerCancel={() => {
              drag.current = null;
              move([0, 0]);
            }}
            onWheel={(e) => {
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
            {frame.layer &&
            selected &&
            !measure &&
            !single &&
            (offset[0] || offset[1]) ? (
              <>
                <img src={png(frame.background!)} />
                <img
                  src={png(frame.layer)}
                  style={{
                    transform:
                      "translate(" + offset[0] + "px," + offset[1] + "px)",
                  }}
                />
              </>
            ) : (
              <img
                src={png(frame.image)}
                style={{
                  transform:
                    "translate(" + offset[0] + "px," + offset[1] + "px)",
                }}
              />
            )}
            {points.map(([x, y]) => (
              <i key={x} style={{ left: x * 100 + "%", top: y * 100 + "%" }} />
            ))}
          </div>
        )}
        {!preview && (
          <div className="stage-toolbar" role="toolbar" aria-label="画布工具">
            <button
              title="选择 / 环视 (V)"
              aria-label="选择 / 环视"
              aria-pressed={!measure && toolMode === "select"}
              onClick={() => selectTool("select")}
            >
              <MousePointer2 />
            </button>
            <button
              title="移动 (G)"
              aria-label="移动"
              aria-pressed={!measure && toolMode === "move"}
              onClick={() => selectTool("move")}
            >
              <Move3d />
            </button>
            <button
              title="旋转 (R)"
              aria-label="旋转"
              aria-pressed={!measure && toolMode === "rotate"}
              onClick={() => selectTool("rotate")}
            >
              <RotateCw />
            </button>
            <span className="stage-tool-rule" />
            <button
              title="两点量测 (M)"
              aria-label="量测"
              aria-pressed={measure}
              onClick={() => selectTool(measure ? "select" : "measure")}
            >
              <Ruler />
            </button>
            <span className="stage-tool-rule" />
            <button
              title="撤销 (Ctrl+Z)"
              aria-label="撤销"
              disabled={!past.length || busy}
              onClick={undoPose}
            >
              <Undo2 />
            </button>
            <button
              title="重做 (Ctrl+Y)"
              aria-label="重做"
              disabled={!future.length || busy}
              onClick={redoPose}
            >
              <Redo2 />
            </button>
          </div>
        )}
        <div className="stage-cube" role="group" aria-label="视角立方体">
          <button
            title="俯视"
            aria-label="立方体 · 俯视"
            onClick={() => view(home("top"))}
          >
            上
          </button>
          <button
            title="正视"
            aria-label="立方体 · 正视"
            onClick={() => view(home("front"))}
          >
            前
          </button>
          <button
            title="右视"
            aria-label="立方体 · 右视"
            onClick={() => view(home("right"))}
          >
            右
          </button>
        </div>
        {!preview && (
          <>
            <button
              className="stage-fold stage-fold-left"
              aria-label={hideTree ? "展开场景与模型库" : "收起场景与模型库"}
              aria-expanded={!hideTree}
              aria-controls="studio-tree"
              onClick={() => foldTree(!hideTree)}
            >
              {hideTree ? <ChevronRight /> : <ChevronLeft />}
            </button>
            <button
              className="stage-fold stage-fold-right"
              aria-label={hideProperties ? "展开属性栏" : "收起属性栏"}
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
            {distance === undefined
              ? points.length
                ? "选择第二点"
                : "选择第一点"
              : (distance / ({ mm: 1, cm: 10, m: 1000 }[unit] || 1)).toFixed(3)}
            <select value={unit} onChange={(e) => units(e.target.value)}>
              {["mm", "cm", "m"].map((u) => (
                <option key={u}>{u}</option>
              ))}
            </select>
            {frame && !frame.calibrated && " 含未校准模型，仅供参考"}
          </div>
        )}
        <div className="views">
          <button
            aria-label="视角"
            aria-expanded={opened}
            onClick={() => toggle(!opened)}
          >
            {views[frame?.view ?? camera.view] ?? "自由视角"}{" "}
            <ChevronRight aria-hidden="true" />
          </button>
          {opened &&
            Object.entries(views).map(([k, v]) => (
              <button key={k} onClick={() => view(home(k))}>
                {v}
              </button>
            ))}
        </div>
        <div className="stage-zoom" role="group" aria-label="画布缩放">
          <button
            title="缩小"
            aria-label="缩小"
            disabled={!frame}
            onClick={() => resizeCamera(1.13)}
          >
            <Minus />
          </button>
          <button
            title="恢复 100%"
            aria-label="恢复 100%"
            onClick={() => view(home(frame?.view ?? camera.view))}
          >
            {frame && fitSpan.current
              ? Math.round((fitSpan.current / frame.span) * 100)
              : 100}
            %
          </button>
          <button
            title="放大"
            aria-label="放大"
            disabled={!frame}
            onClick={() => resizeCamera(1 / 1.13)}
          >
            <Plus />
          </button>
          <span className="stage-tool-rule" />
          <button
            title="适应画布 (F)"
            aria-label="适应画布"
            onClick={() => view(home())}
          >
            <Focus />
          </button>
        </div>
      </div>
      <fieldset
        disabled={busy}
        className="properties"
        id="studio-properties"
        hidden={preview || hideProperties}
        aria-label="属性"
      >
        <h3 className="studio-properties-title">
          <SlidersHorizontal aria-hidden="true" /> 模型属性
        </h3>
        {selectedNode && asset && dimensions ? (
          <div key={selectedNode.id}>
            <div className="studio-property-identity">
              <img
                src={
                  "/api/thumb/" + assetPath(asset.id) + "?v=" + asset.version
                }
                alt=""
              />
              <div>
                <h3>{selectedNode.name}</h3>
                <small>
                  {single ? "单体模型" : "场景实例"} · {asset.version}
                </small>
              </div>
            </div>
            {asset.locked ? (
              <p>尺寸锁定 · {dimensions.join(" × ")} mm</p>
            ) : (
              <>
                <label>
                  <input
                    type="checkbox"
                    checked={axesLinked}
                    disabled={uniformOnly}
                    onChange={(e) => link(e.target.checked)}
                  />
                  {uniformOnly ? "等比缩放（保留关节比例）" : "等比缩放"}
                </label>
                <AxisInputs
                  title="尺寸 · mm"
                  values={dimensions}
                  change={(next, i) => {
                    const values = axesLinked
                      ? dimensions.map((x) => (x * next[i]) / dimensions[i])
                      : next;
                    if (
                      values.some(
                        (v) => !Number.isFinite(v) || v < 0.01 || v > 100000,
                      )
                    ) {
                      fail("尺寸范围 0.01 至 100000 mm");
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
                  title="位置 · mm"
                  values={selectedNode.positionMm}
                  change={(positionMm) => patch({ positionMm })}
                />
                <AxisInputs
                  title="旋转 · °"
                  values={selectedNode.rotationDeg}
                  change={(rotationDeg) => patch({ rotationDeg })}
                />
                <h4>安装点</h4>
                <select
                  value={JSON.stringify([
                    selectedNode.parentId,
                    selectedNode.linkId,
                  ])}
                  onChange={(e) => {
                    const [parentId, linkId] = JSON.parse(e.target.value);
                    patch({
                      parentId,
                      linkId,
                      positionMm: [0, 0, 0],
                      rotationDeg: [0, 0, 0],
                    });
                  }}
                >
                  <option value='["",""]'>无挂接</option>
                  {nodes
                    .filter((n) => !subtree.has(n.id))
                    .flatMap((n) =>
                      (source(n).links || []).map((l) => (
                        <option
                          key={n.id + l}
                          value={JSON.stringify([n.id, l])}
                        >
                          {n.name} · {l}
                        </option>
                      )),
                    )}
                </select>
              </>
            )}
            {!!asset.controls?.length && (
              <div className="studio-joints">
                <h4>关节控制</h4>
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
                  <button onClick={() => rename(selectedNode.name)}>
                    重命名
                  </button>
                  <button
                    disabled={nodes.length >= 24}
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
                    复制
                  </button>
                  <button
                    disabled={nodes.some((n) => n.parentId === selected)}
                    onClick={() => {
                      change(nodes.filter((n) => n.id !== selected));
                      select("");
                    }}
                  >
                    <Trash2 />
                    删除
                  </button>
                </p>
              </>
            )}
          </div>
        ) : (
          <div className="studio-properties-empty">
            <MousePointer2 aria-hidden="true" />
            <strong>选择场景中的模型</strong>
            <p>查看并调整属性</p>
          </div>
        )}
      </fieldset>
      <div className="studio-statusbar">
        <span>受保护的服务器渲染</span>
        <span>
          可见 {nodes.length} / {nodes.length} 个实例
        </span>
        <span>左键选择／旋转</span>
        <span>右键／Shift + 左键平移</span>
        <span>滚轮缩放</span>
        <span>Esc 取消选择</span>
      </div>
      {instanceName !== undefined && (
        <Modal title="重命名实例" close={() => rename(undefined)}>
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
              名称
              <input
                maxLength={64}
                required
                value={instanceName}
                onChange={(e) => rename(e.target.value)}
              />
            </label>
            {nodes.some(
              (n) => n.id !== selected && n.name === instanceName.trim(),
            ) && <p role="alert">已有同名实例。请选择不同名称。</p>}
            <footer className="dialog-actions">
              <button type="button" onClick={() => rename(undefined)}>
                取消
              </button>
              <button type="submit" className="primary">
                保存名称
              </button>
            </footer>
          </form>
        </Modal>
      )}
      {detail && (
        <Preview item={detail} close={() => show(undefined)}>
          <button
            className="primary"
            disabled={busy}
            onClick={() => add(detail)}
          >
            添加到组装
          </button>
        </Preview>
      )}
    </div>
  );
}
