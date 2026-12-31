import {
  fixtureMediaTypes,
  fixtureRuntimeLimits,
  fixtureEditorLimits,
} from "./fixtures/media-policy.mjs";
/** Real Chromium pointer testing; optional loopback native Render fixture
 * proves signed pixels with actual asymmetric GLB/URDF, not a screenshot mock.
 */
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright-core";
import { createServer } from "vite";
import { framePngFor } from "./fixtures/render-frame.mjs";

const native = process.env.WORKSHOP_MOTION_RENDER_FIXTURE;
const dpr = Number(process.env.WORKSHOP_MOTION_DPR || 1);
const evidence = process.env.WORKSHOP_MOTION_EVIDENCE;
const detailEvidence = evidence && process.env.WORKSHOP_MOTION_DETAIL === "1";
if (evidence) mkdirSync(evidence, { recursive: true });

const server = await createServer({
  server: { host: "127.0.0.1", port: 0, hmr: false },
});
await server.listen();
const browser = await chromium.launch({
  ...(process.env.WORKSHOP_CHROMIUM
    ? { executablePath: process.env.WORKSHOP_CHROMIUM }
    : { channel: "chrome" }),
  headless: true,
});
const origin = server.resolvedUrls.local[0];
const glb = {
  id: "glb-fixture",
  name: "SINGLE-Asymmetric GLB",
  kind: "single",
  source: "workspace",
  format: "glb",
  revision: 0,
  dimensionsMm: [400, 240, 500],
  locked: false,
  editable: true,
  controls: [],
  links: [],
  jointPreset: {},
};
const urdf = {
  ...glb,
  id: "urdf-fixture",
  name: "SINGLE-Asymmetric URDF",
  format: "urdf",
  links: ["base"],
};
const assembly = {
  ...glb,
  id: "assembly-fixture",
  name: "ASSEMBLY-Mixed",
  kind: "assembly",
};
const row = (asset, id, positionMm = [0, 0, 0]) => ({
  id,
  assetId: asset.id,
  assetRevision: 0,
  name: asset.name,
  positionMm,
  rotationDeg: [0, 0, 0],
  joints: {},
});

const frames = [];
const errors = [];
let held = false;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: dpr,
  });
  assert.equal(await page.evaluate(() => window.devicePixelRatio), dpr);
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("response", (response) => {
    if (response.url().includes("/api/"))
      assert(
        !/model\/|application\/(octet-stream|zip)/iu.test(
          response.headers()["content-type"] ?? "",
        ),
      );
  });
  await page.route("**/api/**", async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    const ok = (data) =>
      route.fulfill({ json: { code: 0, message: "Success", data } });
    if (path.endsWith("access/context"))
      return ok({
        runtimeLimits: fixtureRuntimeLimits,
        editorLimits: fixtureEditorLimits,
        actorNt: "NT001",
        actorName: "Motion Test",
        isAdmin: false,
        workspaces: [
          {
            teamId: "team-1",
            teamName: "Test",
            role: { canRead: true, canEdit: true, canSubmitRegistration: true },
          },
        ],
        activeTeamId: "team-1",
        permissions: {
          canRead: true,
          canEdit: true,
          canSubmitRegistration: true,
        },
        libraryAdmin: false,
        features: {},
        mediaLimits: {
          ...fixtureMediaTypes,
          interactiveRetryBaseSeconds: 10,
          imageMaxBytes: 10000000,
          videoMaxBytes: 200000000,
          videoMaxSeconds: 180,
        },
      });
    if (path.endsWith("asset/list"))
      return ok({ items: [], total: 0, page: 1, pageSize: 9 });
    if (path.endsWith("editor/open")) {
      const { assetId } = req.postDataJSON();
      const mixed = assetId === assembly.id;
      const asset = assetId === urdf.id ? urdf : glb;
      return ok({
        asset: mixed ? assembly : asset,
        sources: mixed ? [glb, urdf] : [asset],
        editable: true,
        scene: {
          schemaVersion: 1,
          instances: mixed
            ? [
                row(glb, "selected", [-300, 0, 0]),
                row(urdf, "fixed", [300, 0, 0]),
              ]
            : [row(asset, "selected")],
        },
      });
    }
    if (path.endsWith("editor/frame")) {
      const body = req.postDataJSON();
      frames.push(body);
      if (held) await wait(400);
      if (native) {
        const response = await fetch(native + "/frame", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        const result = await response.json();
        assert.equal(result.code, 0, JSON.stringify(result).slice(0, 300));
        // The browser may abandon an old response during a viewport change.
        return route.fulfill({ json: result }).catch((error) => {
          if (
            !String(error).includes(
              "Target page, context or browser has been closed",
            ) &&
            !String(error).includes("Invalid InterceptionId") &&
            !String(error).includes("Request is already handled")
          )
            throw error;
        });
      }
      const image = framePngFor(body.viewport);
      return ok({
        frameSeq: body.frameSeq,
        view: body.view,
        spanMm: body.spanMm ?? 1200,
        centerMm: body.centerMm ?? [0, 120, 0],
        azimuth: body.view === "front" ? 0 : body.azimuth,
        elevation: body.view === "front" ? 0 : body.elevation,
        right: [1, 0, 0],
        up: [0, 1, 0],
        selected: body.selected ?? "",
        imageBase64: image,
        layerBase64: image,
        backgroundBase64: image,
        approximate: false,
        originalTriangles: 36,
        renderedTriangles: 36,
      });
    }
    return route.fulfill({ status: 404, body: "Unexpected " + path });
  });
  const surface = page.locator(".stage-assembly-canvas");
  const composite = surface.locator(
    '[data-frame-layer="current"] [data-frame-bitmap="composite"]',
  );
  const transition = surface.locator(
    '[data-frame-layer="current"] canvas[data-frame-motion]',
  );
  const ready = async (prior) => {
    await page.waitForFunction(
      (old) => {
        const root = document.querySelector(".stage-assembly-canvas");
        return (
          root?.getAttribute("aria-busy") === "false" &&
          root.dataset.frame &&
          (old === null || root.dataset.frame !== old)
        );
      },
      prior ?? null,
      { timeout: 60000 },
    );
    await composite.waitFor();
  };
  const go = async (url) => {
    await page.goto(origin + url + "?teamId=team-1");
    await ready();
  };
  const front = async () => {
    const prior = await surface.getAttribute("data-frame");
    const button = page.getByTestId("view-picker-toggle");
    if ((await button.getAttribute("aria-expanded")) === "false")
      await button.click();
    await page.locator(".stage-view-options [data-view=front]").click();
    await ready(prior);
    if ((await button.getAttribute("aria-expanded")) === "true")
      await button.click();
  };
  const marker = async (locator, color) =>
    locator.evaluate(async (node, type) => {
      const c = document.createElement("canvas");
      if (node instanceof HTMLImageElement) {
        await node.decode();
        c.width = node.naturalWidth;
        c.height = node.naturalHeight;
      } else {
        c.width = node.width;
        c.height = node.height;
      }
      const g = c.getContext("2d");
      g.drawImage(node, 0, 0);
      const p = g.getImageData(0, 0, c.width, c.height).data;
      let x = 0,
        y = 0,
        n = 0;
      for (let i = 0; i < p.length; i += 4) {
        const [r, gr, b, a] = p.subarray(i, i + 4);
        const hit =
          type === "yellow"
            ? r > 55 && gr > 45 && b < Math.min(r, gr) * 0.7
            : r > 50 && r > gr * 1.5 && r > b * 1.5;
        if (a > 160 && hit) {
          x += (i / 4) % c.width;
          y += Math.floor(i / 4 / c.width);
          n++;
        }
      }
      if (!n) return null;
      // Motion backing stores may use bounded DPR; compare in canonical
      // coordinates and pixel area instead of confusing local samples for pose.
      const canonical = node
        .closest(".studio-frame-visual")
        ?.querySelector('[data-frame-bitmap="composite"]');
      const width = canonical?.naturalWidth || c.width;
      const height = canonical?.naturalHeight || c.height;
      const sx = width / c.width,
        sy = height / c.height;
      return {
        x: (x / n + 0.5) * sx - 0.5,
        y: (y / n + 0.5) * sy - 0.5,
        pixels: n * sx * sy,
        width,
        height,
      };
    }, color);

  const localRaster = async (locator) =>
    locator.evaluate((canvas) => {
      const source = canvas
        .closest(".studio-frame-visual")
        .querySelector('[data-frame-bitmap="composite"]');
      const box = source.getBoundingClientRect(),
        out = canvas.getBoundingClientRect();
      const ratio = Math.min(
        box.width / source.naturalWidth,
        box.height / source.naturalHeight,
      );
      const width = source.naturalWidth * ratio,
        height = source.naturalHeight * ratio;
      const expectedX = box.x + (box.width - width) / 2,
        expectedY = box.y + (box.height - height) / 2;
      const ctx = canvas.getContext("2d");
      const scale = Math.min(
        Math.max(1, Math.min(2, window.devicePixelRatio)),
        2400 / width,
        2400 / height,
        Math.sqrt(1400000 / (width * height)),
      );
      return {
        pixels: canvas.width * canvas.height,
        width: canvas.width,
        height: canvas.height,
        expectedWidth: Math.floor(width * scale),
        expectedHeight: Math.floor(height * scale),
        cssDelta: Math.max(
          Math.abs(out.x - expectedX),
          Math.abs(out.y - expectedY),
          Math.abs(out.width - width),
          Math.abs(out.height - height),
        ),
        smoothing: ctx.imageSmoothingEnabled,
        quality: ctx.imageSmoothingQuality,
      };
    });
  const assertRaster = async (locator) => {
    const b = await localRaster(locator);
    assert(
      b.pixels > 0 &&
        b.pixels <= 1400000 &&
        Math.max(b.width, b.height) <= 2400,
      JSON.stringify(b),
    );
    assert(
      Math.abs(b.width - b.expectedWidth) <= 1 &&
        Math.abs(b.height - b.expectedHeight) <= 1,
      JSON.stringify(b),
    );
    assert(b.cssDelta < 0.6, JSON.stringify(b));
    return b;
  };
  async function drag(
    label,
    button,
    dx,
    dy,
    check,
    color = "red",
    shift = false,
  ) {
    const prior = await surface.getAttribute("data-frame");
    const before = frames.at(-1);
    const count = frames.length;
    const originalMarker = native ? await marker(composite, color) : null;
    const fixedBefore =
      native && label.startsWith("assembly-")
        ? await marker(composite, "yellow")
        : null;
    if (native)
      assert(originalMarker, label + " native marker must be visible");
    const rect = await composite.boundingBox();
    const x = rect.x + rect.width * 0.5,
      y = rect.y + rect.height * 0.5;
    const snapshots = [];
    if (detailEvidence)
      await surface.screenshot({
        path: evidence + "/" + label + "-canvas-before.png",
      });
    await page.mouse.move(x, y);
    if (shift) await page.keyboard.down("Shift");
    await page.mouse.down({ button });
    for (const part of [1 / 3, 2 / 3, 1]) {
      await page.mouse.move(x + dx * part, y + dy * part);
      await transition.waitFor();
      const buffer = await assertRaster(transition);
      assert(buffer.smoothing && buffer.quality === "high");
      assert.equal(
        await page
          .locator('[data-frame-layer="current"]')
          .getAttribute("data-raster-motion"),
        label.includes("pan") || label.includes("move") ? "move" : "rotate",
      );
      const previous = snapshots.at(-1);
      if (previous)
        await page.waitForFunction((old) => {
          const canvas = document.querySelector(
            '[data-frame-layer="current"] canvas[data-frame-motion]',
          );
          return canvas && !canvas.hidden && canvas.toDataURL() !== old;
        }, previous);
      snapshots.push(await transition.evaluate((c) => c.toDataURL()));
      if (detailEvidence)
        await surface.screenshot({
          path:
            evidence + "/" + label + "-canvas-step" + snapshots.length + ".png",
        });
    }
    assert.equal(
      new Set(snapshots).size,
      3,
      label + " local bitmap changes at every intermediate pointer position",
    );
    assert.equal(
      frames.length,
      count,
      label + " no network render on pointermove",
    );
    const intermediate = native ? await marker(transition, color) : null;
    if (fixedBefore) {
      const fixedDuring = await marker(transition, "yellow");
      assert(
        fixedDuring &&
          Math.abs(fixedDuring.x - fixedBefore.x) < 1 &&
          Math.abs(fixedDuring.y - fixedBefore.y) < 1,
        label +
          " independent background marker unchanged by selected-layer animation",
      );
    }
    if (native && Math.abs(dx) > Math.abs(dy))
      assert(
        Math.sign(intermediate.x - originalMarker.x) === Math.sign(dx),
        label + " transient signed marker x",
      );
    if (evidence)
      await page.screenshot({ path: evidence + "/" + label + "-drag.png" });
    held = true;
    await page.mouse.up({ button });
    if (shift) await page.keyboard.up("Shift");
    // Real frame request deliberately held; local raster must be visible with
    // unchanged authoritative frameSeq until the next decoded promotion.
    await page.waitForFunction(
      (p) =>
        document.querySelector(".stage-assembly-canvas")?.dataset.frame === p &&
        document
          .querySelector(".stage-assembly-canvas")
          ?.getAttribute("aria-busy") === "true",
      prior,
    );
    assert(
      await transition.isVisible(),
      label + " preview held across network wait",
    );
    if (evidence)
      await page.screenshot({ path: evidence + "/" + label + "-pending.png" });
    await ready(prior);
    held = false;
    assert.equal(
      await transition.isVisible(),
      false,
      label + " authoritative decoded image promoted",
    );
    assert.equal(
      frames.length,
      count + 1,
      label + " exactly one release frame",
    );
    const after = frames.at(-1);
    check(before, after);
    const finalMarker = native ? await marker(composite, color) : null;
    if (native) {
      assert(finalMarker, label + " final marker visible");
      const axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
      const dir = Math.sign(axis === "x" ? dx : dy);
      assert(
        (finalMarker[axis] - originalMarker[axis]) * dir > 2,
        label +
          " final native pixels follow pointer: " +
          JSON.stringify({ originalMarker, finalMarker }),
      );
    }
    if (fixedBefore) {
      const fixedAfter = await marker(composite, "yellow");
      assert(
        fixedAfter &&
          Math.abs(fixedAfter.x - fixedBefore.x) < 1 &&
          Math.abs(fixedAfter.y - fixedBefore.y) < 1,
        label +
          " independent background marker unchanged after final selected pose",
      );
    }
    if (evidence)
      await page.screenshot({ path: evidence + "/" + label + "-final.png" });
    if (detailEvidence)
      await surface.screenshot({
        path: evidence + "/" + label + "-canvas-final.png",
      });
    console.log(
      "PASS",
      label,
      JSON.stringify({
        originalMarker,
        intermediate,
        finalMarker,
        azimuth: after.azimuth,
        elevation: after.elevation,
        centerMm: after.centerMm,
        rotationDeg: after.scene.instances[0].rotationDeg,
      }),
    );
  }

  await go("editor/models/" + glb.id);
  await front();
  // Wheel keeps the transient canvas visible immediately, sends the new
  // orthographic span, and accepts an additional gesture during pending Render.
  const initialZoomMarker = native ? await marker(composite, "red") : null;
  const zoomPrior = await surface.getAttribute("data-frame");
  const zoomCount = frames.length;
  const initialSpan = frames.at(-1).spanMm ?? 1200;
  const zoomBox = await composite.boundingBox();
  await page.mouse.move(
    zoomBox.x + zoomBox.width / 2,
    zoomBox.y + zoomBox.height / 2,
  );
  held = true;
  await page.mouse.wheel(0, -120);
  await transition.waitFor();
  assert.equal(
    await page
      .locator('[data-frame-layer="current"]')
      .getAttribute("data-raster-motion"),
    "zoom",
  );
  for (let i = 0; i < 100 && frames.length === zoomCount; i++) await wait(10);
  assert.equal(frames.length, zoomCount + 1);
  const transientZoomMarker = native ? await marker(transition, "red") : null;
  if (native)
    assert(
      transientZoomMarker.pixels > initialZoomMarker.pixels,
      "wheel must actually enlarge visible pixels",
    );
  if (evidence)
    await page.screenshot({ path: evidence + "/wheel-zoom-pending.png" });
  const firstZoom = frames.at(-1).spanMm;
  assert(firstZoom < initialSpan);
  await page.mouse.wheel(0, -120);
  await ready(zoomPrior);
  held = false;
  assert(Math.abs(frames.at(-1).spanMm - firstZoom / 1.13) < 1e-6);
  assert.equal(await transition.isVisible(), false);
  const finalZoomMarker = native ? await marker(composite, "red") : null;
  if (native)
    assert(
      finalZoomMarker.pixels > transientZoomMarker.pixels,
      "server raster zooms by the same sign",
    );
  if (evidence)
    await page.screenshot({ path: evidence + "/wheel-zoom-in.png" });
  const zoomOutPrior = await surface.getAttribute("data-frame");
  const zoomedSpan = frames.at(-1).spanMm;
  await page.mouse.wheel(0, 120);
  await transition.waitFor();
  await ready(zoomOutPrior);
  assert(Math.abs(frames.at(-1).spanMm - zoomedSpan * 1.13) < 1e-6);
  if (native)
    assert(
      (await marker(composite, "red")).pixels < finalZoomMarker.pixels,
      "wheel zoom out shrinks server pixels",
    );
  if (evidence)
    await page.screenshot({ path: evidence + "/wheel-zoom-out.png" });
  console.log("PASS wheel zoom in / pending zoom / zoom out");
  await front();
  await drag("model-pan-right", "right", 62, 12, (_a, b) =>
    assert(b.centerMm[0] < 0),
  );
  await drag("model-pan-left", "right", -62, -12, (a, b) =>
    assert(b.centerMm[0] > a.centerMm[0]),
  );
  await front();
  await drag("model-orbit-right", "left", 55, 0, (_a, b) =>
    assert(b.azimuth < 0),
  );
  await front();
  await drag("model-orbit-left", "left", -55, 0, (_a, b) =>
    assert(b.azimuth > 0),
  );
  await front();
  await drag("model-orbit-down", "left", 0, 40, (_a, b) =>
    assert(b.elevation > 0),
  );
  await go("editor/models/" + urdf.id);
  await front();
  await drag(
    "urdf-orbit-right",
    "left",
    55,
    0,
    (_a, b) => assert(b.azimuth < 0),
    "yellow",
  );
  await go("editor/assemblies/" + assembly.id);
  await front();
  if (native) {
    const outline = surface.locator(
      '[data-frame-layer="current"] canvas[data-frame-bitmap="outline"]',
    );
    await outline.waitFor();
    const b = await assertRaster(outline);
    const edge = await outline.evaluate((canvas) => {
      const source = canvas
        .closest(".studio-frame-visual")
        .querySelector('[data-frame-bitmap="object"]');
      const reference = document.createElement("canvas");
      reference.width = canvas.width;
      reference.height = canvas.height;
      const ctx = reference.getContext("2d");
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(source, 0, 0, reference.width, reference.height);
      const original = ctx.getImageData(
        0,
        0,
        reference.width,
        reference.height,
      ).data;
      const actual = canvas
        .getContext("2d")
        .getImageData(0, 0, canvas.width, canvas.height).data;
      let partial = 0,
        visible = 0,
        interior = 0,
        originalOpaque = 0;
      for (let i = 0; i < actual.length; i += 4) {
        if (original[i + 3] === 255) originalOpaque++;
        if (actual[i + 3] > 0) {
          visible++;
          if (actual[i + 3] < 255) partial++;
          if (original[i + 3] === 255) interior++;
        }
      }
      return { partial, visible, interior, originalOpaque };
    });
    assert(
      edge.visible > 0 &&
        edge.partial > edge.visible * 0.5 &&
        edge.originalOpaque > 0 &&
        edge.interior === 0,
      JSON.stringify(edge),
    );
    console.log(
      "PASS alpha-only soft outline + bounded DPR",
      JSON.stringify({ dpr, b, edge, serverViewport: frames.at(-1).viewport }),
    );
    if (evidence) {
      await surface.screenshot({
        path: evidence + "/selected-soft-outline.png",
      });
      await composite.evaluate((image) => {
        window.__canonicalSource = image.src;
      });
      await outline.evaluate((canvas) => {
        canvas.style.visibility = "hidden";
      });
      await surface.screenshot({
        path: evidence + "/canonical-without-outline.png",
      });
      await outline.evaluate((canvas) => {
        canvas.style.visibility = "";
      });
      assert(
        await composite.evaluate(
          (image) => window.__canonicalSource === image.src,
        ),
      );
    }
  }
  await drag("assembly-rotate-selected-right", "left", 55, 0, (a, b) => {
    assert(b.scene.instances[0].rotationDeg[1] > 0);
    assert.deepEqual(a.scene.instances[1], b.scene.instances[1]);
    assert.equal(b.view, "front");
  });
  await drag("assembly-rotate-selected-left", "left", -55, 0, (a, b) =>
    assert(
      b.scene.instances[0].rotationDeg[1] < a.scene.instances[0].rotationDeg[1],
    ),
  );
  await drag("assembly-move-selected-right", "right", 50, 0, (a, b) => {
    assert(
      b.scene.instances[0].positionMm[0] > a.scene.instances[0].positionMm[0],
    );
    assert.deepEqual(a.scene.instances[1], b.scene.instances[1]);
  });
  await drag(
    "assembly-shift-move-left",
    "left",
    -30,
    0,
    (a, b) => {
      assert(
        b.scene.instances[0].positionMm[0] < a.scene.instances[0].positionMm[0],
      );
      assert.deepEqual(a.scene.instances[1], b.scene.instances[1]);
    },
    "red",
    true,
  );
  await page.locator(".stage-editor-toolbar button").nth(1).click();
  await drag("assembly-toolbar-move-right", "left", 28, 0, (a, b) => {
    assert(
      b.scene.instances[0].positionMm[0] > a.scene.instances[0].positionMm[0],
    );
    assert.deepEqual(
      a.scene.instances[0].rotationDeg,
      b.scene.instances[0].rotationDeg,
    );
  });
  await page.locator(".stage-editor-toolbar button").nth(2).click();
  await drag("assembly-toolbar-rotate-left", "left", -28, 0, (a, b) => {
    assert(
      b.scene.instances[0].rotationDeg[1] < a.scene.instances[0].rotationDeg[1],
    );
    assert.deepEqual(
      a.scene.instances[0].positionMm,
      b.scene.instances[0].positionMm,
    );
  });
  await page.locator(".stage-editor-toolbar button").nth(0).click();
  // Cancel an in-progress drag: no pose mutation, request or raster leak.
  const cancelPrior = await surface.getAttribute("data-frame");
  const cancelCount = frames.length;
  let box = await composite.boundingBox();
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
  await page.mouse.down({ button: "right" });
  await page.mouse.move(
    box.x + box.width * 0.5 + 45,
    box.y + box.height * 0.5 + 8,
  );
  await transition.waitFor();
  await surface.dispatchEvent("pointercancel", {
    pointerId: 1,
    pointerType: "mouse",
  });
  await page.mouse.up({ button: "right" });
  await transition.waitFor({ state: "hidden" });
  await wait(250);
  assert.equal(frames.length, cancelCount);
  assert.equal(await surface.getAttribute("data-frame"), cancelPrior);
  console.log("PASS canceled gesture leaves canonical frame unchanged");

  // Resize during a deliberately held native frame. The older in-flight
  // bitmap must never become authoritative after the geometry of the raster
  // changes. LatestFrameQueue may finish the physical task but fences it.
  await page.evaluate(() => {
    const node = document.querySelector(".stage-assembly-canvas");
    window.__motionFrames = [node.dataset.frame];
    const observer = new MutationObserver(() => {
      if (window.__motionFrames.at(-1) !== node.dataset.frame)
        window.__motionFrames.push(node.dataset.frame);
    });
    observer.observe(node, {
      attributes: true,
      attributeFilter: ["data-frame"],
    });
    window.__stopMotionFrames = () => observer.disconnect();
  });
  const resizePrior = await surface.getAttribute("data-frame"),
    resizeCount = frames.length;
  box = await composite.boundingBox();
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
  await page.mouse.down({ button: "right" });
  await page.mouse.move(box.x + box.width * 0.5 + 28, box.y + box.height * 0.5);
  await transition.waitFor();
  held = true;
  await page.mouse.up({ button: "right" });
  for (
    let attempt = 0;
    attempt < 100 && frames.length === resizeCount;
    attempt++
  )
    await wait(10);
  assert.equal(frames.length, resizeCount + 1);
  const stale = frames.at(-1);
  await page.setViewportSize({ width: 1300, height: 820 });
  await ready(resizePrior);
  held = false;
  const latest = frames.at(-1);
  const shown = await surface.getAttribute("data-frame");
  assert.notDeepEqual(latest.viewport, stale.viewport);
  assert.equal(shown, String(latest.frameSeq));
  assert.notEqual(shown, String(stale.frameSeq));
  assert.deepEqual(latest.scene, stale.scene);
  const seen = await page.evaluate(() => {
    window.__stopMotionFrames();
    return window.__motionFrames;
  });
  assert(
    !seen.includes(String(stale.frameSeq)),
    "superseded response must never be promoted",
  );
  assert.equal(await transition.isVisible(), false);
  console.log(
    "PASS stale resize frame ignored",
    JSON.stringify({ seen, stale: stale.frameSeq, latest: latest.frameSeq }),
  );
  assert.deepEqual(errors, []);
  console.log(
    "PASS all motion gestures",
    native ? "with actual private VTK Render" : "synthetic transport only",
  );
} finally {
  await browser.close();
  await server.close();
}
