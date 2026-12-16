import { dragTarget, rotatePart, translate, isDrag } from "./handles";
import { Generate } from "./Generate";
import React, { useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  Box,
  Boxes,
  Plus,
  LockKeyhole,
  Upload,
  MousePointer2,
  Ruler,
  Undo2,
  Redo2,
  Scan,
  Trash2,
  Maximize2,
  Minus,
  Move3d,
  Check,
  ChevronRight,
  Pencil,
  Rotate3d,
  Layers,
  X,
  RefreshCw,
  Focus,
} from "lucide-react";
import "./style.css";
type Asset = {
  id: string;
  name: string;
  source: string;
  dimensions: number[];
  locked: boolean;
  calibrated: boolean;
  version: number;
};
type Part = {
  id: string;
  asset: string;
  position: number[];
  rotation: number[];
};
type State = {
  revision: number;
  nodes: Part[];
  assets: Asset[];
  canUndo: boolean;
  canRedo: boolean;
  demo: boolean;
  role: string;
};
type Camera = {
  azimuth?: number;
  elevation?: number;
  view: string;
  span: number;
  center: number[];
};
type Frame = Camera & {
  image: string;
  layer?: string;
  background?: string;
  right: number[];
  up: number[];
  selected: string;
};
const views: Record<string, string> = {
  iso: "等轴测",
  front: "正视",
  top: "俯视",
  right: "右视",
  left: "左视",
  back: "后视",
};
const png = (s: string) => "data:image/png;base64," + s;
const home = (view = "iso") => ({ view, span: 0, center: [0, 0, 0] });
const round = (v: number) => Math.round(v * 1000) / 1000;
export async function request(path: string, body?: unknown) {
  const form = body instanceof FormData;
  const res = await fetch("/api/" + path, {
    method: body ? "POST" : "GET",
    headers: {
      "X-Workshop": "1",
      ...(!form && body ? { "Content-Type": "application/json" } : {}),
    },
    body: form ? body : body ? JSON.stringify(body) : undefined,
  });
  const result = await res.json().catch(() => null);
  if (!res.ok || result?.code !== 0 || !("data" in result)) {
    throw Error(result?.message || (res.ok ? "Invalid API response." : "Request failed (HTTP " + res.status + ")."));
  }
  return result.data;
}
function vector(
  data: number[],
  onChange: (next: number[]) => void,
  disabled = false,
) {
  return (
    <div className="vector">
      {data.map((n, i) => (
        <label key={i}>
          <b>{"XYZ"[i]}</b>
          <input
            disabled={disabled}
            type="number"
            step="any"
            value={Number.isNaN(n) ? "" : n}
            onChange={(e) =>
              onChange(
                data.map((v, j) => (i === j ? e.target.valueAsNumber : v)),
              )
            }
          />
        </label>
      ))}
    </div>
  );
}
function Properties({
  part,
  asset,
  commit,
}: {
  part: Part;
  asset: Asset;
  commit: (p: Record<string, unknown>) => void;
}) {
  const [pos, setPos] = useState(part.position),
    [rot, setRot] = useState(part.rotation),
    [dims, setDims] = useState(asset.dimensions),
    [lock, setLock] = useState(true);
  return (
    <>
      <h3>{asset.name}</h3>
      <small>
        {asset.locked
          ? "尺寸已锁定"
          : asset.calibrated
            ? "尺寸已确认"
            : "待校准 · 仅供参考"}
      </small>
      <h4>
        <Move3d />
        位置 <small>mm</small>
      </h4>
      {vector(pos, setPos)}
      <h4>
        <Rotate3d />
        旋转 <small>°</small>
      </h4>
      {vector(rot, setRot)}
      <button
        className="full"
        disabled={![...pos, ...rot].every(Number.isFinite)}
        onClick={() =>
          commit({ action: "pose", id: part.id, position: pos, rotation: rot })
        }
      >
        应用位姿
      </button>
      <hr />
      <h4>
        <Scan />
        模型尺寸 <small>mm</small>
        {asset.locked && <LockKeyhole />}
      </h4>
      {vector(
        dims,
        (d) => {
          const i = d.findIndex((v, k) => v !== dims[k]);
          setDims(
            lock && i >= 0 && d[i] > 0
              ? asset.dimensions.map((v) =>
                  round((v * d[i]) / asset.dimensions[i]),
                )
              : d,
          );
        },
        asset.locked,
      )}
      {!asset.locked && (
        <>
          <label className="check">
            <input
              type="checkbox"
              checked={lock}
              onChange={(e) => {
                setLock(e.target.checked);
                setDims(asset.dimensions);
              }}
            />
            等比缩放
          </label>
          <button
            className="full"
            disabled={!dims.every((v) => Number.isFinite(v) && v > 0)}
            onClick={() => {
              if (
                confirm(
                  "覆盖当前资产尺寸，所有引用该资产的实例将同步更新。确认保存？",
                )
              )
                commit({ action: "resize", dimensions: dims, id: asset.id });
            }}
          >
            保存资产尺寸
          </button>
        </>
      )}
      <hr />
      <button
        className="remove"
        onClick={() => commit({ action: "remove", id: part.id })}
      >
        <Trash2 />
        从场景移除
      </button>
    </>
  );
}
function App() {
  const [generate, openGenerator] = useState(false);
  const [s, set] = useState<State>(),
    [f, frame] = useState<Frame>(),
    [busy, pending] = useState(false),
    [notice, msg] = useState(""),
    [error, fail] = useState("");
  const [preview, show] = useState<Asset>(),
    [angle, choose] = useState("iso");
  const [measure, tool] = useState(false),
    [points, mark] = useState<number[][]>([]);
  const [offset, move] = useState<{
    dx: number;
    dy: number;
    type: "pan" | "move";
  }>();
  const wheelTimer = useRef(0),
    wheelScale = useRef(1);
  const gesture = useRef<
    | {
        type: "orbit" | "rotate" | "pan" | "move";
        x: number;
        y: number;
        last: number;
        pointerId: number;
        moved: boolean;
      }
    | undefined
  >(undefined);
  const clamp = (n: number, lo: number, hi: number) =>
    Math.min(hi, Math.max(lo, n));
  const canvas = useRef<HTMLCanvasElement>(null),
    images = useRef<HTMLImageElement[]>([]);
  const selected = s?.nodes.find((n) => n.id === f?.selected);
  const asset = (id: string) => s!.assets.find((a) => a.id === id)!;
  const camera = (): Camera =>
    f
      ? {
          azimuth: f.azimuth,
          elevation: f.elevation,
          view: f.view,
          span: f.span,
          center: f.center,
        }
      : home();
  async function guard(fn: () => Promise<void>) {
    if (busy) return;
    pending(true);
    fail("");
    msg("");
    try {
      await fn();
    } catch (e) {
      frame((current) => (current ? { ...current } : current));
      fail((e as Error).message);
    } finally {
      pending(false);
    }
  }
  async function load(
    state: State,
    cam: Camera,
    sel = "",
    pick: number[][] = [],
  ) {
    clearTimeout(wheelTimer.current);
    wheelScale.current = 1;
    if (canvas.current) canvas.current.style.transform = "";
    mark([]);
    move(undefined);
    if (!state.nodes.length) {
      frame(undefined);
      return;
    }
    const data: Frame = await request("frame", {
      ...cam,
      revision: state.revision,
      selected: sel,
      points: pick,
    });
    images.current = await Promise.all(
      [data.image, data.background, data.layer]
        .filter(Boolean)
        .map(async (v) => {
          const img = new Image();
          img.src = png(v!);
          await img.decode();
          return img;
        }),
    );
    frame(data);
  }
  async function refresh(sel = "", cam: Camera = home()) {
    const next: State = await request("state");
    set(next);
    try {
      await load(next, cam, sel);
    } catch (err) {
      frame(undefined);
      throw err;
    }
  }
  useEffect(() => {
    guard(() => refresh());
  }, []);
  function edit(body: Record<string, unknown>) {
    guard(async () => {
      const result = await request("edit", { revision: s!.revision, ...body });
      await refresh(
        result.selected ||
          (["resize", "rename", "submit"].includes(String(body.action))
            ? selected?.id
            : "") ||
          "",
        ["pose", "resize"].includes(String(body.action))
          ? camera()
          : { ...camera(), span: 0 },
      );
      if (body.action === "submit") msg("已保存组合快照，可在资产库中查看");
    });
  }
  const select = (id: string) => guard(() => load(s!, camera(), id));
  function displacement(dx: number, dy: number) {
    return f!.right.map((v, i) =>
      round(((dx * v - dy * f!.up[i]) * f!.span) / 700),
    );
  }
  useEffect(() => {
    const c = canvas.current?.getContext("2d");
    if (!c || !f) return;
    const [image, bg, layer] = images.current;
    c.clearRect(0, 0, 1000, 700);
    if (offset?.type === "pan") {
      c.drawImage(image, offset.dx, offset.dy);
      return;
    }
    c.drawImage(offset && bg ? bg : image, 0, 0);
    if (layer && offset) {
      c.save();
      c.globalAlpha = 0.68;
      c.drawImage(layer, offset.dx, offset.dy);
      c.restore();
    }
    if (layer && !offset && !measure) {
      const off = document.createElement("canvas");
      off.width = 1000;
      off.height = 700;
      const ctx = off.getContext("2d")!;
      ctx.drawImage(layer, 0, 0);
      ctx.globalCompositeOperation = "source-in";
      ctx.fillStyle = "#2970ff";
      ctx.fillRect(0, 0, 1000, 700);
      c.save();
      c.globalAlpha = 0.85;
      for (const [x, y] of [
        [-2, 0],
        [2, 0],
        [0, -2],
        [0, 2],
      ])
        c.drawImage(off, x, y);
      c.globalCompositeOperation = "destination-out";
      c.drawImage(layer, 0, 0);
      c.globalCompositeOperation = "destination-over";
      c.globalAlpha = 1;
      c.drawImage(image, 0, 0);
      c.restore();
    }
    c.strokeStyle = "#0e65ed";
    c.fillStyle = "#fff";
    c.lineWidth = 3;
    if (points.length === 2) {
      c.beginPath();
      points.forEach(([x, y]) => c.lineTo(x * 1000, y * 700));
      c.stroke();
    }
    points.forEach(([x, y]) => {
      c.beginPath();
      c.arc(x * 1000, y * 700, 6, 0, Math.PI * 2);
      c.fill();
      c.stroke();
    });
  }, [f, offset, points, measure]);
  function wheel(e: React.WheelEvent<HTMLCanvasElement>) {
    if (!f || busy || gesture.current) return;
    wheelScale.current = clamp(
      wheelScale.current * Math.exp(clamp(e.deltaY, -150, 150) * 0.0018),
      0.1,
      8,
    );
    canvas.current!.style.transform = "scale(" + 1 / wheelScale.current + ")";
    clearTimeout(wheelTimer.current);
    wheelTimer.current = window.setTimeout(() => {
      const next = clamp(f.span * wheelScale.current, 1, 999999);
      wheelScale.current = 1;
      if (canvas.current) canvas.current.style.transform = "";
      guard(() => load(s!, { ...camera(), span: next }, selected?.id));
    }, 150);
  }
  function orbitCam(dx: number, dy: number) {
    return {
      ...camera(),
      view: "orbit",
      azimuth: ((f!.azimuth ?? 0) - dx * 0.38) % 360,
      elevation: clamp((f!.elevation ?? 0) + dy * 0.38, -89.99, 89.99),
    };
  }
  const previewing = useRef(false);
  useEffect(() => {
    function clear(e: KeyboardEvent) {
      if (e.key !== "Escape" || busy || preview || generate) return;
      gesture.current = undefined;
      move(undefined);
      mark([]);
      tool(false);
      msg("");
      fail("");
      if (selected) select("");
      else if (f) frame({ ...f });
    }
    window.addEventListener("keydown", clear);
    return () => window.removeEventListener("keydown", clear);
  });

  function begin(e: React.PointerEvent) {
    if (
      !f ||
      busy ||
      wheelScale.current !== 1 ||
      gesture.current ||
      !e.isPrimary
    )
      return;
    if (measure && e.button === 0) return down(e);
    const target = dragTarget(!!selected && !measure, e.button);
    if (!target) return;
    const p = xy(e),
      x = p[0] * 1000,
      y = p[1] * 700;
    e.currentTarget.setPointerCapture(e.pointerId);
    gesture.current = {
      type: target,
      x,
      y,
      last: -Infinity,
      pointerId: e.pointerId,
      moved: false,
    };
    mark([]);
    fail("");
    msg("");
  }
  function interact(e: React.PointerEvent) {
    const g = gesture.current;
    if (!g || g.pointerId !== e.pointerId) return;
    const p = xy(e),
      dx = p[0] * 1000 - g.x,
      dy = p[1] * 700 - g.y;
    if (!g.moved && !isDrag(dx, dy)) return;
    g.moved = true;
    if (g.type === "pan" || g.type === "move") {
      move({ dx, dy, type: g.type });
      return;
    }
    const cam = g.type === "orbit" ? orbitCam(dx, dy) : camera();
    const rotation =
      g.type === "rotate" && selected
        ? rotatePart(selected.rotation, f!.right, f!.up, dx, dy)
        : undefined;
    msg(
      rotation
        ? "模型旋转 · " + rotation.join("° / ") + "°"
        : "环视 · " +
            Math.round(cam.azimuth ?? 0) +
            "° / " +
            Math.round(cam.elevation ?? 0) +
            "°",
    );
    if (performance.now() - g.last < 350 || previewing.current) return;
    g.last = performance.now();
    previewing.current = true;
    request("frame", {
      ...cam,
      interactive: true,
      revision: s!.revision,
      ...(rotation
        ? { selected: selected!.id, previewRotation: rotation }
        : {}),
    })
      .then(async (data) => {
        const img = new Image();
        img.src = png(data.image);
        await img.decode();
        if (gesture.current !== g) return;
        const ctx = canvas.current!.getContext("2d")!;
        ctx.clearRect(0, 0, 1000, 700);
        ctx.drawImage(img, 0, 0);
      })
      .catch(() => {})
      .finally(() => {
        previewing.current = false;
      });
  }
  function finish(e: React.PointerEvent) {
    const g = gesture.current;
    if (!g || g.pointerId !== e.pointerId) return;
    gesture.current = undefined;
    msg("");
    const p = xy(e),
      dx = p[0] * 1000 - g.x,
      dy = p[1] * 700 - g.y;
    if (g.type === "pan" || g.type === "move") {
      move(undefined);
      if (!isDrag(dx, dy)) return;
      const delta = displacement(dx, dy);
      if (g.type === "pan") {
        const center = translate(f!.center, delta, "pan");
        return guard(() => load(s!, { ...camera(), center }, selected?.id));
      }
      if (selected)
        edit({
          action: "pose",
          id: selected.id,
          position: translate(selected.position, delta, "move"),
          rotation: selected.rotation,
        });
      return;
    }
    if (!isDrag(dx, dy)) {
      frame({ ...f! });
      if (g.moved) return;
      const mask = document.createElement("canvas").getContext("2d")!;
      mask.drawImage(images.current[0], -g.x, -g.y);
      if (!mask.getImageData(0, 0, 1, 1).data[3]) {
        if (selected) select("");
        return;
      }
      return guard(() => load(s!, camera(), "", [[g.x / 1000, g.y / 700]]));
    }
    if (g.type === "orbit")
      return guard(() => load(s!, orbitCam(dx, dy), selected?.id));
    if (selected)
      edit({
        action: "pose",
        id: selected.id,
        position: selected.position,
        rotation: rotatePart(selected.rotation, f!.right, f!.up, dx, dy),
      });
  }
  function xy(e: React.PointerEvent) {
    const b = canvas.current!.getBoundingClientRect();
    return [(e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height];
  }
  function down(e: React.PointerEvent) {
    if (busy || !f || e.button !== 0) return;
    const p = xy(e);
    if (measure) {
      const mask = document.createElement("canvas").getContext("2d")!;
      mask.drawImage(images.current[0], -p[0] * 1000, -p[1] * 700);
      if (!mask.getImageData(0, 0, 1, 1).data[3]) {
        mark([]);
        msg("");
        fail("请点击模型表面，重新选择第一点");
        return;
      }
      fail("");
      if (points.length !== 1) {
        mark([p]);
        msg("选择第二个表面点");
        return;
      }
      const pair = [points[0], p];
      mark([]);
      guard(async () => {
        const m = await request("frame", {
          revision: s!.revision,
          ...camera(),
          points: pair,
        });
        mark(pair);
        msg(m.distance + " mm" + (m.calibrated ? "" : " · 未校准，仅供参考"));
      });
      return;
    }
  }
  function upload(file: File) {
    const name = prompt("项目内唯一名称", file.name.replace(/\.(glb|urdf|zip)$/i, ""));
    if (!name) return;
    guard(async () => {
      const form = new FormData();
      form.append("file", file);
      form.append("name", name);
      form.append("revision", String(s!.revision));
      await request("upload", form);
      await refresh();
      msg("已入库，点击资产右侧 + 添加至场景");
    });
  }
  const judge = s?.role === "judge";
  return (
    <main aria-busy={busy}>
      <header>
        <div className="brand">
          <span>
            <Boxes />
          </span>
          Robotic Workshop
        </div>
        <ChevronRight /> <strong>场景编辑器</strong>
        {s?.demo && <em>本机演示</em>}
        <div className="spacer" />
        {!judge && (
          <button onClick={() => openGenerator(true)}>
            <Plus />
            生成模型
          </button>
        )}
        <small>
          <Check />
          自动保存 · R{s?.revision ?? 0}
        </small>
        <button title="刷新" onClick={() => guard(() => refresh())}>
          <RefreshCw />
        </button>
        {!judge && (
          <button
            className="primary"
            disabled={!s?.nodes.length || busy}
            onClick={() => {
              const name = prompt("组合名称（项目内唯一）");
              if (name) edit({ action: "submit", name });
            }}
          >
            <Boxes />
            提交组合
          </button>
        )}
      </header>
      <section>
        <aside>
          <div className="title">
            <Box />
            资产库 <em>{s?.assets.length || 0}</em>
            <div className="spacer" />
            {!judge && (
              <label title="上传 GLB、URDF 或包含网格的 URDF ZIP" className="upload">
                <Upload />
                <input
                  type="file"
                  accept=".glb,.urdf,.zip"
                  hidden
                  onChange={(e) => {
                    if (e.target.files?.[0]) upload(e.target.files[0]);
                    e.target.value = "";
                  }}
                />
              </label>
            )}
          </div>
          {s?.assets.map((a) => (
            <div className="asset" key={a.id}>
              <button
                className="item"
                onClick={() => {
                  show(a);
                  choose("iso");
                }}
              >
                <img
                  alt=""
                  src={"/api/preview/" + a.id + "/iso?v=" + a.version}
                />
                <span>
                  {a.name}
                  <small>
                    {a.source === "assembly"
                      ? "组合快照"
                      : a.locked
                        ? "标准件"
                        : "单体模型"}
                  </small>
                </span>
              </button>
              {!judge && (
                <button
                  title="添加到场景"
                  onClick={() => edit({ action: "add", id: a.id })}
                >
                  <Plus />
                </button>
              )}
            </div>
          ))}
          {!judge && (
            <>
              <hr />
              <div className="title">
                <Layers />
                场景实例<em>{s?.nodes.length || 0}</em>
              </div>
              {s?.nodes.map((n, i) => (
                <button
                  key={n.id}
                  className={"node " + (selected?.id === n.id ? "active" : "")}
                  onClick={() => select(n.id)}
                >
                  <Box />
                  {asset(n.asset).name} <small>#{i + 1}</small>
                  {asset(n.asset).locked && <LockKeyhole />}
                </button>
              ))}
            </>
          )}
        </aside>
        <article>
          <nav>
            <button
              className={!measure ? "active" : ""}
              onClick={() => {
                tool(false);

                mark([]);
                msg("");
              }}
            >
              <MousePointer2 />
              选择
            </button>
            <button
              className={measure ? "active" : ""}
              onClick={() => {
                tool(true);

                mark([]);
                msg("依次点击两个模型表面点");
              }}
            >
              <Ruler />
              量测
            </button>
            <i />
            <button
              disabled={!s?.canUndo}
              title="撤销位姿或增删"
              onClick={() => edit({ action: "undo" })}
            >
              <Undo2 />
            </button>
            <button
              disabled={!s?.canRedo}
              title="重做"
              onClick={() => edit({ action: "redo" })}
            >
              <Redo2 />
            </button>
          </nav>
          {f ? (
            <>
              <canvas
                width="1000"
                height="700"
                ref={canvas}
                onWheel={wheel}
                onContextMenu={(e) => e.preventDefault()}
                onPointerDown={begin}
                onPointerMove={interact}
                onPointerUp={finish}
                onPointerCancel={() => {
                  gesture.current = undefined;

                  msg("");
                  frame({ ...f });
                  move(undefined);
                }}
                style={{
                  cursor: measure
                    ? "crosshair"
                    : offset
                      ? "grabbing"
                      : selected
                        ? "grab"
                        : "pointer",
                }}
              />
              <div className="views">
                {Object.entries(views).map(([k, v]) => (
                  <button
                    key={k}
                    className={k === f.view ? "active" : ""}
                    onClick={() => guard(() => load(s!, home(k), selected?.id))}
                  >
                    {v}
                  </button>
                ))}
              </div>
              <div className="zoom">
                {[0.8, 1.25, 0].map((z) => (
                  <button
                    key={z}
                    title={z === 0 ? "适应画布" : z < 1 ? "放大" : "缩小"}
                    onClick={() =>
                      guard(() =>
                        load(
                          s!,
                          { ...camera(), span: z * f.span },
                          selected?.id,
                        ),
                      )
                    }
                  >
                    {!z ? <Maximize2 /> : z < 1 ? <Plus /> : <Minus />}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <div className="empty">
              <Focus size={38} />
              <h3>
                {busy
                  ? "正在生成画面…"
                  : judge
                    ? "选择组合查看预览"
                    : "从资产库添加模型"}
              </h3>
              {s?.demo && !s.assets.length && (
                <button
                  className="primary"
                  onClick={() => edit({ action: "demo" })}
                >
                  载入示例工作站
                </button>
              )}
            </div>
          )}
          <footer>
            {busy
              ? "处理中…"
              : error ||
                notice ||
                (measure
                  ? "依次点击模型表面两点"
                  : offset?.type === "pan"
                    ? "平移视图"
                    : offset
                      ? "移动预览 · Δ " +
                        displacement(offset.dx, offset.dy).join(" / ") +
                        " mm"
                      : selected
                        ? "左键旋转模型 · 右键平移模型 · 滚轮缩放画布 · 点空白取消选择"
                        : "单击选中模型 · 左键旋转视图 · 右键平移视图 · 滚轮缩放画布")}
          </footer>
        </article>
        <aside className="right">
          <div className="title">
            <Move3d />
            属性
          </div>
          {selected ? (
            <Properties
              key={selected.id + s!.revision}
              part={selected}
              asset={asset(selected.asset)}
              commit={edit}
            />
          ) : (
            <p>选中场景中的模型后，可以调整位置、旋转和尺寸。</p>
          )}
        </aside>
      </section>
      {generate && (
        <Generate
          request={request}
          close={() => openGenerator(false)}
          refresh={() => refresh()}
        />
      )}{" "}
      {preview && (
        <div className="overlay">
          <div className="modal">
            <div className="title">
              {preview.name}
              <div className="spacer" />
              {!judge && (
                <button
                  title="重命名"
                  onClick={() => {
                    const name = prompt("新名称", preview.name);
                    if (name) {
                      show(undefined);
                      edit({ action: "rename", id: preview.id, name });
                    }
                  }}
                >
                  <Pencil />
                </button>
              )}
              <button onClick={() => show(undefined)}>
                <X />
              </button>
            </div>
            <img
              src={
                "/api/preview/" +
                preview.id +
                "/" +
                angle +
                "?v=" +
                preview.version
              }
            />
            <div>
              {Object.entries(views).map(([k, v]) => (
                <button
                  key={k}
                  className={k === angle ? "active" : ""}
                  onClick={() => choose(k)}
                >
                  {v}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
import { Workshop } from "./Workshop";
createRoot(document.getElementById("root")!).render(
  location.search === "?legacy" ? <App /> : <Workshop request={request} />
);
