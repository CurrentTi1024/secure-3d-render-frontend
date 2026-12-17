import { AxisInputs } from "./AxisInputs";
import { JointControl } from "./JointControl";
import { useModelCatalog } from "./useModelCatalog";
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
  PanelLeft,
  PanelRight,
  Maximize2,
  Undo2,
  Redo2,
  Ruler,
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
const uid = () => crypto.randomUUID().replaceAll("-", "");
const png = (v: string) => "data:image/png;base64," + v;
export function Studio({
  draft,
  request,
  close,
}: {
  draft: Draft;
  request: RequestFn;
  close: (saved?: boolean) => void;
}) {
  const [hideTree, foldTree] = useState(false),
    [hideProperties, foldProperties] = useState(false),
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
    [full, expand] = useState(false);
  const [opened, toggle] = useState(false),
    [ratio, link] = useState(true),
    [measure, ruler] = useState(false),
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
  const { query, search, page, turn, catalog } = useModelCatalog(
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
      if (e.key === "Escape" && !detail) {
        if (full) expand(false);
        else if (!single) select("");
      }
    }
    window.addEventListener("beforeunload", warn);
    window.addEventListener("keydown", escape);
    return () => {
      window.removeEventListener("beforeunload", warn);
      window.removeEventListener("keydown", escape);
    };
  }, [dirty, detail, full]);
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
          ...(draft.asset?.editable ? { draftId: draft.asset.id } : {}),
          ...camera,
          selected,
          revision,
          frameSeq,
          points: hits,
          scene: { schemaVersion: 1, instances: nodes },
        });
        if (result.frameSeq !== seq.current) return;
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
      const target = id;
      const res = await request<{ id: string; revision: number }>(
        "drafts/save",
        {
          kind,
          id: target,
          name: name ?? "",
          expectedRevision: revision,
          requestId: uid(),
          scene: { schemaVersion: 1, instances: nodes },
        },
      );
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
    if (start.button === 2) {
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
  function leave() {
    if (!dirty || confirm("放弃未保存的修改？")) close(didSave);
  }
  return (
    <div
      className={
        "studio" +
        (full ? " expanded fold-tree fold-properties" : "") +
        (hideTree ? " fold-tree" : "") +
        (hideProperties ? " fold-properties" : "")
      }
    >
      {!full && (
        <div className="narrow">
          <button title="返回工作台" onClick={leave}>
            <ArrowLeft />
          </button>
        </div>
      )}
      <div className="tools">
        <button onClick={leave}>返回</button>
        <b>{single ? "尺寸校准" : "3D 编辑器"}</b>
        <button
          title="撤销"
          disabled={!past.length || busy}
          onClick={() => {
            redo([nodes, ...future]);
            set(past.at(-1)!);
            undo(past.slice(0, -1));
          }}
        >
          <Undo2 />
        </button>
        <button
          title="重做"
          disabled={!future.length || busy}
          onClick={() => {
            undo([...past, nodes]);
            set(future[0]);
            redo(future.slice(1));
          }}
        >
          <Redo2 />
        </button>
        <button
          className={measure ? "active" : ""}
          onClick={() => {
            ruler(!measure);
            mark([]);
            read(undefined);
          }}
        >
          <Ruler />
          量测
        </button>
        <button title="适应画布" onClick={() => view(home())}>
          <Focus />
        </button>
        <button
          title="场景与模型库"
          aria-label="场景与模型库"
          aria-controls="studio-tree"
          aria-expanded={!full && !hideTree}
          disabled={full}
          onClick={() => foldTree(!hideTree)}
        >
          <PanelLeft />
        </button>
        <button
          title="属性"
          aria-label="属性"
          aria-controls="studio-properties"
          aria-expanded={!full && !hideProperties}
          disabled={full}
          onClick={() => foldProperties(!hideProperties)}
        >
          <PanelRight />
        </button>
        <button
          aria-pressed={full}
          title={full ? "退出预览" : "预览"}
          onClick={() => expand(!full)}
        >
          <Maximize2 />
          {full ? "退出预览" : "预览"}
        </button>
        <span className="spacer" />
        {dirty ? "未保存" : notice}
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
        >
          保存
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
        hidden={full || hideTree}
        aria-label="场景与模型库"
      >
        {!single && (
          <>
            <input
              placeholder="搜索单体、组装或机器人"
              value={query}
              onChange={(e) => {
                search(e.target.value);
                turn(1);
              }}
            />
            {catalog.items
              .filter((a) => a.id !== id)
              .map((a) => (
                <button
                  key={a.id}
                  onClick={() =>
                    run(async () =>
                      show(await request<Asset>("catalog/" + a.id)),
                    )
                  }
                >
                  {a.name}
                </button>
              ))}
            {catalog.total > 9 && (
              <Pager page={page} total={catalog.total} turn={turn} />
            )}
          </>
        )}
        <h3>场景 · {nodes.length}</h3>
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
      </fieldset>
      <div className="viewport">
        {error && <p role="alert">{error}</p>}
        {!nodes.length && <p>从左侧选择模型，预览后添加到组装</p>}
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
              if (d?.button === 2) move([e.clientX - d.x, e.clientY - d.y]);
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
          <button onClick={() => toggle(!opened)}>视角</button>
          {opened &&
            Object.entries(views).map(([k, v]) => (
              <button key={k} onClick={() => view(home(k))}>
                {v}
              </button>
            ))}
        </div>
      </div>
      <fieldset
        disabled={busy}
        className="properties"
        id="studio-properties"
        hidden={full || hideProperties}
        aria-label="属性"
      >
        {selectedNode && asset && dimensions ? (
          <div key={selectedNode.id}>
            <h3>{selectedNode.name}</h3>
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
                {asset.controls?.map((c) => (
                  <JointControl
                    key={c.name}
                    control={c}
                    value={selectedNode.joints[c.name] ?? c.default}
                    commit={(v) =>
                      patch({ joints: { ...selectedNode.joints, [c.name]: v } })
                    }
                  />
                ))}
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
          <p>选择场景中的模型查看属性</p>
        )}
      </fieldset>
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
