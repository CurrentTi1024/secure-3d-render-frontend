import {
  fabEquipmentOutline,
  fabExampleNames,
  fabExampleView,
} from "./fab-example-art.mjs";
import { previewViews } from "../shared/preview-views.ts";
import type { Asset, Draft, Part, RequestFn, Task } from "../shared/types";
import type { WorkshopMediaResolver } from "../shared/workshop-media";

const pngPrefix = "data:image/png;base64,";
const blank =
  pngPrefix +
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aCd0AAAAASUVORK5CYII=";
const base = {
  version: 1,
  locked: false,
  editable: false,
  availableViews: previewViews.map(([id]) => id),
};
const machine: Asset = {
  ...base,
  id: "demo-machine",
  name: fabExampleNames.machine,
  source: "image",
  dimensions: [1138, 1706, 896],
};
const gripper: Asset = {
  ...base,
  id: "demo-gripper",
  name: fabExampleNames.gripper,
  source: "text",
  dimensions: [278, 189, 128],
  links: ["base", "finger"],
  controls: [
    { name: "夾爪開合", type: "revolute", lower: 0, upper: 0.7, default: 0 },
  ],
};
const arm: Asset = {
  ...base,
  id: "demo-arm",
  availableViews: previewViews.filter(([id]) => id !== "iso").map(([id]) => id),
  name: fabExampleNames.arm,
  source: "library",
  locked: true,
  dimensions: [580, 820, 400],
  category: "arm",
  vendor: "demo-robotics",
  vendorName: "Workshop Robotics",
  links: ["base", "flange"],
  controls: ["J1", "J2", "J3", "J4", "J5", "J6"].map((name) => ({
    name,
    type: "revolute",
    lower: -Math.PI,
    upper: Math.PI,
    default: 0,
  })),
};
const assembly: Asset = {
  ...base,
  id: "demo-assembly",
  name: fabExampleNames.assembly,
  source: "assembly",
  editable: true,
  dimensions: [1900, 1706, 1050],
};
const fixtures = [machine, gripper, arm, assembly];
const vendors = [{ id: "demo-robotics", name: "Workshop Robotics" }];
const taskAsset = (id: string) => (id === "demo-text" ? gripper : machine);
const job = (id: string, saved = false): Task => ({
  id,
  kind: id === "demo-text" ? "text" : "image",
  name: taskAsset(id).name,
  status: saved ? "saved" : "ready",
  stage: "ready",
  availableViews: previewViews.map(([id]) => id),
  ...(saved
    ? { previewAssetId: taskAsset(id).id, previewAssetVersion: 1 }
    : {}),
});
const part = (a: Asset, id = a.id): Part => ({
  id,
  assetId: a.id,
  assetVersion: a.version,
  name: a.name,
  positionMm: [0, 0, 0],
  rotationDeg: [0, 0, 0],
  parentId: "",
  linkId: "",
  joints: {},
});
type Snapshot = {
  assets: Asset[];
  tasks: Task[];
  drafts: Record<string, Part[]>;
  revision: number;
};
type Query = Record<string, unknown>;
function snapshot(step: number): Snapshot {
  const assets = structuredClone([
    arm,
    ...(step >= 5 ? [machine] : []),
    ...(step >= 9 ? [gripper] : []),
    ...(step >= 11 ? [assembly] : []),
  ]);
  const tasks = [
    ...(step >= 2 ? [job("demo-image", step >= 5)] : []),
    ...(step >= 6 ? [job("demo-text", step >= 9)] : []),
  ];
  const machineNode = part(machine, "machine"),
    armNode = part(arm, "arm"),
    tool = part(gripper, "gripper");
  if (step >= 5)
    machineNode.dimensionsMm = machine.dimensions.map((n) => (n * 1200) / 1138);
  if (step >= 9) {
    tool.dimensionsMm = gripper.dimensions.map((n) => (n * 325) / 278);
    tool.joints["夾爪開合"] = 0.2;
  }
  if (step >= 13) {
    armNode.positionMm = [380, 0, 190];
    armNode.rotationDeg = [0, 0, 30];
  }
  if (step >= 14) {
    tool.parentId = "arm";
    tool.linkId = "flange";
  }
  if (step >= 15) {
    armNode.joints.J1 = 0.436332;
    armNode.joints.J2 = -0.523599;
  }
  return {
    assets,
    tasks,
    revision: 1,
    drafts: {
      [machine.id]: [machineNode],
      [gripper.id]: [tool],
      [arm.id]: [part(arm)],
      [assembly.id]: [
        ...(step >= 11 ? [machineNode, armNode] : []),
        ...(step >= 12 ? [tool] : []),
      ],
    },
  };
}

const bounded = (n: number, min: number, max: number) =>
  Math.min(max, Math.max(min, n));
function bitmap(
  draw: (context: CanvasRenderingContext2D) => void,
  width = 1000,
  height = 700,
) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return blank;
  draw(ctx);
  return canvas.toDataURL("image/png");
}
function fixtureAnchor(
  context: CanvasRenderingContext2D,
  row: Part,
  index: number,
  view: string,
  nodes: Part[],
) {
  const p = row.positionMm,
    type = row.assetId;
  const side = view === "left" || view === "right",
    reverse = view === "back" || view === "left";
  const scale = Math.min(
    1.24,
    Math.max(
      0.74,
      (row.dimensionsMm?.[0] ??
        (type === machine.id ? 1138 : type === arm.id ? 580 : 278)) /
        (type === machine.id ? 1138 : type === arm.id ? 580 : 278),
    ),
  );
  const parent = nodes.find(
    (n) => n.id === row.parentId && n.assetId === arm.id,
  );
  const angle = (((parent?.rotationDeg?.[2] ?? 0) * Math.PI) / 180) * 0.27;
  const flangeX = 146 + (parent?.joints.J1 ?? 0) * 98;
  const flangeY = -88 + (parent?.joints.J2 ?? 0) * 77;
  const x =
    (parent
      ? 180 +
        bounded((parent.positionMm[side ? 2 : 0] || 0) * 0.18, -180, 180) +
        Math.cos(angle) * flangeX -
        Math.sin(angle) * flangeY
      : index === 0
        ? 0
        : index === 1
          ? 180
          : 220) + bounded((p[side ? 2 : 0] || 0) * 0.18, -180, 180);
  const y =
    (parent
      ? -bounded((parent.positionMm[1] || 0) * 0.18, -140, 140) +
        Math.sin(angle) * flangeX +
        Math.cos(angle) * flangeY
      : index === 2
        ? 74
        : 0) - bounded((p[1] || 0) * 0.18, -140, 140);
  context.translate((reverse ? -1 : 1) * x, y);
  context.rotate((((row.rotationDeg?.[2] ?? 0) * Math.PI) / 180) * 0.27);
  context.scale((reverse ? -1 : 1) * scale * (side ? 0.65 : 1), scale);
  if (type === machine.id) {
    context.fillStyle = "#546678";
    context.fillRect(-160, -130, 298, 240);
    context.fillStyle = "#9aabb9";
    context.fillRect(-147, -118, 270, 212);
    context.fillStyle = "#345568";
    context.fillRect(-118, -90, 164, 100);
    context.fillStyle = "#d6e5ea";
    context.fillRect(68, -84, 45, 65);
    context.fillStyle = "#e7f0f0";
    context.fillRect(-125, 30, 231, 45);
    context.fillStyle = "#7696a5";
    context.fillRect(-113, 45, 179, 5);
    for (const x of [-144, 110]) {
      context.fillStyle = "#3a5160";
      context.fillRect(x, 109, 18, 20);
    }
  } else if (type === arm.id) {
    const q = row.joints.J1 ?? 0,
      q2 = row.joints.J2 ?? 0;
    context.fillStyle = "#344456";
    context.fillRect(-54, 91, 112, 34);
    context.lineWidth = 38;
    context.lineJoin = context.lineCap = "round";
    context.strokeStyle = "#405c77";
    context.beginPath();
    context.moveTo(0, 96);
    context.lineTo(-19, -11);
    context.lineTo(56 + q * 65, -116 + q2 * 47);
    context.lineTo(146 + q * 98, -88 + q2 * 77);
    context.stroke();
    context.lineWidth = 23;
    context.strokeStyle = "#9cc3e1";
    context.stroke();
    for (const [x, y] of [
      [-19, -11],
      [56 + q * 65, -116 + q2 * 47],
      [146 + q * 98, -88 + q2 * 77],
    ]) {
      context.fillStyle = "#4c6a88";
      context.beginPath();
      context.arc(x, y, 19, 0, Math.PI * 2);
      context.fill();
    }
  } else {
    const spread = 25 + (row.joints["夾爪開合"] ?? 0) * 30;
    context.fillStyle = "#465a6b";
    context.fillRect(-34, -29, 68, 60);
    context.fillStyle = "#8cb4cf";
    context.fillRect(-24, -31, 48, 28);
    context.lineWidth = 14;
    context.lineJoin = context.lineCap = "round";
    context.strokeStyle = "#7096a8";
    for (const sign of [-1, 1]) {
      context.beginPath();
      context.moveTo(sign * 16, 22);
      context.lineTo(sign * spread, 68);
      context.lineTo(sign * (spread + 18), 74);
      context.stroke();
    }
  }
}
function sceneImage(
  nodes: Part[],
  view = "iso",
  only?: string,
  except?: string,
) {
  return bitmap((context) => {
    nodes.forEach((row, index) => {
      if ((only && row.id !== only) || row.id === except) return;
      context.save();
      context.translate(
        nodes.length > 1 && view !== "top" ? 398 : 500,
        view === "bottom" ? 400 : 355,
      );
      if (view === "top" || view === "bottom")
        context.transform(1, 0, view === "top" ? 0.2 : -0.2, 0.65, 0, 0);
      else if (view === "iso" || view === "orbit")
        context.transform(1, 0.06, -0.14, 0.93, 0, 0);
      fixtureAnchor(context, row, index, view, nodes);
      context.restore();
    });
  });
}

export interface DemoTransport {
  request: RequestFn;
  media: WorkshopMediaResolver;
  restore(step: number): void;
}
function localPath(path: string) {
  if (!path || path.startsWith("/") || /[\\#]/u.test(path))
    throw Error("Unsupported demo path.");
  const url = new URL("/" + path, "https://workshop-demo.invalid");
  if (url.pathname.includes("..")) throw Error("Unsupported demo path.");
  return url;
}
export function createDemoTransport(): DemoTransport {
  let state = snapshot(0);
  const memo = new Map<string, string>();
  const find = (id: string) =>
    state.assets.find((a) => a.id === id) ?? fixtures.find((a) => a.id === id);
  const nodesFor = (id: string) => state.drafts[id] ?? [];
  const restore = (step: number) => {
    state = snapshot(bounded(Math.trunc(step) || 0, 0, 18));
    memo.clear();
  };
  const media: WorkshopMediaResolver = (path) => {
    if (!path.startsWith("/api/")) return blank;
    const cache = memo.get(path);
    if (cache) return cache;
    const u = localPath(path.slice(5));
    const m =
      /^\/(?:preview\/([^/]+)\/([^/]+)|thumb\/([^/]+)|jobs\/([^/]+)\/preview\/([^/]+))$/u.exec(
        u.pathname,
      );
    if (!m) return blank;
    if (m[4] && !["demo-image", "demo-text"].includes(m[4])) return blank;
    const id = m[1] ?? m[3] ?? taskAsset(m[4]).id;
    const view = m[2] ?? m[5] ?? "iso";
    if (!find(id)) return blank;
    const kind =
      id === machine.id
        ? "machine"
        : id === gripper.id
          ? "gripper"
          : id === arm.id
            ? "arm"
            : undefined;
    const next =
      (kind && fabExampleView(kind, view)) || sceneImage(nodesFor(id), view);
    memo.set(path, next);
    return next;
  };
  function updateAsset(asset: Asset) {
    state.assets = [...state.assets.filter((a) => a.id !== asset.id), asset];
    state.revision++;
    memo.clear();
  }
  const request: RequestFn = async <T>(
    path: string,
    body?: unknown,
    options?: { signal?: AbortSignal },
  ) => {
    options?.signal?.throwIfAborted();
    const u = localPath(path);
    const q = u.searchParams;
    const args = (body ?? {}) as Query;
    const rest = decodeURIComponent(u.pathname);
    const reply = (value: unknown) => structuredClone(value) as T;
    if (rest === "/access" && !body) return reply({ role: "owner" });
    if (rest === "/library/taxonomy" && !body)
      return reply({ categories: [], vendors });
    if (rest === "/catalog" && !body) {
      const group = q.get("scope"),
        needle = (q.get("query") ?? "").trim().toLocaleLowerCase();
      const assets = state.assets.filter(
        (a) =>
          a.id !== q.get("exclude") &&
          (!needle || a.name.toLocaleLowerCase().includes(needle)) &&
          (group === "all" ||
            (group === "single" && !a.editable && a.source !== "library") ||
            group === a.source),
      );
      const category = q.get("category"),
        filter = q.getAll("vendor");
      const filtered = assets.filter(
        (a) =>
          (!category || category === a.category) &&
          (!filter.length || filter.includes(a.vendor ?? "unclassified")),
      );
      const size = Number(q.get("pageSize")) || 9,
        page = Math.max(1, Number(q.get("page")) || 1);
      return reply({
        items: filtered.slice((page - 1) * size, page * size),
        total: filtered.length,
        revision: state.revision,
        pageSize: size,
        vendors: group === "library" ? vendors : undefined,
        vendorFacets:
          group === "library"
            ? vendors.filter((v) =>
                assets.some(
                  (a) =>
                    a.vendor === v.id && (!category || a.category === category),
                ),
              )
            : undefined,
      });
    }
    const catalog = /^\/catalog\/(demo-[a-z]+)$/u.exec(rest);
    if (catalog && !body && find(catalog[1])) return reply(find(catalog[1]));
    if (rest === "/tasks" && !body) {
      const status = q.get("status"),
        kind = q.get("kind") ?? q.get("source");
      const counts = Object.fromEntries(
        ["ready", "saved", "discarded", "pending", "failed"].map((status) => [
          status,
          state.tasks.filter((t) => t.status === status).length,
        ]),
      );
      const items = state.tasks.filter(
        (t) => (!status || status === t.status) && (!kind || kind === t.kind),
      );
      return reply({
        items,
        total: items.length,
        activeTotal: 0,
        counts,
        revision: state.revision,
      });
    }
    const task =
      /^\/jobs\/(demo-image|demo-text)(?:\/(decide|retry|sync))?$/u.exec(rest);
    if (task) {
      const prior = state.tasks.find((t) => t.id === task[1]);
      if (!prior) throw Error("Demo task unavailable.");
      if (!body && !task[2]) return reply(prior);
      if (body && task[2] === "decide") {
        const a = {
          ...taskAsset(prior.id),
          name:
            typeof args.name === "string" && args.name.trim()
              ? args.name.trim()
              : prior.name,
        };
        const saved = args.action === "save";
        if (saved) updateAsset(a);
        state.tasks = state.tasks.map((t) =>
          t.id === prior.id
            ? {
                ...job(prior.id, saved),
                name: a.name,
                status: saved ? "saved" : "discarded",
              }
            : t,
        );
        return reply({ assetId: saved ? a.id : undefined });
      }
      if (body && ["retry", "sync"].includes(task[2])) return reply(prior);
    }
    if (rest === "/segment" && body) {
      const mask = bitmap(
        (c) => {
          c.fillStyle = "rgba(19, 40, 59, .64)";
          c.fill(
            new Path2D("M0 0H880V500H0Z " + fabEquipmentOutline),
            "evenodd",
          );
          const model = new Path2D(fabEquipmentOutline);
          c.fillStyle = "rgba(46, 227, 164, .39)";
          c.fill(model);
          c.strokeStyle = "#58ffbe";
          c.lineWidth = 5;
          c.setLineDash([10, 6]);
          c.stroke(model);
        },
        880,
        500,
      ).slice(pngPrefix.length);
      return reply({ mask, preview: mask });
    }
    if (
      rest === "/generate" &&
      body &&
      (args.kind === "image" || args.kind === "text")
    ) {
      const id = "demo-" + args.kind;
      const created = {
        ...job(id),
        name: typeof args.name === "string" ? args.name : taskAsset(id).name,
      };
      state.tasks = [created, ...state.tasks.filter((t) => t.id !== id)];
      return reply(created);
    }
    const draft = /^\/drafts\/(demo-[a-z]+)$/u.exec(rest);
    if (draft && !body) {
      const asset = find(draft[1]);
      if (!asset) throw Error("Demo draft unavailable.");
      const instances = nodesFor(asset.id);
      const sources = [...new Set(instances.map((n) => n.assetId))]
        .map(find)
        .filter((a): a is Asset => !!a);
      return reply({
        asset,
        revision: state.revision,
        scene: { schemaVersion: 1, instances },
        sources,
      } satisfies Draft);
    }
    if (rest === "/drafts/frame" && body) {
      const scene = args.scene as Draft["scene"];
      const points = (args.points ?? []) as number[][];
      const selected =
        points.length === 1
          ? (scene.instances[0]?.id ?? "")
          : typeof args.selected === "string"
            ? args.selected
            : "";
      const view = typeof args.view === "string" ? args.view : "iso";
      const image = sceneImage(scene.instances, view).slice(pngPrefix.length);
      return reply({
        image,
        frameSeq: args.frameSeq,
        selected,
        view,
        span: Number(args.span) || 2000,
        center: args.center ?? [0, 0, 0],
        azimuth: args.azimuth ?? 0,
        elevation: args.elevation ?? 0,
        right: [1, 0, 0],
        up: [0, 1, 0],
        calibrated: true,
        ...(points.length === 2
          ? {
              distance:
                Math.hypot(
                  points[0][0] - points[1][0],
                  points[0][1] - points[1][1],
                ) * 2000,
            }
          : {}),
        ...(selected
          ? {
              layer: sceneImage(scene.instances, view, selected).slice(
                pngPrefix.length,
              ),
              background: sceneImage(
                scene.instances,
                view,
                undefined,
                selected,
              ).slice(pngPrefix.length),
            }
          : {}),
      });
    }
    if (
      rest === "/drafts/save" &&
      body &&
      (args.kind === "single" || args.kind === "assembly")
    ) {
      const a = args.kind === "assembly" ? assembly : find(String(args.id));
      if (!a) throw Error("Demo draft unavailable.");
      const scene = args.scene as Draft["scene"];
      state.drafts[a.id] = structuredClone(scene.instances);
      updateAsset({
        ...a,
        name:
          typeof args.name === "string" && args.name.trim()
            ? args.name.trim()
            : a.name,
      });
      return reply({ id: a.id, revision: state.revision });
    }
    throw Error("This action is unavailable in the demonstration.");
  };
  return { request, media, restore };
}
