import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { createServer } from "vite";
import { mkdirSync } from "node:fs";
// Requires parent's explicitly disposable loopback API fixture (PG/MinIO/VTK, synthetic identity).
if (
  process.env.WORKSHOP_V23_BROWSER_FIXTURE !== "1" ||
  !process.env.WORKSHOP_V23_BROWSER_TOKEN
)
  throw Error(
    "Explicit disposable browser fixture and synthetic token required.",
  );
const apiPort = Number(process.env.WORKSHOP_API_PORT || 58624),
  webPort = Number(process.env.WORKSHOP_V23_BROWSER_PORT || 58625);
assert(Number.isInteger(apiPort) && Number.isInteger(webPort));
process.env.WORKSHOP_API_PORT = String(apiPort);
const server = await createServer({
  server: { host: "127.0.0.1", port: webPort, strictPort: true },
});
await server.listen();
const browser = await chromium.launch(
  process.env.WORKSHOP_CHROMIUM
    ? { executablePath: process.env.WORKSHOP_CHROMIUM, headless: true }
    : { channel: "chrome", headless: true },
);
function cube() {
  const positions = [
    -0.1, -0.05, -0.04, 0.1, -0.05, -0.04, 0.1, 0.05, -0.04, -0.1, 0.05, -0.04,
    -0.1, -0.05, 0.04, 0.1, -0.05, 0.04, 0.1, 0.05, 0.04, -0.1, 0.05, 0.04,
  ];
  const indices = [
    0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2,
    3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7,
  ];
  const bin = Buffer.alloc(positions.length * 4 + indices.length * 2);
  positions.forEach((n, i) => bin.writeFloatLE(n, i * 4));
  indices.forEach((n, i) => bin.writeUInt16LE(n, positions.length * 4 + i * 2));
  const gltf = {
    asset: { version: "2.0" },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }],
    buffers: [{ byteLength: bin.length }],
    bufferViews: [
      {
        buffer: 0,
        byteOffset: 0,
        byteLength: positions.length * 4,
        target: 34962,
      },
      {
        buffer: 0,
        byteOffset: positions.length * 4,
        byteLength: indices.length * 2,
        target: 34963,
      },
    ],
    accessors: [
      {
        bufferView: 0,
        componentType: 5126,
        count: 8,
        type: "VEC3",
        min: [-0.1, -0.05, -0.04],
        max: [0.1, 0.05, 0.04],
      },
      {
        bufferView: 1,
        componentType: 5123,
        count: indices.length,
        type: "SCALAR",
        min: [0],
        max: [7],
      },
    ],
  };
  const raw = Buffer.from(JSON.stringify(gltf));
  const json = Buffer.concat([
    raw,
    Buffer.alloc((4 - (raw.length % 4)) % 4, 32),
  ]);
  const head = Buffer.alloc(12);
  head.write("glTF");
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(12 + 8 + json.length + 8 + bin.length, 8);
  const chunk = (data, type) => {
    const h = Buffer.alloc(8);
    h.writeUInt32LE(data.length);
    h.writeUInt32LE(type, 4);
    return Buffer.concat([h, data]);
  };
  return Buffer.concat([head, chunk(json, 0x4e4f534a), chunk(bin, 0x004e4942)]);
}
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 960 },
  });
  page.setDefaultTimeout(60000);
  const evidence = process.env.WORKSHOP_EDITOR_EVIDENCE;
  if (evidence) mkdirSync(evidence, { recursive: true });
  const report = (text) => console.log("PASS", text);
  await page.route("**/api/**", async (route) =>
    route.continue({
      headers: {
        ...(await route.request().allHeaders()),
        authorization: "Bearer " + process.env.WORKSHOP_V23_BROWSER_TOKEN,
      },
    }),
  );
  const calls = [],
    errors = [],
    pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  page.on("request", (request) => {
    if (new URL(request.url()).pathname.startsWith("/api/")) {
      calls.push({
        path: new URL(request.url()).pathname,
        method: request.method(),
        body: request.postData(),
      });
    }
  });
  page.on("response", async (response) => {
    if (
      new URL(response.url()).pathname.startsWith("/api/") &&
      response.headers()["content-type"]?.includes("application/json")
    ) {
      try {
        const body = await response.json();
        if (body.code !== 0)
          errors.push({ path: new URL(response.url()).pathname, body });
      } catch {}
    }
  });
  const origin = server.resolvedUrls.local[0],
    unique = "Browser-" + Date.now();
  await page.goto(origin + "models");
  await page
    .getByRole("button", { name: "匯入模型", exact: true })
    .click({ timeout: 15000 });
  await page.locator(".model-import-modal input[type=file]").setInputFiles({
    name: "cube.glb",
    mimeType: "model/gltf-binary",
    buffer: cube(),
  });
  await page
    .locator(".model-import-modal .model-name-control input")
    .fill(unique);
  await page.locator(".model-import-modal form button[type=submit]").click();
  const card = page
    .locator(".library-result-list li")
    .filter({ hasText: "SINGLE-" + unique });
  await card.waitFor({ timeout: 120000 });
  await card.getByRole("button", { name: "檢視", exact: true }).click();
  const preview = page.locator(".asset-six-modal");
  await preview.waitFor();
  await page.waitForFunction(
    () =>
      [...document.querySelectorAll(".asset-six-modal img")].filter(
        (img) => img.complete && img.naturalWidth > 0,
      ).length === 7,
  );
  await preview.locator(".six-gallery-view").first().click();
  const initialView = await preview
    .locator(".six-gallery-view.is-current")
    .getAttribute("aria-label");
  await preview.locator(".six-gallery-view.is-current").hover();
  await page.mouse.wheel(0, 180);
  await page.waitForFunction(
    (previous) =>
      document
        .querySelector(".asset-six-modal .six-gallery-view.is-current")
        ?.getAttribute("aria-label") !== previous,
    initialView,
  );
  assert.equal(await preview.locator(".six-gallery-view").count(), 7);
  await page.keyboard.press("Escape");
  await preview.waitFor({ state: "detached" });
  report("Seven actual PNGs, enlarged gallery and wheel switching");
  await card.getByRole("button", { name: "編輯", exact: true }).click();
  await page.waitForURL(/\/editor\/models\//);
  await page
    .locator(".stage-assembly-canvas img[data-frame-bitmap=composite]")
    .first()
    .waitFor({ timeout: 60000 });
  // Calibration uses camera-only navigation; dragging must not persist a
  // world transform, which is valid only for assembly instances.
  const canvas = page.locator(".stage-assembly-canvas");
  const beforeOrbit = await canvas.getAttribute("data-frame");
  const bitmap = await canvas
    .locator('[data-frame-bitmap="composite"]')
    .boundingBox();
  assert(bitmap);
  await page.mouse.move(
    bitmap.x + bitmap.width / 2,
    bitmap.y + bitmap.height / 2,
  );
  await page.mouse.down();
  await page.mouse.move(
    bitmap.x + bitmap.width / 2 + 45,
    bitmap.y + bitmap.height / 2 + 16,
    { steps: 5 },
  );
  await page.mouse.up();
  await page.waitForFunction(
    (before) =>
      document
        .querySelector(".stage-assembly-canvas")
        .getAttribute("data-frame") !== before,
    beforeOrbit,
    { timeout: 60000 },
  );
  await canvas.locator('[data-frame-bitmap="composite"]').waitFor();
  const dimension = page.locator(".stage-assembly-editor .axes input").first();
  await dimension.fill("150");
  await dimension.press("Tab");
  await page.waitForTimeout(500);
  const saveResponse = page.waitForResponse((r) =>
    r.url().endsWith("/api/workbench/v1/editor/save"),
  );
  await page.locator(".stage-editor-footer button").last().click();
  const savedResponse = await saveResponse;
  const singleSave = JSON.parse(savedResponse.request().postData());
  assert.equal(singleSave.kind, "single");
  assert.deepEqual(singleSave.scene.instances[0].positionMm, [0, 0, 0]);
  assert.deepEqual(singleSave.scene.instances[0].rotationDeg, [0, 0, 0]);
  assert.equal(singleSave.scene.instances[0].dimensionsMm[0], 150);

  assert(
    savedResponse.ok(),
    "editor/save: " +
      savedResponse.status() +
      " " +
      (await savedResponse.text()),
  );
  await page.waitForURL(/\/models(?:\?|$)/, { timeout: 120000 });
  report("Single GLB calibration, camera orbit and save");
  await page.goto(origin + "editor/new");
  await page.locator(".stage-editor-empty").waitFor();
  await page.locator(".stage-editor-empty button.primary").click();
  assert(
    await page
      .locator(".stage-left-tools input")
      .evaluate((el) => document.activeElement === el),
  );
  const sourceButton = page
    .locator(".stage-assembly-editor aside button")
    .filter({ hasText: "SINGLE-" + unique })
    .first();
  await sourceButton.click({ timeout: 30000 });
  await page.getByRole("button", { name: "加入到場景", exact: true }).click();
  await page
    .locator(".stage-assembly-canvas img[data-frame-bitmap=composite]")
    .first()
    .waitFor({ timeout: 60000 });
  const surface = page.locator(".stage-assembly-canvas");
  const activeRaster = surface.locator('[data-frame-layer="current"]');
  const raster = activeRaster.locator('[data-frame-bitmap="composite"]');
  const waitFrame = async (prior) => {
    await page.waitForFunction(
      (p) =>
        document
          .querySelector(".stage-assembly-canvas")
          ?.getAttribute("data-frame") !== p,
      prior,
      { timeout: 60000 },
    );
    await page
      .locator(
        ".stage-assembly-canvas[aria-busy=false] [data-frame-bitmap=composite]",
      )
      .waitFor();
    await raster.evaluate((img) => img.decode());
  };
  const actionFrame = async (action, predicate) => {
    const previous = await surface.getAttribute("data-frame");
    const event = page.waitForResponse(
      (r) =>
        r.url().endsWith("/editor/frame") &&
        predicate(r.request().postDataJSON()),
      { timeout: 60000 },
    );
    await action();
    const response = await event;
    const envelope = await response.json();
    assert.equal(envelope.code, 0, JSON.stringify(envelope).slice(0, 300));
    await waitFrame(previous);
    return { payload: response.request().postDataJSON(), data: envelope.data };
  };
  await page
    .locator(
      ".stage-assembly-canvas[aria-busy=false] [data-frame-bitmap=outline]",
    )
    .waitFor();
  const front = await actionFrame(
    async () => {
      await page.getByTestId("view-picker-toggle").click();
      await page.locator(".stage-view-options [data-view=front]").click();
    },
    (p) => p.view === "front",
  );
  await page.getByTestId("view-picker-toggle").click();
  // Select two reliably interior model pixels (actual VTK alpha silhouette).
  const pts = await surface
    .locator('[data-frame-bitmap="object"]')
    .evaluate(async (img) => {
      await img.decode();
      const c = document.createElement("canvas");
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      const g = c.getContext("2d", { willReadFrequently: true });
      g.drawImage(img, 0, 0);
      const a = g.getImageData(0, 0, c.width, c.height).data;
      let best = { start: 0, len: 0, y: 0 };
      for (let y = 1; y < c.height - 1; y++) {
        let start = -1;
        for (let x = 1; x < c.width - 1; x++) {
          const covered = a[(y * c.width + x) * 4 + 3] > 240;
          if (covered && start < 0) start = x;
          if ((!covered || x === c.width - 2) && start >= 0) {
            if (
              x - start > best.len ||
              (x - start === best.len &&
                Math.abs(y - c.height / 2) < Math.abs(best.y - c.height / 2))
            )
              best = { start, len: x - start, y };
            start = -1;
          }
        }
      }
      if (best.len < 16) throw Error("No reliable rendered model interior");
      return [0.3, 0.7].map((p) => [
        (best.start + p * best.len) / c.width,
        (best.y + 0.5) / c.height,
      ]);
    });
  const xy = async ([u, v]) =>
    raster.evaluate(
      (img, [u, v]) => {
        const r = img.getBoundingClientRect(),
          scale = Math.min(
            r.width / img.naturalWidth,
            r.height / img.naturalHeight,
          );
        return {
          x:
            r.left +
            (r.width - img.naturalWidth * scale) / 2 +
            u * img.naturalWidth * scale,
          y:
            r.top +
            (r.height - img.naturalHeight * scale) / 2 +
            v * img.naturalHeight * scale,
        };
      },
      [u, v],
    );
  const a = await xy(pts[0]),
    b = await xy(pts[1]);
  const oldBitmap = await raster.getAttribute("src");
  await page.getByRole("button", { name: "量測", exact: true }).first().click();
  await page.mouse.move(a.x, a.y);
  assert.equal(
    await surface
      .locator(".stage-assembly-hit")
      .evaluate((el) => getComputedStyle(el).backgroundColor),
    "rgba(0, 0, 0, 0)",
  );
  assert.equal(await raster.getAttribute("src"), oldBitmap);
  await page.mouse.click(a.x, a.y);
  await page.waitForFunction(
    () =>
      document
        .querySelector(".stage-assembly-canvas")
        ?.getAttribute("aria-busy") === "false",
  );
  const measureReply = page.waitForResponse(
    (r) =>
      r.url().endsWith("/editor/frame") &&
      r.request().postDataJSON().points.length === 2,
  );
  await page.mouse.click(b.x, b.y);
  const measured = await (await measureReply).json();
  assert.equal(measured.code, 0);
  assert(measured.data.distanceMm > 0);
  await surface.locator("output").waitFor();
  assert.equal(
    await surface.locator("output").innerText(),
    measured.data.distanceMm.toFixed(2) + " mm",
  );
  assert.equal(await surface.locator(".stage-assembly-line line").count(), 1);
  await page.mouse.move(b.x + 4, b.y + 4);
  assert.equal(await surface.locator(".stage-assembly-line line").count(), 1);
  if (evidence)
    await page.screenshot({ path: evidence + "/native-measure.png" });
  report(
    "Selected outline and two native points, persistent measurement line and hover transparent",
  );
  await page.locator(".stage-editor-toolbar button").last().click();
  const drag = async (button, dx, dy) => {
    const p = await xy([0.5, 0.5]);
    await page.mouse.move(p.x, p.y);
    await page.mouse.down({ button });
    await page.mouse.move(p.x + dx, p.y + dy, { steps: 8 });
    await page.mouse.up({ button });
  };
  // Watch actual raster changes: old frame must never reappear after promotion.
  await page.evaluate(() => {
    window.__frames = [];
    const node = document.querySelector(".stage-assembly-canvas");
    const read = () => {
      const img = node.querySelector('[data-frame-bitmap="composite"]');
      const src = img?.getAttribute("src");
      if (src && window.__frames.at(-1) !== src) window.__frames.push(src);
    };
    read();
    const obs = new MutationObserver(read);
    obs.observe(node, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["src"],
    });
    window.__stopFrames = () => obs.disconnect();
  });
  let releaseNative, markNative;
  const nativeGate = new Promise((resolve) => {
    releaseNative = resolve;
  });
  const nativeHeld = new Promise((resolve) => {
    markNative = resolve;
  });
  const delayedPath = "**/api/workbench/v1/editor/frame";
  const delayedFrame = async (route) => {
    const payload = route.request().postDataJSON();
    if (!payload.scene.instances[0].positionMm.some((v) => Math.abs(v) > 0.001))
      return route.fallback();
    const response = await route.fetch({
      headers: {
        ...(await route.request().allHeaders()),
        authorization: "Bearer " + process.env.WORKSHOP_V23_BROWSER_TOKEN,
      },
    });
    markNative();
    await nativeGate;
    await route.fulfill({ response });
  };
  await page.route(delayedPath, delayedFrame);
  const priorFrame = await surface.getAttribute("data-frame");
  const p = await xy([0.5, 0.5]);
  await page.mouse.move(p.x, p.y);
  await page.mouse.down({ button: "right" });
  await page.mouse.move(p.x + 62, p.y + 14, { steps: 8 });
  const movedLayer = activeRaster.locator(
    'canvas[data-frame-motion="transient-raster"]',
  );
  await movedLayer.waitFor();
  assert(await movedLayer.isVisible());
  const intermediate = await movedLayer.evaluate((canvas) =>
    canvas.toDataURL(),
  );
  assert(!(await raster.isVisible()));
  const translation = actionFrame(
    () => page.mouse.up({ button: "right" }),
    (p) => p.scene.instances[0].positionMm.some((v) => Math.abs(v) > 0.001),
  );
  await nativeHeld;
  assert.equal(await surface.getAttribute("data-frame"), priorFrame);
  assert(await movedLayer.isVisible());
  assert.equal(
    await movedLayer.evaluate((canvas) => canvas.toDataURL()),
    intermediate,
  );
  if (evidence)
    await page.screenshot({ path: evidence + "/native-drag-pending.png" });
  releaseNative();
  const translated = await translation;
  await page.unroute(delayedPath, delayedFrame);
  assert(await raster.isVisible());
  assert.equal(await movedLayer.isVisible(), false);
  assert.equal(await surface.locator('[data-frame-layer="staged"]').count(), 0);
  assert.deepEqual(translated.payload.centerMm, front.data.centerMm);
  assert.equal(translated.payload.spanMm, front.data.spanMm);
  const frameOrder = await page.evaluate(() => {
    window.__stopFrames();
    return {
      count: window.__frames.length,
      returned: window.__frames.slice(1).includes(window.__frames[0]),
    };
  });
  assert(frameOrder.count >= 2 && !frameOrder.returned);
  report(
    "Live 2D translated selected layer retained through a delayed native response, then single decoded promotion",
  );
  const rotated = await actionFrame(
    () => drag("left", 34, 12),
    (p) => p.scene.instances[0].rotationDeg.some((v) => Math.abs(v) > 0.001),
  );
  const oldRot = rotated.payload.scene.instances[0].rotationDeg;
  await actionFrame(
    () => page.getByRole("button", { name: "復原", exact: true }).click(),
    (p) => p.scene.instances[0].rotationDeg.every((v) => Math.abs(v) < 0.001),
  );
  await actionFrame(
    () => page.getByRole("button", { name: "重做", exact: true }).click(),
    (p) =>
      JSON.stringify(p.scene.instances[0].rotationDeg) ===
      JSON.stringify(oldRot),
  );
  await actionFrame(
    () => page.locator(".stage-zoom button").last().click(),
    (p) => p.spanMm < rotated.data.spanMm,
  );
  // Force an obsolete native frame to finish after a newer view intent is
  // already selected. The queue must never display the obsolete sequence.
  let releaseOld, markOld;
  const oldGate = new Promise((resolve) => {
    releaseOld = resolve;
  });
  const oldHeld = new Promise((resolve) => {
    markOld = resolve;
  });
  let staleSeq;
  const holdOld = async (route) => {
    const body = route.request().postDataJSON();
    if (body.view !== "right") return route.fallback();
    staleSeq = body.frameSeq;
    const response = await route.fetch({
      headers: {
        ...(await route.request().allHeaders()),
        authorization: "Bearer " + process.env.WORKSHOP_V23_BROWSER_TOKEN,
      },
    });
    markOld();
    await oldGate;
    await route.fulfill({ response });
  };
  await page.route(delayedPath, holdOld);
  await page.evaluate(() => {
    window.__frameSequences = [];
    const node = document.querySelector(".stage-assembly-canvas");
    const obs = new MutationObserver(() =>
      window.__frameSequences.push(node.getAttribute("data-frame")),
    );
    obs.observe(node, { attributes: true, attributeFilter: ["data-frame"] });
    window.__stopSeq = () => obs.disconnect();
  });
  await page.getByTestId("view-picker-toggle").click();
  await page.locator(".stage-view-options [data-view=right]").click();
  await oldHeld;
  const newest = actionFrame(
    () => page.locator(".stage-view-options [data-view=top]").click(),
    (p) => p.view === "top",
  );
  await page.waitForFunction(
    () =>
      document
        .querySelector(".stage-view-options [data-view=top]")
        ?.getAttribute("aria-pressed") === "true",
  );
  releaseOld();
  const top = await newest;
  const shownSequences = await page.evaluate(() => {
    window.__stopSeq();
    return window.__frameSequences;
  });
  assert(
    !shownSequences.includes(String(staleSeq)),
    "stale native frame was painted",
  );
  assert.equal(
    await surface.getAttribute("data-frame"),
    String(top.payload.frameSeq),
  );
  await page.unroute(delayedPath, holdOld);
  report("Obsolete native response suppressed after newer camera intent");
  await page.locator(".stage-fold-left").click();
  await page.locator(".stage-fold-left").click();
  await page.locator(".stage-fold-right").click();
  await page.locator(".stage-fold-right").click();
  report(
    "Native translation, rotation, undo/redo, camera zoom, panel collapse; no old PNG replay",
  );
  if (process.env.WORKSHOP_NATIVE_LIBRARY_FIXTURE === "1") {
    for (const name of ["Browser Arm", "Browser Gripper"]) {
      const source = page
        .locator(
          ".stage-source-category .stage-source-vendor .stage-source-list button",
        )
        .filter({ hasText: name })
        .first();
      await source.waitFor();
      await source.click();
      const popup = page.locator(".stage-source-preview");
      await popup.locator("img").waitFor();
      assert.equal(
        await popup.locator(".stage-source-preview-views button").count(),
        7,
      );
      await popup.locator(".stage-source-preview-views button").nth(1).click();
      await popup.locator("img").waitFor();
      await actionFrame(
        () => popup.locator(".stage-source-add").click(),
        (p) => p.scene.instances.length === (name === "Browser Arm" ? 2 : 3),
      );
      const slider = page.locator('input[type="range"]').first();
      await slider.waitFor();
      if (await slider.count()) {
        const joint = await slider.getAttribute("aria-label");
        await actionFrame(
          () => slider.press("End"),
          (p) => p.scene.instances.at(-1).joints?.[joint] !== undefined,
        );
      }
    }
    // The native fixture links are base/arm/grip without an authored flange.
    // Explicitly select its terminal grip link rather than inventing a flange.
    await page.getByTestId("mount-start").click();
    const target = page.getByTestId("mount-target");
    await target.waitFor();
    assert.match(await target.innerText(), /Browser Arm/u);
    assert.equal(
      await page.getByTestId("mount-point").innerText(),
      "請選擇安裝位置",
    );
    const confirm = page.getByTestId("mount-confirm");
    assert(await confirm.isDisabled(), "unknown mount requires manual choice");
    const link = page.getByTestId("mount-custom-point");
    const mounting = (p) =>
      !!p.scene.instances.at(-1).parentId &&
      p.scene.instances.at(-1).linkId === "grip";
    await actionFrame(() => link.selectOption("grip"), mounting);
    assert.equal(
      await page.getByTestId("mount-status").innerText(),
      "安裝預覽",
    );
    await actionFrame(() => confirm.click(), mounting);
    assert.equal(await page.getByTestId("mount-status").innerText(), "已安裝");
    report(
      "Native category/vendor nesting, two more models, library joint and end-effector mounting",
    );
  }
  if (evidence)
    await page.screenshot({ path: evidence + "/native-assembly.png" });
  await page.locator(".stage-editor-footer input").fill(unique + "-scene");
  await page.locator(".stage-editor-footer button").last().click();
  await page.waitForURL(/\/models\/assemblies(?:\?|$)/, { timeout: 120000 });
  const saved = page
    .locator(".library-result-list li")
    .filter({ hasText: "ASSEMBLY-" + unique + "-scene" });
  await saved.waitFor({ timeout: 60000 });
  await saved.getByRole("button", { name: "編輯", exact: true }).click();
  await page.waitForURL(/\/editor\/assemblies\//);
  await page
    .locator(".stage-assembly-canvas img[data-frame-bitmap=composite]")
    .first()
    .waitFor({ timeout: 60000 });
  assert.equal(
    await page.locator(".stage-scene-instance").count(),
    process.env.WORKSHOP_NATIVE_LIBRARY_FIXTURE === "1" ? 3 : 1,
  );
  report("Multi-model scene saved and reopened");
  // Native URDF primitives exercise the real loader, plus radian -> degree UI.
  const urdf = Buffer.from(`<?xml version="1.0"?>
  <robot name="browser_rig">
    <link name="base"><visual><geometry><box size="0.1 0.1 0.1"/></geometry></visual></link>
    <link name="arm"><visual><origin xyz="0.1 0 0"/><geometry><box size="0.2 0.03 0.03"/></geometry></visual></link>
    <joint name="hinge" type="revolute"><parent link="base"/><child link="arm"/><origin xyz="0 0 0.05"/><axis xyz="0 0 1"/><limit lower="-1.57" upper="1.57" effort="10" velocity="1"/></joint>
  </robot>`);
  await page.goto(origin + "models");
  await page
    .getByRole("button", { name: "匯入模型", exact: true })
    .click({ timeout: 15000 });
  await page.locator(".model-import-modal input[type=file]").setInputFiles({
    name: "browser-rig.urdf",
    mimeType: "application/xml",
    buffer: urdf,
  });
  await page
    .locator(".model-import-modal .model-name-control input")
    .fill(unique + "-rig");
  await page.locator(".model-import-modal form button[type=submit]").click();
  const rig = page
    .locator(".library-result-list li")
    .filter({ hasText: "SINGLE-" + unique + "-rig" });
  await rig.waitFor({ timeout: 120000 });
  await rig.getByRole("button", { name: "編輯", exact: true }).click();
  await page.waitForURL(/\/editor\/models\//);
  await page
    .locator(".stage-assembly-canvas img[data-frame-bitmap=composite]")
    .first()
    .waitFor({ timeout: 60000 });
  const slider = page.getByRole("slider", { name: "hinge" });
  await slider.waitFor({ timeout: 30000 });
  const frame = page.waitForRequest(
    (req) => {
      if (!req.url().endsWith("/api/workbench/v1/editor/frame")) return false;
      return req
        .postDataJSON()
        .scene.instances.some((row) => row.joints?.hinge > 0.1);
    },
    { timeout: 60000 },
  );
  await slider.focus();
  await slider.press("End");
  const jointRequest = await frame;
  const jointResponse = await jointRequest.response();
  assert(
    jointResponse && jointResponse.ok(),
    "joint frame must finish before save",
  );
  assert.match(await slider.getAttribute("aria-valuetext"), /°$/);
  const urdfSave = page.waitForResponse((r) =>
    r.url().endsWith("/api/workbench/v1/editor/save"),
  );
  await page.locator(".stage-editor-footer button").last().click();
  const urdfSaved = await urdfSave;
  assert(
    urdfSaved.ok(),
    "URDF editor/save: " + urdfSaved.status() + " " + (await urdfSaved.text()),
  );
  await page.waitForURL(/\/models(?:\?|$)/, { timeout: 120000 });
  await rig.getByRole("button", { name: "編輯", exact: true }).click();
  await page.waitForURL(/\/editor\/models\//);
  const reopenedJoint = page.getByRole("slider", { name: "hinge" });
  await reopenedJoint.waitFor({ timeout: 30000 });
  assert(
    Number(await reopenedJoint.inputValue()) > 0.1,
    "joint preset persisted across overwrite and reopen",
  );
  assert.deepEqual(pageErrors, []);
  assert(
    calls.every(
      (x) =>
        x.method === "POST" &&
        (x.path.startsWith("/api/workbench/v1/") ||
          x.path.startsWith("/api/image2cad/v1/")),
    ),
  );
  for (const name of [
    "asset/import",
    "asset/preview",
    "editor/open",
    "editor/frame",
    "editor/save",
  ]) {
    assert(calls.some((x) => x.path === `/api/workbench/v1/${name}`));
  }
  assert.deepEqual(errors, []);
  console.log(
    "PASS: real Chromium -> Vite -> API -> disposable PG/S3-compatible fixture/VTK: GLB import+protected preview, calibration overwrite, assembly create+open, native URDF joint edit+overwrite+reopen. Official identity synthetic, AI not exercised.",
  );
} catch (error) {
  console.error(error);
  throw error;
} finally {
  await browser.close();
  await server.close();
}
