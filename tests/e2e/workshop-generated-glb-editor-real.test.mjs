import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const origin = process.env.WORKSHOP_E2E_ORIGIN;
const token = process.env.WORKSHOP_FIXTURE_TOKEN;
const assetId = process.env.WORKSHOP_EDITOR_ASSET_ID;
assert.equal(
  process.env.WORKSHOP_COMPOSE_FIXTURE,
  "1",
  "Disposable fixture required",
);
assert(origin && token && token.length >= 32 && assetId);
const base = new URL(origin);
assert(
  base.protocol === "http:" &&
    /^192\.168\.|^10\.|^172\.(1[6-9]|2\d|3[01])\./u.test(base.hostname),
);
assert.equal(base.pathname, "/");
const timeout = 120_000;
const views = ["front", "back", "left", "right", "top", "bottom", "iso"];
const proof = {
  steps: [],
  errors: [],
  modelLeaks: [],
  calls: 0,
  cutCapabilityCalls: 0,
  renderBusy: [],
};
const requireCut = process.env.WORKSHOP_REQUIRE_SURFACE_CUT === "1";
const out = process.env.WORKSHOP_EDITOR_EVIDENCE;
if (out) mkdirSync(out, { recursive: true });
const report = (step, details = {}) => {
  proof.steps.push({ step, ...details });
  console.log("PASS", step, JSON.stringify(details));
};
const req = async (key, body) => {
  const r = await fetch(new URL("/api/v1/" + key, base), {
    method: "POST",
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeout),
  });
  assert.equal(r.status, 200, key);
  const envelope = await r.json();
  assert.equal(envelope.code, 0, JSON.stringify(envelope).slice(0, 500));
  return envelope.data;
};
const info = await req("access/context", {});
assert.equal(info.isAdmin, false);
assert(info.permissions.canEdit);
if (requireCut)
  assert.equal(
    info.features?.surfaceCut,
    true,
    "Surface edit must be enabled for the capacity regression",
  );
const asset = await req("asset/detail", { assetId, source: "workspace" });
assert.equal(asset.format, "glb");
assert.equal(
  asset.source,
  "ai",
  "This must be API-produced Image2CAD fixture, not an imported GLB",
);
assert.deepEqual([...asset.availableViews].sort(), [...views].sort());

const browser = await chromium.launch({
  ...(process.env.WORKSHOP_CHROMIUM
    ? { executablePath: process.env.WORKSHOP_CHROMIUM }
    : { channel: "chrome" }),
  headless: true,
  args: ["--no-proxy-server"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 980 },
  });
  await page.route("**/api/**", async (route) =>
    route.continue({
      headers: {
        ...(await route.request().allHeaders()),
        authorization: "Bearer " + token,
      },
    }),
  );
  page.on("pageerror", (e) => proof.errors.push(e.message));
  page.on("request", (r) => {
    const u = new URL(r.url());
    if (u.pathname.startsWith("/api/")) {
      proof.calls++;
      if (u.pathname.endsWith("/editor/surface-cut-capability"))
        proof.cutCapabilityCalls++;
      assert.equal(r.method(), "POST");
      assert.equal(u.origin, base.origin);
    }
  });
  page.on("response", (r) => {
    const type = r.headers()["content-type"] ?? "";
    if (r.status() === 503 && /\/editor\//u.test(new URL(r.url()).pathname))
      proof.renderBusy.push(new URL(r.url()).pathname);
    if (/model\/|application\/(octet-stream|zip)/iu.test(type))
      proof.modelLeaks.push(new URL(r.url()).pathname);
  });
  const goto = (url) =>
    page.goto(new URL(url, base).href, { waitUntil: "domcontentloaded" });
  const surface = page.locator(".stage-assembly-canvas");
  const raster = surface.locator('[data-frame-bitmap="composite"]');
  const waitFrame = async (prior) => {
    if (prior !== undefined)
      await page.waitForFunction(
        (p) =>
          document
            .querySelector(".stage-assembly-canvas")
            ?.getAttribute("data-frame") !== p,
        prior,
        { timeout },
      );
    await page
      .locator(
        ".stage-assembly-canvas[aria-busy=false] [data-frame-bitmap=composite]",
      )
      .waitFor({ timeout });
    await raster.evaluate((img) => img.decode());
  };
  const mousePoint = async ([u, v]) =>
    raster.evaluate(
      (img, [u, v]) => {
        const r = img.getBoundingClientRect(),
          ratio = Math.min(
            r.width / img.naturalWidth,
            r.height / img.naturalHeight,
          );
        return {
          x:
            r.left +
            (r.width - img.naturalWidth * ratio) / 2 +
            u * img.naturalWidth * ratio,
          y:
            r.top +
            (r.height - img.naturalHeight * ratio) / 2 +
            v * img.naturalHeight * ratio,
        };
      },
      [u, v],
    );
  const drag = async (button, dx, dy) => {
    const p = await mousePoint([0.5, 0.5]);
    await page.mouse.move(p.x, p.y);
    await page.mouse.down({ button });
    await page.mouse.move(p.x + dx, p.y + dy, { steps: 8 });
    await page.mouse.up({ button });
  };
  const save = async () => {
    const button = page.locator(".stage-editor-footer button").last();
    await page.waitForFunction(
      () =>
        !document.querySelector(".stage-editor-footer button:last-child")
          ?.disabled,
      undefined,
      { timeout },
    );
    const result = page.waitForResponse(
      (r) => r.url().endsWith("/api/v1/editor/save"),
      { timeout },
    );
    await button.click();
    const r = await result;
    const data = await r.json();
    assert.equal(data.code, 0, JSON.stringify(data).slice(0, 500));
    return { payload: r.request().postDataJSON(), receipt: data.data };
  };

  // Open the previously generated model, inspect from a different camera
  // orientation and calibrate. Ensure no pose sneaks into single asset save.
  await goto("/editor/models/" + assetId + "?lang=zh-TW");
  await waitFrame();
  const original = await surface.getAttribute("data-frame");
  const orbitRequest = page.waitForResponse(
    (r) =>
      r.url().endsWith("/api/v1/editor/frame") &&
      r.request().postDataJSON().view === "orbit",
    { timeout },
  );
  await drag("left", 50, 18);
  const orbit = await orbitRequest;
  assert.equal((await orbit.json()).code, 0);
  assert.deepEqual(
    orbit.request().postDataJSON().scene.instances[0].positionMm,
    [0, 0, 0],
  );
  assert.deepEqual(
    orbit.request().postDataJSON().scene.instances[0].rotationDeg,
    [0, 0, 0],
  );
  await waitFrame(original);
  const dim = page.locator(".stage-dimension-panel .axes input").first();
  const beforeResize = await surface.getAttribute("data-frame");
  await dim.fill("145");
  await dim.press("Tab");
  await waitFrame(beforeResize);
  await dim.fill("150");
  await dim.press("Tab");
  await page.waitForFunction(
    () =>
      document
        .querySelector(".stage-assembly-canvas")
        ?.getAttribute("aria-busy") === "false",
    undefined,
    { timeout },
  );
  const single = await save();
  assert.equal(single.payload.kind, "single");
  assert.deepEqual(single.payload.scene.instances[0].positionMm, [0, 0, 0]);
  assert.deepEqual(single.payload.scene.instances[0].rotationDeg, [0, 0, 0]);
  assert.equal(single.payload.scene.instances[0].dimensionsMm[0], 150);
  await page.waitForURL(/\/models(?:\?|$)/u, { timeout });
  const calibrated = await req("asset/detail", {
    assetId,
    source: "workspace",
  });
  assert.equal(calibrated.revision, single.receipt.revision);
  assert(Math.abs(calibrated.dimensionsMm[0] - 150) < 0.001);
  // Protected seven generated previews remain available on the reopened revision.
  for (const view of views) {
    const r = await fetch(new URL("/api/v1/asset/preview", base), {
      method: "POST",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        assetId,
        expectedRevision: calibrated.revision,
        source: "workspace",
        view,
      }),
      signal: AbortSignal.timeout(timeout),
    });
    assert.equal(r.status, 200);
    assert.equal(r.headers.get("content-type"), "image/png");
    assert.equal(
      Buffer.from(await r.arrayBuffer())
        .subarray(0, 8)
        .toString("hex"),
      "89504e470d0a1a0a",
    );
  }
  report(
    "Generated GLB single orbit then dimension 150 mm; save revision + seven PNG",
    { revision: calibrated.revision },
  );

  await goto("/editor/new?lang=zh-TW");
  const item = page
    .locator(".stage-source-list button")
    .filter({ hasText: calibrated.name })
    .first();
  await item.waitFor({ timeout });
  await item.click();
  const card = page.locator(".stage-view-column .stage-source-preview");
  await card.locator("img").waitFor({ timeout });
  const cb = await card.boundingBox(),
    ib = await item.boundingBox();
  assert(
    cb && ib && cb.x >= ib.x + ib.width - 3,
    "Preview must be next to sidebar row",
  );
  const col = await page.locator(".stage-view-column").boundingBox();
  assert(col);
  const anchoredY = Math.max(
    col.y + 8,
    Math.min(ib.y, col.y + col.height - cb.height - 8),
  );
  assert(
    Math.abs(cb.y - anchoredY) < 4,
    "Popover not anchored or edge-clamped: " +
      JSON.stringify({ cb, ib, col, anchoredY }),
  );
  assert.equal(
    await card.locator(".stage-source-preview-views button").count(),
    7,
  );
  const loaded = new Set();
  for (let i = 0; i < 7; i++) {
    const button = card.locator(".stage-source-preview-views button").nth(i);
    if ((await button.getAttribute("aria-pressed")) === "true") {
      loaded.add("iso");
      continue;
    }
    const response = page.waitForResponse(
      (r) => r.url().endsWith("/api/v1/asset/preview"),
      { timeout },
    );
    await button.click();
    const res = await response;
    assert.equal(res.headers()["content-type"], "image/png");
    loaded.add(res.request().postDataJSON().view);
    await card.locator("img").waitFor({ timeout });
  }
  assert.equal(loaded.size, 7);
  if (out)
    await page.screenshot({
      path: path.join(out, "generated-glb-anchored-seven.png"),
    });
  report("Anchored generated GLB preview with all seven protected views");
  await card.locator(".stage-source-add").click();
  await waitFrame();
  // Front view yields an easy deterministic projected silhouette.
  const prior = await surface.getAttribute("data-frame");
  const cameraResponse = page.waitForResponse(
    (r) =>
      r.url().endsWith("/api/v1/editor/frame") &&
      r.request().postDataJSON().view === "front",
    { timeout },
  );
  await page.locator(".stage-view-picker select").selectOption("front");
  const cameraReceipt = (await (await cameraResponse).json()).data;
  await waitFrame(prior);
  const pts = await page.evaluate(async () => {
    const object = document.querySelector('[data-frame-bitmap="object"]');
    if (!object) throw Error("Native selected object layer is missing");
    await object.decode();
    const c = document.createElement("canvas");
    c.width = object.naturalWidth;
    c.height = object.naturalHeight;
    const g = c.getContext("2d", { willReadFrequently: true });
    g.drawImage(object, 0, 0);
    const a = g.getImageData(0, 0, c.width, c.height).data;
    let run = { y: 0, start: 0, end: 0, len: 0 };
    for (let y = 2; y < c.height - 2; y++) {
      let start = -1;
      for (let x = 2; x < c.width - 2; x++) {
        const filled = a[(y * c.width + x) * 4 + 3] > 240;
        if (filled && start === -1) start = x;
        if ((!filled || x === c.width - 3) && start !== -1) {
          const len = x - start;
          if (
            len > run.len ||
            (len === run.len &&
              Math.abs(y - c.height / 2) < Math.abs(run.y - c.height / 2))
          )
            run = { y, start, end: x, len };
          start = -1;
        }
      }
    }
    if (run.len < 16) throw Error("No reliable interior measurement pixels");
    return [
      [(run.start + run.len * 0.3) / c.width, (run.y + 0.5) / c.height],
      [(run.start + run.len * 0.7) / c.width, (run.y + 0.5) / c.height],
    ];
  });
  const originalImage = await raster.getAttribute("src");
  await page.locator(".stage-editor-toolbar button").last().click();
  const a = await mousePoint(pts[0]),
    b = await mousePoint(pts[1]);
  await page.mouse.move(a.x, a.y);
  const overlay = surface.locator(".stage-assembly-hit");
  assert.equal(
    await overlay.evaluate((el) => getComputedStyle(el).backgroundColor),
    "rgba(0, 0, 0, 0)",
  );
  assert.equal(await raster.getAttribute("src"), originalImage);
  assert(await raster.isVisible());
  await page.mouse.click(a.x, a.y);
  const measured = page.waitForResponse(
    (r) =>
      r.url().endsWith("/api/v1/editor/frame") &&
      r.request().postDataJSON().points.length === 2,
    { timeout },
  );
  await page.mouse.click(b.x, b.y);
  const m = await (await measured).json();
  assert.equal(m.code, 0, JSON.stringify(m).slice(0, 400));
  assert(m.data.distanceMm > 0);
  const label = surface.locator("output");
  await label.waitFor({ timeout });
  assert.equal(await label.innerText(), m.data.distanceMm.toFixed(2) + " mm");
  assert.equal(await surface.locator(".stage-assembly-line line").count(), 1);
  if (out)
    await page.screenshot({
      path: path.join(out, "generated-glb-measurement.png"),
    });
  report(
    "Native hover remains transparent; selected GLB visible; two points measured and blue line labelled",
    { distanceMm: m.data.distanceMm },
  );

  await page.locator(".stage-editor-toolbar button").last().click();
  const beforeDrag = await surface.getAttribute("data-frame");
  await page.evaluate(() => {
    window.__rasterSequence = [];
    const node = document.querySelector(".stage-assembly-canvas");
    const read = () => {
      const img = node.querySelector('[data-frame-bitmap="composite"]');
      if (img) {
        const id = img.getAttribute("src");
        if (window.__rasterSequence.at(-1) !== id)
          window.__rasterSequence.push(id);
      }
    };
    read();
    const obs = new MutationObserver(read);
    obs.observe(node, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["src"],
    });
    window.__stopRaster = () => obs.disconnect();
  });
  const translateResponse = page.waitForResponse(
    (r) =>
      r.url().endsWith("/api/v1/editor/frame") &&
      r
        .request()
        .postDataJSON()
        .scene.instances.some((i) =>
          i.positionMm.some((v) => Math.abs(v) > 0.001),
        ),
    { timeout },
  );
  await drag("right", 70, 18);
  const moved = await translateResponse;
  assert.equal((await moved.json()).code, 0);
  await waitFrame(beforeDrag);
  const movedPayload = moved.request().postDataJSON();
  assert.equal(movedPayload.spanMm, cameraReceipt.spanMm);
  assert.deepEqual(movedPayload.centerMm, cameraReceipt.centerMm);
  const pos = movedPayload.scene.instances[0].positionMm;
  assert(pos.some((v) => Math.abs(v) > 0.001));
  const rasterSeq = await page.evaluate(() => {
    window.__stopRaster();
    const seq = window.__rasterSequence;
    return { count: seq.length, repeatedOld: seq.slice(1).includes(seq[0]) };
  });
  assert(
    rasterSeq.count >= 2 && !rasterSeq.repeatedOld,
    "Old frame must not reappear after replacement: " +
      JSON.stringify({ rasterSeq, pos }),
  );
  if (out)
    await page.screenshot({
      path: path.join(out, "generated-glb-assembly-moved.png"),
    });
  await page
    .locator(".stage-editor-footer input")
    .fill("EditorRegression-" + Date.now());
  const scene = await save();
  assert.equal(scene.payload.kind, "assembly");
  assert.deepEqual(scene.payload.scene.instances[0].positionMm, pos);
  await page.waitForURL(/\/models\/assemblies(?:\?|$)/u, { timeout });
  report("Actual assembly translation persisted; no old composite replay", {
    positionMm: pos,
    frames: rasterSeq.count,
    assetId: scene.receipt.id,
  });
  assert.deepEqual(proof.errors, []);
  assert.deepEqual(proof.modelLeaks, []);
  if (requireCut) {
    assert(
      proof.cutCapabilityCalls >= 1,
      "Native capability probe was not exercised",
    );
    assert.deepEqual(
      proof.renderBusy,
      [],
      "No self-induced native capacity 503 in disposable sequential run",
    );
    report(
      "Surface edit enabled; actual native capability and editor requests did not produce self-induced 503",
      { capabilityCalls: proof.cutCapabilityCalls },
    );
  }
  report("All actual network requests canonical POST; no raw model bytes", {
    calls: proof.calls,
  });
} finally {
  if (out)
    writeFileSync(
      path.join(out, "editor-real-proof.json"),
      JSON.stringify(proof, null, 2),
    );
  await browser.close();
}
