import {
  fixtureRuntimeLimits,
  fixtureEditorLimits,
} from "./fixtures/media-policy.mjs";
import { inspectImage } from "./fixtures/media-enlarge.mjs";
import { framePngFor } from "./fixtures/render-frame.mjs";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright-core";
import { preview } from "vite";
import { deflateSync } from "node:zlib";
import { randomUUID } from "node:crypto";
// Built production route against synthetic transport; real API/Render E2E is separate.
mkdirSync(".local", { recursive: true });
const server = await preview({ preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch(
  process.env.WORKSHOP_CHROMIUM
    ? { executablePath: process.env.WORKSHOP_CHROMIUM, headless: true }
    : { channel: "chrome", headless: true },
);
const base = "http://127.0.0.1:" + server.httpServer.address().port;
function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type), data]);
  let crc = 0xffffffff;
  for (const byte of body) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  const header = Buffer.alloc(4),
    trailer = Buffer.alloc(4);
  header.writeUInt32BE(data.length);
  trailer.writeUInt32BE((crc ^ 0xffffffff) >>> 0);
  return Buffer.concat([header, body, trailer]);
}
function fixturePng(cut = false, hue = 0) {
  const w = 1000,
    h = 700,
    ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const pixels = Buffer.alloc((1 + w * 3) * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const machine = x > 180 && x < 820 && y > 110 && y < 610;
      const window = cut && x > 405 && x < 595 && y > 260 && y < 460;
      const c = machine && !window ? [90 + hue, 150, 195] : [242, 245, 249];
      const at = y * (1 + w * 3) + 1 + x * 3;
      pixels.set(c, at);
    }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(pixels)),
    chunk("IEND", Buffer.alloc(0)),
  ]).toString("base64");
}
const png = fixturePng(),
  cutPng = fixturePng(true);
const reviewAngles = ["iso", "front", "back", "left", "right", "top", "bottom"];
const reviewPairs = Object.fromEntries(
  reviewAngles.map((view, index) => [
    view,
    {
      sourcePreviewPng: index === 0 ? png : fixturePng(false, index * 10),
      previewPng: index === 0 ? cutPng : fixturePng(true, index * 10),
    },
  ]),
);
const assetId = "22222222-1234-1234-1234-123456789abc";
let admin = false,
  feature = false,
  capability = true,
  format = "glb",
  source = "ai",
  editable = true,
  revision = 1,
  malformed = false,
  stale = false,
  holdPreview = false,
  expired = false,
  failApply = false,
  holdApply = false;
let release, releaseApply, releaseSource, holdSourceView;
const latestPreviewId = new Map();
let badSource = false;
const calls = [],
  errors = [];
const model = () => ({
  id: assetId,
  kind: "single",
  source,
  name: "SINGLE-Cabinet",
  format,
  revision,
  dimensionsMm: [2000, 2000, 800],
  locked: source === "library",
  editable,
  calibrated: true,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
});
try {
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  p.on("pageerror", (e) => errors.push(e.message));
  const mockRoute = async (route) => {
    const req = route.request(),
      path = new URL(req.url()).pathname,
      body = req.postDataJSON();
    assert.equal(req.method(), "POST");
    assert.equal(req.headers().authorization, undefined);
    const explicit = req.headers()["x-team-id"];
    const pinned = req.headers()["x-expected-team-id"];
    assert(!(explicit && pinned));
    if (!path.endsWith("access/context"))
      assert.equal(explicit || pinned, "team");
    calls.push({ path, body, explicit, pinned });
    const ok = (data) =>
      route.fulfill({ json: { code: 0, message: "OK", data } });
    if (path.endsWith("access/context"))
      return ok({
        runtimeLimits: fixtureRuntimeLimits,
        editorLimits: fixtureEditorLimits,
        actorNt: admin ? "ADMIN-FIXTURE" : "fixture",
        isAdmin: admin,
        workspaces: [
          {
            teamId: "team",
            teamName: "Team",
            role: {
              canRead: true,
              canEdit: editable,
              canSubmitRegistration: editable && !admin,
            },
          },
        ],
        activeTeamId: "team",
        permissions: {
          canRead: true,
          canEdit: editable,
          canSubmitRegistration: editable && !admin,
        },
        libraryAdmin: admin,
        ...(feature === undefined ? {} : { features: { surfaceCut: feature } }),
      });
    if (path.endsWith("job/list"))
      return ok({
        items: [],
        total: 0,
        summary: {
          uploading: 0,
          upload_failed: 0,
          queued: 0,
          running: 0,
          pending_review: 0,
          failed: 0,
          saved: 0,
          discarded: 0,
        },
      });
    if (path.endsWith("asset/list"))
      return ok({
        items: body.scope === "single" ? [model()] : [],
        total: body.scope === "single" ? 1 : 0,
      });
    if (path.endsWith("asset/detail")) return ok(model());
    if (path.endsWith("asset/preview"))
      return route.fulfill({
        contentType: "image/png",
        body: Buffer.from(png, "base64"),
      });
    if (path.endsWith("editor/open"))
      return ok({
        asset: model(),
        editable,
        scene: {
          schemaVersion: 1,
          instances: [
            {
              id: "instance",
              assetId,
              assetRevision: revision,
              name: model().name,
              positionMm: [0, 0, 0],
              rotationDeg: [0, 0, 0],
              joints: {},
            },
          ],
        },
        sources: [model()],
      });
    if (path.endsWith("editor/frame"))
      return ok({
        frameSeq: body.frameSeq,
        view: body.view,
        approximate: false,
        originalTriangles: 312,
        renderedTriangles: 312,
        imageBase64: framePngFor(body.viewport),
        spanMm: 2200,
        centerMm: [0, 0, 0],
        azimuth: 45,
        elevation: 30,
        selected: body.selected,
      });
    if (path.endsWith("surface-cut-capability"))
      return ok({
        enabled: capability,
        boundsMinM: [-1, 0, -0.4],
        boundsMaxM: [1, 2, 0.4],
      });
    if (path.endsWith("surface-cut-source")) {
      assert.equal(body.assetId, assetId);
      assert.equal(body.expectedRevision, revision);
      const index = ["front", "back", "left", "right", "top", "bottom"].indexOf(
        body.view,
      );
      assert(index >= 0);
      if (holdSourceView === body.view)
        await new Promise((r) => (releaseSource = r));
      return ok({
        assetId,
        revision: badSource ? revision - 1 : revision,
        view: body.view,
        projectionId: String(index).repeat(64),
        width: 1000,
        height: 700,
        spanM: 3.25,
        centerM: [0, 1, 0],
        right:
          index === 1
            ? [-1, 0, 0]
            : index === 2
              ? [0, 0, 1]
              : index === 3
                ? [0, 0, -1]
                : [1, 0, 0],
        up: index === 4 ? [0, 0, -1] : index === 5 ? [0, 0, 1] : [0, 1, 0],
        depthMaxMm: index < 2 ? 800 : 2000,
        imagePng: png,
        boundsMinM: [-1, 0, -0.4],
        boundsMaxM: [1, 2, 0.4],
      }).catch(() => {}); // A deliberately superseded source may have been aborted.
    }
    if (path.endsWith("surface-cut-preview")) {
      assert.equal(body.assetId, assetId);
      assert.equal(body.expectedRevision, revision);
      const index = ["front", "back", "left", "right", "top", "bottom"].indexOf(
        body.selectionView,
      );
      assert(index >= 0);
      assert.equal(body.projectionId, String(index).repeat(64));
      const max = index < 2 ? 800 : 2000;
      assert(
        typeof body.depthMm === "number" &&
          body.depthMm >= 0.1 &&
          body.depthMm <= max,
      );
      assert.equal(typeof body.through, "boolean");
      if (body.through) assert.equal(body.depthMm, max);
      assert(
        ["rectangle", "ellipse", "polygon"].includes(body.selection.shape),
      );
      const flat =
        body.selection.shape === "polygon"
          ? body.selection.points.flat()
          : body.selection.bbox;
      assert(flat.every((n) => typeof n === "number" && n >= 0 && n <= 1));
      assert(!("cutterMinM" in body));
      if (holdPreview) await new Promise((r) => (release = r));
      const previewId = randomUUID().replaceAll("-", "") + ".fixtureSignature";
      latestPreviewId.set(body.view, previewId);
      return ok({
        previewId,
        assetId: stale ? "wrong" : assetId,
        revision,
        sourceFaces: 312,
        resultFaces: 342,
        view: body.view,
        previewPng: malformed ? "glTF" : reviewPairs[body.view].previewPng,
        sourcePreviewPng: reviewPairs[body.view].sourcePreviewPng,
        expiresAt: new Date(Date.now() + (expired ? 300 : 60000)).toISOString(),
        anchorCompensationM: [0, 0, 0],
      }).catch(() => {});
    }

    if (path.endsWith("surface-cut-apply")) {
      assert.equal(body.assetId, assetId);
      assert.equal(body.expectedRevision, revision);
      assert.equal(typeof body.requestId, "string");
      if (failApply)
        return route.fulfill({
          json: { code: 409, message: "Asset revision changed.", data: null },
        });
      if (holdApply) await new Promise((r) => (releaseApply = r));
      revision++;
      return ok({ id: assetId, revision });
    }
    throw Error("Unexpected browser request " + path);
  };
  await p.route("**/api/**", mockRoute);
  const url = base + "/editor/models/" + assetId + "?teamId=team&lang=zh-TW";
  const trigger = p.getByRole("button", { name: "移除表面", exact: true });
  const dialog = p.getByRole("dialog", { name: "移除表面", exact: true });
  const apply = dialog.getByTestId("cut-apply"),
    previewButton = dialog.getByTestId("cut-preview");
  const close = () =>
    dialog.getByRole("button", { name: "取消", exact: true }).click();
  const count = (suffix) => calls.filter((c) => c.path.endsWith(suffix)).length;
  const waitForSignal = async (read) => {
    for (let i = 0; i < 500 && !read(); i++) await p.waitForTimeout(10);
    assert(read(), "mock response signal timeout");
  };
  const latest = () =>
    calls.filter((c) => c.path.endsWith("surface-cut-preview")).at(-1).body;
  const point = async (u, v) =>
    dialog.getByTestId("surface-cut-region").evaluate(
      (el, [u, v]) => {
        const q = el.createSVGPoint();
        q.x = u * 1000;
        q.y = v * 700;
        const m = q.matrixTransform(el.getScreenCTM());
        return [m.x, m.y];
      },
      [u, v],
    );
  const clickPoint = async (u, v) => p.mouse.click(...(await point(u, v)));
  async function drag(u, v, a, b, shift = false) {
    const start = await point(u, v),
      end = await point(a, b);
    if (shift) await p.keyboard.down("Shift");
    await p.mouse.move(...start);
    await p.mouse.down();
    await p.mouse.move(...end, { steps: 8 });
    await p.mouse.up();
    if (shift) await p.keyboard.up("Shift");
  }
  async function open() {
    await p.goto(url);
    await p.locator('[data-frame-bitmap="composite"]').waitFor();
  }
  async function openedDialog() {
    await trigger.click();
    await dialog.waitFor();
    await dialog.getByTestId("surface-cut-source-image").waitFor();
  }
  async function enter() {
    await openedDialog();
    await drag(0.3, 0.35, 0.55, 0.68);
    assert(!(await previewButton.isDisabled()));
  }
  async function ready() {
    await p.waitForFunction(
      () =>
        document
          .querySelector('[data-testid="cut-apply"]')
          ?.matches(':not(:disabled, [aria-disabled="true"])') === true,
    );
  }
  async function runPreview() {
    await previewButton.click();
    await ready();
    assert(
      await dialog
        .getByRole("img", { name: "裁切結果", exact: true })
        .isVisible(),
    );
  }
  await open();
  assert.equal(await trigger.isDisabled(), true);
  assert.equal(count("surface-cut-capability"), 0);
  // Disabled cut buttons still explain why and are keyboard discoverable.
  const blockedCount = calls.length;
  await trigger.hover();
  const reason = p.getByRole("tooltip");
  await reason.waitFor();
  const tipBox = await reason.boundingBox();
  assert(
    tipBox.x >= 0 &&
      tipBox.y >= 0 &&
      tipBox.x + tipBox.width <= 1440 &&
      tipBox.y + tipBox.height <= 900,
  );
  const triggerBox = await trigger.boundingBox();
  await p.mouse.click(
    triggerBox.x + triggerBox.width / 2,
    triggerBox.y + triggerBox.height / 2,
  );
  await trigger.focus();
  assert.match(await reason.innerText(), /平台目前未開啟裁切功能/u);
  await trigger.press("Enter");
  assert.equal(calls.length, blockedCount);
  assert.equal(await dialog.count(), 0);
  await trigger.press("Escape");

  // Single-model editor permits read-only model browsing, explains why a
  // second model cannot be added, and provides the existing seeded assembly route.
  const sourceButton = p.locator(".stage-source-list button").first();
  await sourceButton.click();
  const addOther = p.locator(".stage-source-add");
  assert(await addOther.isDisabled());
  await addOther.hover();
  await reason.waitFor();
  assert.match(await reason.innerText(), /單一模型/u);
  const addOtherBox = await addOther.boundingBox();
  await p.mouse.click(
    addOtherBox.x + addOtherBox.width / 2,
    addOtherBox.y + addOtherBox.height / 2,
  );
  await addOther.focus();
  const beforeAdd = count("asset/detail");
  await addOther.press("Enter");
  assert.equal(count("asset/detail"), beforeAdd);
  assert.equal(await p.locator(".stage-scene-instance").count(), 1);
  if (process.env.WORKSHOP_EDITOR_GUIDANCE_DIR) {
    await p.screenshot({
      path:
        process.env.WORKSHOP_EDITOR_GUIDANCE_DIR + "/single-mode-guidance.png",
    });
  }
  await p.getByRole("button", { name: "加入組裝", exact: true }).click();
  await p.waitForURL(/editor\/new\?model=/u);
  await p.locator(".stage-assembly-canvas[data-frame]").waitFor();
  await p.locator(".stage-source-list button").first().click();
  await addOther.click();
  await p.waitForFunction(
    () => document.querySelectorAll(".stage-scene-instance").length === 2,
  );
  assert.equal(count("asset/detail"), beforeAdd + 1);
  // Existing asset not overwritten; user creates a new assembly explicitly.
  assert.equal(count("editor/save"), 0);
  await open();
  feature = true;
  capability = false;
  await open();
  await p.waitForTimeout(800);
  assert.equal(await trigger.isDisabled(), true);
  assert.equal(count("surface-cut-capability"), 1);
  assert.match(
    await trigger.getAttribute("data-disabled-reason"),
    /渲染服務未提供/u,
  );
  capability = true;
  format = "urdf";
  await open();
  assert.equal(await trigger.count(), 0);
  format = "glb";
  source = "library";
  await open();
  assert.equal(await trigger.isDisabled(), true);
  assert.match(
    await trigger.getAttribute("data-disabled-reason"),
    /受保護或已鎖定/u,
  );
  source = "upload";
  const beforeUpload = count("surface-cut-capability");
  await open();
  await p.waitForFunction(
    () =>
      document
        .querySelector(".surface-cut-trigger button")
        ?.matches(':not(:disabled, [aria-disabled="true"])') === true,
  );
  assert.equal(count("surface-cut-capability"), beforeUpload + 1);
  source = "ai";
  editable = false;
  await p.goto(url);
  await p.locator("main.registration-preview").waitFor();
  assert.equal(await trigger.count(), 0);
  editable = true;
  await open();
  await trigger.waitFor();
  const name = p.locator(".stage-editor-footer input").first();
  await name.fill("Cabinet-edited");
  assert(await trigger.isDisabled());
  assert.match(
    await trigger.getAttribute("data-disabled-reason"),
    /先儲存目前的修改/u,
  );
  await name.fill("Cabinet");
  await p.waitForFunction(
    () =>
      document
        .querySelector(".surface-cut-trigger button")
        ?.matches(':not(:disabled, [aria-disabled="true"])') === true,
  );
  await openedDialog();
  await apply.hover();
  await reason.waitFor();
  const applyBox = await apply.boundingBox();
  await p.mouse.click(
    applyBox.x + applyBox.width / 2,
    applyBox.y + applyBox.height / 2,
  );
  await apply.focus();
  assert.match(await reason.innerText(), /預覽並核對/u);
  const beforeDisabledApply = count("surface-cut-apply");
  await apply.press("Space");
  assert.equal(count("surface-cut-apply"), beforeDisabledApply);
  if (process.env.WORKSHOP_EDITOR_GUIDANCE_DIR) {
    await p.screenshot({
      path:
        process.env.WORKSHOP_EDITOR_GUIDANCE_DIR + "/cut-disabled-guidance.png",
    });
  }
  assert.equal(
    await dialog.getByTestId("surface-cut-source-image").getAttribute("href"),
    "data:image/png;base64," + png,
  );
  // Real DOM CTM avoids letterbox regions: click inside left visual padding if present.
  const svg = await dialog.getByTestId("surface-cut-region").boundingBox(),
    corner = await point(0, 0);
  if (corner[0] - svg.x > 3)
    await p.mouse.click(svg.x + 2, svg.y + svg.height / 2);
  assert(await previewButton.isDisabled());
  await drag(0.25, 0.25, 0.65, 0.75);
  assert(!(await previewButton.isDisabled()));
  // Change source view during a captured pointer gesture; old capture must not commit.
  const start = await point(0.3, 0.3),
    end = await point(0.7, 0.7);
  await p.mouse.move(...start);
  await p.mouse.down();
  await dialog.getByTestId("cut-view-back").focus();
  await p.keyboard.press("Enter");
  await p.mouse.move(...end);
  await p.mouse.up();
  await dialog.getByTestId("surface-cut-source-image").waitFor();
  assert(await previewButton.isDisabled());
  await close();
  await dialog.waitFor({ state: "detached" });
  // Delayed front source must never replace the newer back source.
  holdSourceView = "front";
  await trigger.click();
  await p.waitForFunction(() =>
    document.querySelector('[data-testid="cut-view-back"]'),
  );
  await waitForSignal(() => releaseSource);
  await dialog.getByTestId("cut-view-back").click();
  await dialog.getByTestId("surface-cut-source-image").waitFor();
  releaseSource();
  releaseSource = undefined;
  holdSourceView = undefined;
  await drag(0.3, 0.3, 0.55, 0.65);
  await runPreview();
  assert.equal(latest().selectionView, "back");
  assert.equal(latest().projectionId, "1".repeat(64));
  await close();
  await dialog.waitFor({ state: "detached" });
  badSource = true;
  await trigger.click();
  await dialog.getByRole("button", { name: "重新載入影像" }).waitFor();
  assert(await previewButton.isDisabled());
  badSource = false;
  await dialog.getByRole("button", { name: "重新載入影像" }).click();
  await dialog.getByTestId("surface-cut-source-image").waitFor();
  await drag(0.3, 0.35, 0.55, 0.68);
  const initialPreview = count("surface-cut-preview");
  assert(await apply.isDisabled());
  await runPreview();
  assert.equal(latest().view, "iso");
  assert.equal(latest().selection.shape, "rectangle");
  assert.equal(latest().through, false);
  assert.deepEqual(
    latest().selection.bbox.map((n) => Math.round(n * 100) / 100),
    [0.3, 0.35, 0.55, 0.68],
  );
  await dialog.getByTestId("cut-before").click();
  assert(await apply.isDisabled());
  assert.equal(
    await dialog
      .getByRole("img", { name: "裁切前", exact: true })
      .getAttribute("src"),
    "data:image/png;base64," + png,
  );
  await dialog.getByTestId("cut-after").click();
  assert.equal(
    await dialog
      .getByRole("img", { name: "裁切結果", exact: true })
      .getAttribute("src"),
    "data:image/png;base64," + cutPng,
  );
  assert.equal(count("surface-cut-apply"), 0);
  const footerBox = await dialog.locator(".surface-cut-footer").boundingBox();
  assert(footerBox.y + footerBox.height <= 900);
  const depthSummaryBox = await dialog
    .locator(".surface-cut-depth-precision summary")
    .boundingBox();
  assert(
    depthSummaryBox.y + depthSummaryBox.height <= footerBox.y + 1,
    "Desktop default depth controls must not be obscured by sticky footer",
  );
  assert((await dialog.boundingBox()).height < 900);
  await p.screenshot({
    path: ".local/surface-cut-browser.png",
    animations: "disabled",
  });
  await dialog.getByTestId("cut-tool-ellipse").click();
  assert(await apply.isDisabled());
  await drag(0.25, 0.3, 0.68, 0.58);
  await runPreview();
  assert.equal(latest().selection.shape, "ellipse");
  const ellipse = latest().selection.bbox;
  assert(
    Math.abs(
      (ellipse[2] - ellipse[0]) * 1000 - (ellipse[3] - ellipse[1]) * 700,
    ) > 70,
  );
  await dialog.getByTestId("cut-clear").click();
  await drag(0.3, 0.3, 0.6, 0.52, true);
  await runPreview();
  let circle = latest().selection.bbox;
  assert(
    Math.abs((circle[2] - circle[0]) * 1000 - (circle[3] - circle[1]) * 700) <
      0.01,
  );
  await dialog.getByTestId("cut-clear").click();
  await dialog.getByTestId("cut-circle-lock").click();
  await drag(0.3, 0.3, 0.62, 0.6);
  await runPreview();
  circle = latest().selection.bbox;
  assert(
    Math.abs((circle[2] - circle[0]) * 1000 - (circle[3] - circle[1]) * 700) <
      0.01,
  );
  await dialog.getByTestId("cut-through").click();
  assert(await apply.isDisabled());
  await runPreview();
  assert.equal(latest().through, true);
  assert.equal(latest().depthMm, 800);
  await dialog.getByTestId("cut-tool-polygon").click();
  assert(await previewButton.isDisabled());
  assert(await apply.isDisabled());
  for (const pt of [
    [0.3, 0.3],
    [0.7, 0.3],
    [0.7, 0.45],
    [0.45, 0.45],
    [0.45, 0.65],
    [0.3, 0.65],
  ])
    await clickPoint(...pt);
  await dialog.getByTestId("cut-poly-undo").click();
  await clickPoint(0.3, 0.65);
  await dialog.getByTestId("cut-poly-finish").click();
  await runPreview();
  assert.equal(latest().selection.shape, "polygon");
  assert.equal(latest().selection.points.length, 6);
  await p.setViewportSize({ width: 390, height: 760 });
  assert(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
  await dialog.locator(".surface-cut-footer").scrollIntoViewIfNeeded();
  assert(await apply.isVisible());
  const mobile = await apply.boundingBox();
  assert(mobile.y + mobile.height <= 760);
  const wheel = count("surface-cut-preview");
  await p.mouse.move(180, 500);
  await p.mouse.wheel(0, -300);
  await p.waitForTimeout(100);
  assert.equal(count("surface-cut-preview"), wheel);
  await p.screenshot({
    path: ".local/surface-cut-mobile.png",
    animations: "disabled",
  });
  await p.setViewportSize({ width: 1440, height: 900 });
  // Angle changes automatically request matching before/after frames while
  // leaving the previous image visible, clearly labelled, until both decode.
  const label = dialog.getByTestId("cut-displayed-view");
  const before = dialog.getByTestId("cut-before");
  const after = dialog.getByTestId("cut-after");
  const reviewImg = dialog.locator(
    ".surface-cut-raster .media-inspectable > img",
  );
  const checkPair = async (view, isBefore) => {
    await p.waitForFunction(
      ({ view, data }) =>
        document.querySelector('[data-testid="cut-displayed-view"]')?.dataset
          .view === view &&
        document
          .querySelector(".surface-cut-raster .media-inspectable > img")
          ?.getAttribute("src") ===
          "data:image/png;base64," + data,
      {
        view,
        data: reviewPairs[view][isBefore ? "sourcePreviewPng" : "previewPng"],
      },
    );
    assert(await reviewImg.isVisible());
  };
  const original = latest();
  assert.deepEqual(
    await dialog
      .locator("[data-testid^=cut-review-]")
      .evaluateAll((nodes) =>
        nodes.map((node) =>
          node.getAttribute("data-testid").replace("cut-review-", ""),
        ),
      ),
    reviewAngles,
  );
  holdPreview = true;
  release = undefined;
  await before.click();
  await checkPair("iso", true);
  const angleCount = count("surface-cut-preview");
  await dialog.getByTestId("cut-review-back").click();
  await waitForSignal(() => release);
  assert(await apply.isDisabled());
  await checkPair("iso", true);
  assert(
    (await dialog.getByText("後視圖 · 載入中…", { exact: true }).count()) ||
      (await dialog
        .locator(".surface-cut-review-status [role=status]")
        .isVisible()),
  );
  holdPreview = false;
  release();
  await checkPair("back", true);
  assert(await apply.isDisabled(), "Before frame cannot authorize Apply");
  await after.click();
  await ready();
  await checkPair("back", false);
  assert.equal(count("surface-cut-preview"), angleCount + 1);
  assert.deepEqual({ ...latest(), view: original.view }, original);
  // A malformed new-view pair must not blank or relabel the last good pair.
  malformed = true;
  await dialog.getByTestId("cut-review-left").click();
  await p.waitForFunction(
    () =>
      document
        .querySelector('[data-testid="cut-review-back"]')
        ?.getAttribute("aria-pressed") === "true",
  );
  await checkPair("back", false);
  malformed = false;
  // All seven review angles request the same cut once and pair correctly.
  for (const angle of reviewAngles.filter((x) => x !== "iso" && x !== "back")) {
    const n = count("surface-cut-preview");
    await dialog.getByTestId("cut-review-" + angle).click();
    await checkPair(angle, false);
    await ready();
    assert.equal(count("surface-cut-preview"), n + 1);
    assert.deepEqual({ ...latest(), view: original.view }, original);
    await before.click();
    await checkPair(angle, true);
    await after.click();
    await checkPair(angle, false);
  }
  const cachedCount = count("surface-cut-preview");
  await dialog.getByTestId("cut-review-iso").click();
  await checkPair("iso", false);
  await dialog.getByTestId("cut-review-back").click();
  await checkPair("back", false);
  assert.equal(count("surface-cut-preview"), cachedCount);
  await ready();
  // Save should preserve the back-view token while preview gallery enlargement
  // is a local read; switching cached pairs emits no extra render calls.
  const numBeforeInspect = count("surface-cut-preview");
  await inspectImage(
    p,
    dialog.locator(".surface-cut-pick-canvas .media-enlarge-trigger"),
    { shot: () => p.screenshot({ path: ".local/cut-source-enlarged.png" }) },
  );
  await inspectImage(
    p,
    dialog.locator(".surface-cut-raster .media-enlarge-trigger"),
    { shot: () => p.screenshot({ path: ".local/cut-result-enlarged.png" }) },
  );
  assert.equal(count("surface-cut-preview"), numBeforeInspect);
  assert(
    await dialog.isVisible(),
    "Escape closes only the enlargement, not the cut dialog",
  );
  assert.equal(await label.getAttribute("data-view"), "back");
  assert.equal(latest().selection.shape, "polygon");
  await dialog.getByTestId("cut-clear").click();
  for (const pt of [
    [0.3, 0.3],
    [0.65, 0.65],
    [0.65, 0.3],
    [0.3, 0.65],
  ])
    await clickPoint(...pt);
  assert(
    await dialog
      .getByRole("alert")
      .filter({ hasText: "輪廓線不可交叉" })
      .isVisible(),
  );
  assert(await previewButton.isDisabled());
  await close();
  await dialog.waitFor({ state: "detached" });
  assert(count("surface-cut-preview") > initialPreview + 6);
  assert.equal(count("surface-cut-apply"), 0);
  // Active pointer gesture blocks all preview and save operations, rather than re-labeling a receipt.
  await enter();
  const beforeRace = count("surface-cut-preview");
  const a = await point(0.2, 0.3);
  await p.mouse.move(...a);
  await p.mouse.down();
  await previewButton.focus();
  await p.keyboard.press("Enter");
  assert(await previewButton.isDisabled());
  assert.equal(count("surface-cut-preview"), beforeRace);
  const z = await point(0.8, 0.7);
  await p.mouse.move(...z);
  await p.mouse.up();
  holdPreview = true;
  await previewButton.click();
  await waitForSignal(() => release);
  assert(await apply.isDisabled());
  await p.mouse.move(...a);
  await p.mouse.down();
  await p.mouse.move(...z);
  await p.mouse.up();
  release();
  holdPreview = false;
  release = undefined;
  await ready();
  assert.equal(latest().selection.shape, "rectangle");
  await dialog.getByTestId("cut-through").click();
  assert(await apply.isDisabled());
  await close();
  await dialog.waitFor({ state: "detached" });
  malformed = true;
  await enter();
  await previewButton.click();
  await p.waitForTimeout(350);
  assert(await apply.isDisabled());
  assert.equal(await dialog.getByRole("img", { name: "裁切結果" }).count(), 0);
  await close();
  malformed = false;
  stale = true;
  await enter();
  await previewButton.click();
  await p.waitForTimeout(350);
  assert(await apply.isDisabled());
  await close();
  stale = false;
  expired = true;
  await enter();
  await previewButton.click();
  await p.waitForTimeout(1000);
  assert(await apply.isDisabled());
  await close();
  expired = false;
  holdPreview = true;
  await enter();
  await previewButton.click();
  await waitForSignal(() => release);
  await close();
  await dialog.waitFor({ state: "detached" });
  release();
  holdPreview = false;
  release = undefined;
  failApply = true;
  await enter();
  await runPreview();
  await apply.click();
  await dialog
    .getByRole("alert")
    .filter({ hasText: "儲存結果未能確認" })
    .waitFor();
  assert.equal(count("surface-cut-apply"), 1);
  await dialog.getByRole("button", { name: "我的模型", exact: true }).click();
  await p.waitForURL("**/models?*");
  failApply = false;
  await open();
  await enter();
  await runPreview();
  const isoToken = latestPreviewId.get("iso");
  await dialog.getByTestId("cut-review-back").click();
  await checkPair("back", false);
  await ready();
  await dialog.getByTestId("cut-review-iso").click();
  await checkPair("iso", false);
  await ready();
  holdApply = true;
  await apply.evaluate((el) => {
    el.click();
    el.click();
  });
  await waitForSignal(() => releaseApply);
  await p.keyboard.press("Escape");
  assert(await dialog.isVisible());
  assert(await dialog.locator(".modal-close").isDisabled());
  assert.equal(count("surface-cut-apply"), 2);
  assert.equal(
    calls.filter((c) => c.path.endsWith("surface-cut-apply")).at(-1).body
      .previewId,
    isoToken,
  );
  releaseApply();
  holdApply = false;
  await p.waitForURL("**/models?*");
  assert.equal(revision, 2);
  // Admin cannot register on behalf of a delegated team; source route keeps same scope guard.
  admin = true;
  feature = undefined;
  const beforeAdmin = count("surface-cut-capability");
  await open();
  await p.locator(".workspace-admin-badge").waitFor();
  assert.match(
    await p.locator(".workspace-admin-badge").innerText(),
    /ADMIN-FIXTURE/,
  );
  assert.equal(await trigger.isDisabled(), true);
  assert.equal(count("surface-cut-capability"), beforeAdmin);
  feature = true;
  await open();
  await enter();
  await runPreview();
  await close();
  await dialog.waitFor({ state: "detached" });
  assert.equal(count("surface-cut-cancel"), 0);
  await p.goto(base + "/?teamId=team&lang=en-US");
  const registration = p.locator(".workbench-step[data-step='04']");
  await registration.waitFor();
  assert.equal(await registration.locator("a").count(), 0);
  assert.match(
    await registration.innerText(),
    /Only team members can register/,
  );
  assert.equal(
    await p
      .getByTestId("workspace-team-trigger")
      .getAttribute("data-workspace-id"),
    "team",
  );
  admin = false;
  await p.goto(base + "/editor/models/" + assetId + "?lang=zh-TW");
  await p.locator('[data-frame-bitmap="composite"]').waitFor();
  const pinnedStart = calls.length;
  await enter();
  await runPreview();
  await close();
  await dialog.waitFor({ state: "detached" });
  const pinned = calls
    .slice(pinnedStart)
    .filter((c) => c.path.includes("surface-cut-"));
  assert(pinned.some((c) => c.path.endsWith("surface-cut-source")));
  assert(pinned.some((c) => c.path.endsWith("surface-cut-preview")));
  assert(!pinned.some((c) => c.path.endsWith("surface-cut-cancel")));
  for (const call of pinned) {
    assert.equal(call.explicit, undefined);
    assert.equal(call.pinned, "team");
  }
  assert.equal(count("surface-cut-apply"), 2);
  assert.equal(count("editor/save"), 0);
  assert(!calls.some((c) => /derive|download|render\//.test(c.path)));
  // Keyboard-only creation and edits do not need coordinates; Shift is the larger step.
  await enter();
  await dialog.getByTestId("cut-clear").click();
  const keyboard = dialog.getByTestId("surface-cut-region");
  await keyboard.focus();
  await p.keyboard.press("Space");
  for (let i = 0; i < 5; i++) {
    await p.keyboard.press("Shift+ArrowRight");
    await p.keyboard.press("Shift+ArrowDown");
  }
  await p.keyboard.press("Enter");
  await runPreview();
  assert.equal(latest().selection.shape, "rectangle");
  await keyboard.focus();
  await p.keyboard.press("ArrowLeft");
  assert(await apply.isDisabled());
  await p.keyboard.press("Delete");
  assert(await previewButton.isDisabled());
  await close();
  await dialog.waitFor({ state: "detached" });
  // Actual touch/DPR=2 path, not simply a desktop viewport resize.
  const m = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });
  m.on("pageerror", (e) => errors.push(e.message));
  await m.route("**/api/**", mockRoute);
  await m.goto(url);
  await m.locator('[data-frame-bitmap="composite"]').waitFor();
  await m.getByRole("button", { name: "移除表面", exact: true }).click();
  const md = m.getByRole("dialog", { name: "移除表面", exact: true });
  await md.getByTestId("surface-cut-source-image").waitFor();
  await m.setViewportSize({ width: 390, height: 760 });
  await md.getByTestId("cut-tool-ellipse").tap();
  await md.getByTestId("cut-circle-lock").tap();
  const overlay = md.getByTestId("surface-cut-region");
  await overlay.scrollIntoViewIfNeeded();
  async function touchPoint(u, v) {
    return overlay.evaluate(
      (el, [u, v]) => {
        const q = el.createSVGPoint();
        q.x = u * 1000;
        q.y = v * 700;
        const a = q.matrixTransform(el.getScreenCTM());
        return { x: a.x, y: a.y };
      },
      [u, v],
    );
  }
  const cdp = await m.context().newCDPSession(m),
    from = await touchPoint(0.3, 0.3),
    to = await touchPoint(0.65, 0.65);
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ ...from, id: 1 }],
  });
  for (let i = 1; i <= 10; i++)
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [
        {
          id: 1,
          x: from.x + ((to.x - from.x) * i) / 10,
          y: from.y + ((to.y - from.y) * i) / 10,
        },
      ],
    });
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await m.waitForFunction(
    () =>
      document
        .querySelector('[data-testid="cut-preview"]')
        ?.matches(':not(:disabled, [aria-disabled="true"])') === true,
  );
  // A CDP drag suppresses the first subsequent synthesized tap even in raw SVG+button minimal repro; consume that on a neutral label.
  await md.locator(".surface-cut-subtitle").tap();
  await md.locator(".surface-cut-depth-precision summary").tap();
  const precision = md.getByTestId("cut-depth-mm");
  await precision.scrollIntoViewIfNeeded();
  assert(await precision.isVisible());
  const precisionBox = await precision.boundingBox();
  assert(precisionBox.y >= 0 && precisionBox.y + precisionBox.height <= 760);
  await precision.fill("45.5");
  await precision.press("Enter");
  await md.locator(".surface-cut-depth-precision summary").click();
  const previewTouch = md.getByTestId("cut-preview");
  await previewTouch.scrollIntoViewIfNeeded();
  await previewTouch.tap();
  await m.waitForFunction(
    () =>
      document
        .querySelector('[data-testid="cut-apply"]')
        ?.matches(':not(:disabled, [aria-disabled="true"])') === true,
    undefined,
    { timeout: 10000 },
  );
  const mobileRecipe = latest();
  assert.equal(mobileRecipe.selection.shape, "ellipse");
  assert.equal(mobileRecipe.depthMm, 45.5);
  const mobileCircle = mobileRecipe.selection.bbox;
  assert(
    Math.abs(
      (mobileCircle[2] - mobileCircle[0]) * 1000 -
        (mobileCircle[3] - mobileCircle[1]) * 700,
    ) < 0.02,
  );
  await md
    .getByRole("img", { name: "裁切結果", exact: true })
    .scrollIntoViewIfNeeded();
  const resultBox = await md
    .getByRole("img", { name: "裁切結果", exact: true })
    .boundingBox();
  assert(resultBox.y >= 0 && resultBox.y + resultBox.height <= 760);
  assert(await md.evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
  const footerCancel = await md
    .getByRole("button", { name: "取消", exact: true })
    .boundingBox();
  const footerSave = await md.getByTestId("cut-apply").boundingBox();
  assert(
    Math.abs(footerCancel.y - footerSave.y) < 2 &&
      footerCancel.x !== footerSave.x,
    "Mobile footer actions must stay in one row",
  );
  await m.screenshot({
    path: ".local/surface-cut-mobile-touch.png",
    animations: "disabled",
  });
  await md.getByRole("button", { name: "取消", exact: true }).tap();
  await md.waitFor({ state: "detached" });
  await m.close();

  assert.deepEqual(errors, []);
  console.log(
    "Built surface-cut browser fixture passed: exact raster/letterbox/source races; rectangle, ellipse/circle, concave polygon, depth/through, preview staleness, role/feature/format/source/dirty gating, mobile, expiry/malformed response, cancel and uncertain/successful apply; no model binary.",
  );
} finally {
  await browser.close();
  await new Promise((r) => server.httpServer.close(r));
}
