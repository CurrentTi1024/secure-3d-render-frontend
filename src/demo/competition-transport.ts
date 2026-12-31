import type { AccessContext, AssetSummary } from "../shared/request";
import type { Part } from "../shared/types";
import type { RequestOptions } from "../shared/stage-http";
import { previewViews } from "../shared/preview-views.ts";
import { fabExampleNames } from "./fab-example-art.mjs";
import { sceneImage } from "./fixture-transport.ts";
import { drawFixtureScene } from "./fixture-raster.mjs";

const uuid = (n: number) =>
  "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
export const demoIds = {
  machine: uuid(1),
  gripper: uuid(2),
  arm: uuid(3),
  assembly: uuid(4),
};
const views = previewViews.map(([id]) => id);
const timestamp = "2026-12-29T00:00:00Z";
const common = {
  calibrated: true,
  editable: true,
  locked: false,
  revision: 0,
  createdAt: timestamp,
  updatedAt: timestamp,
  updatedBy: "DEMO",
  isDeleted: false,
  isCompetitionRegistered: false,
  availableViews: views,
};
const machine: AssetSummary = {
  ...common,
  id: demoIds.machine,
  kind: "single",
  source: "ai",
  name: "SINGLE-" + fabExampleNames.machine,
  format: "glb",
  dimensionsMm: [1138, 1706, 896],
  controls: [],
  links: [],
};
const gripper: AssetSummary = {
  ...common,
  id: demoIds.gripper,
  kind: "single",
  source: "ai",
  name: "SINGLE-" + fabExampleNames.gripper,
  format: "urdf",
  dimensionsMm: [278, 189, 128],
  links: ["base", "finger"],
  controls: [
    { name: "夾爪開合", type: "revolute", lower: 0, upper: 0.7, default: 0 },
  ],
};
const arm: AssetSummary = {
  ...common,
  id: demoIds.arm,
  kind: "single",
  source: "library",
  name: fabExampleNames.arm,
  format: "urdf",
  dimensionsMm: [580, 820, 400],
  locked: true,
  editable: false,
  categoryId: "arm",
  vendorId: "demo-robotics",
  links: ["base", "flange"],
  mountPoints: [{ linkId: "flange", kind: "flange" }],
  controls: ["J1", "J2", "J3", "J4", "J5", "J6"].map((name) => ({
    name,
    type: "revolute",
    lower: -Math.PI,
    upper: Math.PI,
    default: 0,
  })),
  status: "published",
  visible: true,
  availableViews: views,
};
const assembly: AssetSummary = {
  ...common,
  id: demoIds.assembly,
  kind: "assembly",
  source: "assembly",
  format: "urdf",
  name: "ASSEMBLY-" + fabExampleNames.assembly,
  dimensionsMm: [1900, 1706, 1050],
  links: [],
  controls: [],
};
type Vec = [number, number, number];
type Row = {
  id: string;
  assetId: string;
  assetRevision: number;
  name: string;
  positionMm: Vec;
  rotationDeg: Vec;
  dimensionsMm?: Vec;
  joints: Record<string, number>;
  parentId: string | null;
  linkId: string | null;
};
const row = (asset: AssetSummary, id: string): Row => ({
  id,
  assetId: asset.id,
  assetRevision: asset.revision,
  name: asset.name,
  positionMm: [0, 0, 0],
  rotationDeg: [0, 0, 0],
  joints: {},
  parentId: null,
  linkId: null,
});
const scene = (instances: Row[]) => ({ schemaVersion: 1, instances });
const calibrated = (asset: AssetSummary, x: number) =>
  asset.dimensionsMm!.map((v) => (v * x) / asset.dimensionsMm![0]) as Vec;
const imageJob = "demo-image",
  textJob = "demo-text";
const jobAsset = (id: string) => (id === textJob ? gripper : machine);
type Job = {
  jobId: string;
  name: string;
  sourceType: "image" | "text";
  phase: "pending_review" | "saved" | "discarded";
  attemptNo: number;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  canRetry: false;
  availableViews: typeof views;
};
const job = (id: string, saved: boolean): Job => ({
  jobId: id,
  name: jobAsset(id).name,
  sourceType: id === textJob ? "text" : "image",
  phase: saved ? "saved" : "pending_review",
  attemptNo: 1,
  createdBy: "DEMO",
  createdAt: timestamp,
  updatedAt: timestamp,
  canRetry: false,
  availableViews: views,
});
const mapped = (rows: Row[]): Part[] =>
  rows.map((r) => ({
    ...r,
    assetId: Object.entries(demoIds).find(([, id]) => id === r.assetId)?.[0]
      ? "demo-" + Object.entries(demoIds).find(([, id]) => id === r.assetId)![0]
      : r.assetId,
    assetVersion: r.assetRevision,
    parentId: r.parentId ?? "",
    linkId: r.linkId ?? "",
  }));
const png = (canvas: HTMLCanvasElement) =>
  canvas.toDataURL("image/png").split(",")[1];
function canvas(width: number, height: number) {
  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  return c;
}
async function decode(uri: string) {
  const img = new Image();
  img.src = uri;
  await img.decode();
  return img;
}
async function raster(uri: string, width?: number, height?: number) {
  const img = await decode(uri);
  const c = canvas(width ?? img.naturalWidth, height ?? img.naturalHeight);
  c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
  return c;
}
const blob = (c: HTMLCanvasElement) =>
  new Promise<Blob>((resolve, reject) =>
    c.toBlob(
      (v) => (v ? resolve(v) : reject(Error("Synthetic image unavailable"))),
      "image/png",
    ),
  );
const resultRaster = async (
  rows: Row[],
  view: string,
  width = 1000,
  height = 700,
  only?: string,
  except?: string,
  camera?: { azimuth?: number; elevation?: number },
) =>
  sceneImage(mapped(rows), view, only, except, width, height, camera).split(
    ",",
  )[1];

/** All three different authored views share exactly the original industrial
 * EFEM cabinet. Alpha masks derive from that same source raster. */
function sampleLayer(angle: string, width: number, height: number) {
  const view = angle.includes("left")
    ? "left"
    : angle.includes("right")
      ? "right"
      : "iso";
  return drawFixtureScene(
    mapped([row(machine, "sample-machine")]),
    view,
    width,
    height,
  );
}
export async function sampleFiles(max = 3) {
  const names = ["EFEM-iso.png", "EFEM-left.png", "EFEM-right.png"].slice(
    0,
    max,
  );
  return Promise.all(
    names.map(async (name) => {
      const c = canvas(880, 500),
        ctx = c.getContext("2d")!;
      const gradient = ctx.createLinearGradient(0, 0, 0, 500);
      gradient.addColorStop(0, "#c8d2df");
      gradient.addColorStop(0.56, "#e9eff4");
      gradient.addColorStop(1, "#acb9c7");
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, 880, 500);
      // Restrained industrial cleanroom backdrop, no cartoon labels or decoration.
      ctx.fillStyle = "#eef3f7";
      ctx.fillRect(0, 0, 880, 54);
      ctx.fillStyle = "#f9fcff";
      ctx.fillRect(42, 17, 316, 12);
      ctx.fillRect(522, 17, 316, 12);
      ctx.strokeStyle = "#a8b5c5";
      ctx.lineWidth = 1.2;
      for (let x = 20; x <= 880; x += 167) {
        ctx.beginPath();
        ctx.moveTo(x, 54);
        ctx.lineTo(x, 325);
        ctx.stroke();
      }
      ctx.fillStyle = "#d8e2e8";
      ctx.fillRect(0, 325, 880, 175);
      ctx.strokeStyle = "#adbcca";
      for (let x = -500; x < 1400; x += 145) {
        ctx.beginPath();
        ctx.moveTo(440 + (x - 440) * 0.25, 325);
        ctx.lineTo(x, 500);
        ctx.stroke();
      }
      for (let y = 346; y < 500; y += 30) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(880, y);
        ctx.stroke();
      }
      // The photograph and segmentation mask contain the same cabinet silhouette.
      ctx.save();
      ctx.filter = "blur(15px)";
      ctx.fillStyle = "#40526856";
      ctx.beginPath();
      ctx.ellipse(440, 446, 190, 20, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.drawImage(sampleLayer(name, 880, 500), 0, 0);
      return new File([await blob(c)], name, { type: "image/png" });
    }),
  );
}

const bytes = (n: number) =>
  new Uint8Array([
    (n >>> 24) & 255,
    (n >>> 16) & 255,
    (n >>> 8) & 255,
    n & 255,
  ]);
function chunk(kind: string, data: Uint8Array) {
  const type = new TextEncoder().encode(kind);
  let crc = 0xffffffff;
  for (const part of [type, data])
    for (const v of part) {
      crc ^= v;
      for (let i = 0; i < 8; i++)
        crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  const b = new Uint8Array(data.length + 12);
  b.set(bytes(data.length));
  b.set(type, 4);
  b.set(data, 8);
  b.set(bytes((crc ^ 0xffffffff) >>> 0), 8 + data.length);
  return b;
}
/** Current segmentation contract requires an 8-bit grayscale PNG, never RGBA. */
async function grayscaleMask(width: number, height: number, angle: string) {
  const raw = new Uint8Array((width + 1) * height);
  const layer = sampleLayer(angle, width, height);
  const rgba = layer.getContext("2d")!.getImageData(0, 0, width, height).data;
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      raw[y * (width + 1) + x + 1] =
        rgba[(y * width + x) * 4 + 3] > 128 ? 255 : 0;
  const compressed = new Uint8Array(
    await new Response(
      new Blob([raw]).stream().pipeThrough(new CompressionStream("deflate")),
    ).arrayBuffer(),
  );
  const ihdr = new Uint8Array(13);
  ihdr.set(bytes(width));
  ihdr.set(bytes(height), 4);
  ihdr[8] = 8;
  const file = new Blob([
    new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", compressed),
    chunk("IEND", new Uint8Array()),
  ]);
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}
export function createCompetitionTransport(actual: AccessContext) {
  const max = Math.max(
    2,
    Math.min(16, actual.features?.multiImageMaxImages ?? 16),
  );
  const imageMaxBytes = actual.mediaLimits?.imageMaxBytes ?? 10_000_000;
  // Only the isolated educational identity gets the simulated capability.
  // No live workspace or real actor details are copied into sample fixtures.
  const permissions = {
    canRead: true,
    canEdit: true,
    canSubmitRegistration: actual.permissions.canSubmitRegistration,
  };
  const context: AccessContext = {
    actorNt: "DEMO",
    actorName: "示範隊伍",
    isAdmin: false,
    libraryAdmin: false,
    permissions,
    activeTeamId: "competition-demo",
    workspaces: [
      { teamId: "competition-demo", teamName: "示範隊伍", role: permissions },
    ],
    editorLimits: actual.editorLimits,
    runtimeLimits: actual.runtimeLimits ?? {
      promptCheckTimeoutMs: 390000,
      editorFrameTimeoutMs: 75000,
      editorSaveTimeoutMs: 240000,
    },
    mediaLimits: {
      imageFileTypes: [
        { mimeType: "image/jpeg", extensions: [".jpg", ".jpeg"] },
        { mimeType: "image/png", extensions: [".png"] },
      ],
      videoFileTypes: [
        { mimeType: "video/mp4", extensions: [".mp4"] },
        { mimeType: "video/webm", extensions: [".webm"] },
      ],
      interactiveRetryBaseSeconds: 10,
      imageMaxBytes,
      videoMaxBytes: actual.mediaLimits?.videoMaxBytes ?? 200_000_000,
      videoMaxSeconds: actual.mediaLimits?.videoMaxSeconds ?? 180,
    },
    features: {
      multiImageGeneration: true,
      multiImageMaxImages: max,
      multiImageMaxBytes: Math.min(100 * 1024 * 1024, imageMaxBytes * max),
      surfaceCut: actual.features?.surfaceCut === true,
    },
  };
  let assets: AssetSummary[] = [];
  let jobs: Job[] = [];
  let drafts: Record<string, Row[]> = {};

  let epoch = 0;
  const calls: { route: string; detail?: string }[] = [];
  function restore(step: number) {
    epoch++;
    const mAsset = {
      ...machine,
      ...(step >= 6
        ? { dimensionsMm: calibrated(machine, 1200), revision: 1 }
        : {}),
    };
    const gAsset = {
      ...gripper,
      ...(step >= 10
        ? { dimensionsMm: calibrated(gripper, 325), revision: 1 }
        : {}),
    };
    assets = structuredClone([
      arm,
      ...(step >= 5 ? [mAsset] : []),
      ...(step >= 9 ? [gAsset] : []),
    ]);
    jobs = [
      ...(step >= 3 ? [job(imageJob, step >= 5)] : []),
      ...(step >= 7 ? [job(textJob, step >= 9)] : []),
    ];
    const m = row(mAsset, "machine"),
      g = row(gAsset, "gripper"),
      a = row(arm, "arm");
    if (step >= 6) m.dimensionsMm = calibrated(machine, 1200);
    if (step >= 10) g.dimensionsMm = calibrated(gripper, 325);
    if (step >= 14) {
      a.positionMm = [1150, 0, 260];
      a.rotationDeg = [0, 30, 0];
    }
    if (step >= 15) {
      g.parentId = "arm";
      g.linkId = "flange";
    }
    if (step >= 16) {
      a.joints.J1 = 0.436332;
      a.joints.J2 = -0.523599;
    }
    drafts = {
      [machine.id]: [m],
      [gripper.id]: [g],
      [assembly.id]: [
        ...(step >= 12 ? [m, a] : []),
        ...(step >= 13 ? [g] : []),
      ],
    };
  }
  restore(0);
  const find = (id: string) =>
    assets.find((a) => a.id === id) ??
    [machine, gripper, arm, assembly].find((a) => a.id === id);
  const update = (a: AssetSummary) => {
    assets = [...assets.filter((v) => v.id !== a.id), a];
  };
  async function picture(id: string, view: string) {
    const a = find(id);
    const rows = drafts[id] ?? (a ? [row(a, "picture")] : []);
    return blob(drawFixtureScene(mapped(rows), view, 720, 540));
  }
  async function request(
    route: string,
    data: unknown,
    options: RequestOptions,
  ): Promise<unknown> {
    options.signal?.throwIfAborted();
    const current = epoch;
    // Deferred mock operations must not mutate a restored checkpoint.
    const assertCurrent = () => {
      options.signal?.throwIfAborted();
      if (current !== epoch)
        throw new DOMException("Checkpoint changed", "AbortError");
    };
    const args = (data ?? {}) as Record<string, any>;
    calls.push({ route });
    if (route === "access/context") return structuredClone(context);
    if (route === "asset/list") {
      const items = assets
        .filter(
          (a) =>
            (args.scope === "single" &&
              a.kind === "single" &&
              a.source !== "library") ||
            (args.scope === "assembly" && a.kind === "assembly") ||
            (args.scope === "library" && a.source === "library"),
        )
        .filter(
          (a) =>
            !args.keyword ||
            a.name.toLowerCase().includes(String(args.keyword).toLowerCase()),
        );
      return {
        items,
        total: items.length,
        categories: [
          { id: "arm", slug: "arm", displayName: "機械手臂", count: 1 },
        ],
        vendors: [
          {
            id: "demo-robotics",
            slug: "demo-robotics",
            displayName: "Workshop Robotics",
            count: 1,
          },
        ],
        vendorFacets: [
          {
            id: "demo-robotics",
            slug: "demo-robotics",
            displayName: "Workshop Robotics",
            count: 1,
          },
        ],
        resourceLinks: [],
      };
    }
    if (route === "asset/detail") {
      const a = find(args.assetId);
      if (a) return structuredClone(a);
    }
    if (route === "asset/preview") return picture(args.assetId, args.view);
    if (route === "config/query") return { items: [], total: 0 };
    if (route === "job/list") {
      const items = jobs
        .filter((j) => !args.phase || j.phase === args.phase)
        .filter((j) => !args.sourceType || j.sourceType === args.sourceType);
      return {
        items,
        total: items.length,
        summary: Object.fromEntries(
          [
            "uploading",
            "upload_failed",
            "queued",
            "running",
            "pending_review",
            "failed",
            "saved",
            "discarded",
          ].map((p) => [p, jobs.filter((j) => j.phase === p).length]),
        ),
      };
    }
    if (route === "job/detail") {
      const j = jobs.find((j) => j.jobId === args.jobId);
      if (j) return structuredClone(j);
    }
    if (route === "job/preview")
      return picture(jobAsset(args.jobId).id, args.view);
    if (route === "image/segment" && data instanceof FormData) {
      const file = data.get("file");
      if (!(file instanceof File)) throw Error("Missing sample photo");
      const img = await createImageBitmap(file);
      const width = img.width,
        height = img.height;
      img.close();
      const maskBase64 = await grayscaleMask(width, height, file.name);
      assertCurrent();
      calls.push({ route: "demo/segment-confirmable", detail: file.name });
      return { width, height, maskBase64 };
    }
    if (route === "job/create" && data instanceof FormData) {
      const selection = data.get("selection"),
        files = data.getAll("file");
      if (
        !(selection instanceof Blob) ||
        files.length < 2 ||
        files.length > max
      )
        throw Error("Multi-view sample missing");
      const metadata = JSON.parse(await selection.text());
      if (metadata.views?.length !== files.length)
        throw Error("Confirm all sample masks");
      assertCurrent();
      calls.push({ route: "demo/multi-submit", detail: String(files.length) });
      jobs = [
        job(imageJob, false),
        ...jobs.filter((v) => v.jobId !== imageJob),
      ];
      return { jobId: imageJob, attemptNo: 1, phase: "pending_review" };
    }
    if (route === "job/text-create") {
      if (Array.isArray(args.messages)) {
        const last = args.messages.at(-1)?.content;
        if (last === "y") {
          calls.push({ route: "demo/prompt-approved" });
          return { stage: "passed", passed: true, feedback: "" };
        }
        if (args.messages.length === 1)
          return {
            stage: "question",
            passed: false,
            feedback:
              "### 夾持方式\n300 mm 晶圓應如何夾持？\n\n```single\nA. 雙指邊緣夾持\nB. 真空吸附\n```",
          };
        if (args.messages.length === 3)
          return {
            stage: "question",
            passed: false,
            feedback: "### 安裝需求\n請補充末端法蘭與包絡寬度。",
          };
        return {
          stage: "confirm",
          passed: false,
          feedback:
            "### 最終規格\n300 mm 晶圓雙指邊緣夾爪、325 mm 包絡寬度、40 mm 安裝孔距及可控制關節。輸出 URDF。",
        };
      }
      if (typeof args.prompt === "string" && args.options?.format === "urdf") {
        jobs = [
          job(textJob, false),
          ...jobs.filter((v) => v.jobId !== textJob),
        ];
        calls.push({ route: "demo/text-submit" });
        return { jobId: textJob, attemptNo: 1, phase: "pending_review" };
      }
    }
    if (route === "job/decide") {
      if (args.action === "discard") {
        const a = jobAsset(args.jobId);
        jobs = jobs.map((j) =>
          j.jobId === args.jobId ? { ...j, phase: "discarded" } : j,
        );
        return { assetId: a.id, state: "discarded", name: a.name };
      }
      if (args.action !== "save") throw Error("此操作不在示範範圍內。");
      const a = jobAsset(args.jobId);
      const result = {
        ...a,
        name: "SINGLE-" + String(args.name ?? a.name).replace(/^SINGLE-/, ""),
      };
      update(result);
      jobs = jobs.map((j) =>
        j.jobId === args.jobId ? { ...j, phase: "saved" } : j,
      );
      drafts[a.id] = [row(result, a === machine ? "machine" : "gripper")];
      return { assetId: a.id, state: "saved", name: result.name };
    }
    if (route === "editor/open") {
      const a = find(args.assetId);
      if (a) {
        const rows = drafts[a.id] ?? [row(a, "model")];
        return {
          asset: a,
          scene: scene(rows),
          sources: rows.map((r) => ({
            ...find(r.assetId)!,
            revision: r.assetRevision,
          })),
          editable: a.editable,
        };
      }
    }
    if (route === "editor/frame") {
      const rows = (args.scene?.instances as Row[]) ?? [],
        points = args.points ?? [],
        view = args.view ?? "orbit";
      if (points.length === 2)
        return {
          frameSeq: args.frameSeq,
          distanceMm:
            Math.hypot(
              points[0][0] - points[1][0],
              points[0][1] - points[1][1],
            ) * 2000,
          calibrated: true,
        };
      if (points.length === 1)
        return {
          frameSeq: args.frameSeq,
          hit: rows.length ? { instanceId: rows[0].id, linkId: null } : null,
        };
      const [w, h] = args.viewport ?? [1000, 700],
        selected = args.selected ?? "";
      const camera = { azimuth: args.azimuth, elevation: args.elevation };
      return {
        frameSeq: args.frameSeq,
        view,
        spanMm: args.spanMm ?? 2000,
        centerMm: args.centerMm ?? [0, 0, 0],
        azimuth: args.azimuth ?? 45,
        elevation: args.elevation ?? 30,
        right: [1, 0, 0],
        up: [0, 1, 0],
        localRight: [1, 0, 0],
        localUp: [0, 1, 0],
        selected,
        approximate: false,
        originalTriangles: 120000,
        renderedTriangles: 120000,
        imageBase64: await resultRaster(
          rows,
          view,
          w,
          h,
          undefined,
          undefined,
          camera,
        ),
        ...(selected
          ? {
              layerBase64: await resultRaster(
                rows,
                view,
                w,
                h,
                selected,
                undefined,
                camera,
              ),
              backgroundBase64: await resultRaster(
                rows,
                view,
                w,
                h,
                undefined,
                selected,
                camera,
              ),
            }
          : {}),
      };
    }
    if (route === "editor/save") {
      const a = args.id ? find(args.id) : assembly;
      if (!a) throw Error("Sample asset not found");
      const revision = args.id ? a.revision + 1 : 0;
      drafts[a.id] = structuredClone(args.scene.instances);
      update({
        ...a,
        revision,
        name: (args.kind === "assembly" ? "ASSEMBLY-" : "SINGLE-") + args.name,
      });
      calls.push({ route: "demo/editor-saved", detail: args.kind });
      return { id: a.id, revision };
    }
    if (route === "editor/surface-cut-capability")
      return {
        enabled: !!context.features?.surfaceCut,
        boundsMinM: [-0.57, -0.85, -0.45],
        boundsMaxM: [0.57, 0.85, 0.45],
      };
    if (route === "editor/surface-cut-source") {
      return {
        assetId: args.assetId,
        revision: args.expectedRevision,
        view: args.view,
        projectionId: "a".repeat(64),
        width: 1000,
        height: 700,
        spanM: 2,
        centerM: [0, 0, 0],
        right: [1, 0, 0],
        up: [0, 1, 0],
        depthMaxMm: 896,
        imagePng: await resultRaster(drafts[machine.id], "front"),
        boundsMinM: [-0.57, -0.85, -0.45],
        boundsMaxM: [0.57, 0.85, 0.45],
      };
    }
    if (route === "editor/surface-cut-preview") {
      const original = await raster(
        sceneImage(mapped(drafts[machine.id]), "front"),
      );
      const c = await raster(original.toDataURL());
      const selection = args.selection?.bbox;
      if (Array.isArray(selection) && selection.length === 4) {
        const [l, t, r, b] = selection;
        c.getContext("2d")!.clearRect(
          l * c.width,
          t * c.height,
          (r - l) * c.width,
          (b - t) * c.height,
        );
      }
      return {
        previewId: "demo.fixture",
        assetId: args.assetId,
        revision: args.expectedRevision,
        view: args.reviewView ?? args.view,
        sourceFaces: 120000,
        resultFaces: 118000,
        previewPng: png(c),
        sourcePreviewPng: png(original),
        expiresAt: new Date(Date.now() + 300000).toISOString(),
        anchorCompensationM: [0, 0, 0],
      };
    }
    // Preview only: no destructive sample operation or real apply route.
    throw Error("此操作不在示範範圍內。");
  }
  return {
    context,
    max,
    restore,
    request: async (route: string, data: unknown, options: RequestOptions) =>
      structuredClone(await request(route, data, options)),
    calls,
  };
}
