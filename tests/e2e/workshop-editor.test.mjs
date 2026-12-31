import {
  fixtureRuntimeLimits,
  fixtureEditorLimits,
} from "./fixtures/media-policy.mjs";
import { inspectImage } from "./fixtures/media-enlarge.mjs";
import { framePngFor } from "./fixtures/render-frame.mjs";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright-core";
import { createServer } from "vite";
const server = await createServer({ server: { host: "127.0.0.1", port: 0 } });
await server.listen();
const browser = await chromium.launch(
  process.env.WORKSHOP_CHROMIUM
    ? { executablePath: process.env.WORKSHOP_CHROMIUM, headless: true }
    : { channel: "chrome", headless: true },
);
const png64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAAAAABX3VL4AAAADElEQVR4nGP4zwAEAAUBAQC7GRCuAAAAAElFTkSuQmCC";
let rig = {
  id: "rig",
  kind: "single",
  source: "upload",
  name: "SINGLE-NativeRig",
  format: "urdf",
  revision: 1,
  dimensionsMm: [200, 100, 100],
  locked: false,
  editable: true,
  calibrated: true,
  controls: [
    { name: "hinge", type: "revolute", lower: -1.57, upper: 1.57, default: 0 },
  ],
  links: ["base", "arm"],
  jointPreset: { hinge: 0.4 },
};
let assembly, scene;
let failDetail = false;
let refuseExact = true,
  busyExact = true,
  holdMeasurement = false,
  releaseMeasurement,
  failSave = true,
  malformedSave = true;
const calls = [],
  errors = [];
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  const evidenceDir = process.env.WORKSHOP_EDITOR_VISUAL_DIR;
  if (evidenceDir) mkdirSync(evidenceDir, { recursive: true });
  async function shot(name) {
    if (evidenceDir)
      await page.screenshot({ path: evidenceDir + "/" + name + ".png" });
  }
  page.on("pageerror", (error) => errors.push(error.message));
  const modelTransfers = [];
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (
      /\.(glb|gltf|urdf|stl|dae|obj|ply)$/i.test(path) ||
      path.endsWith("/asset/download")
    )
      modelTransfers.push(path);
  });
  page.on("response", (response) => {
    const type = (response.headers()["content-type"] ?? "").toLowerCase();
    if (
      response.url().includes("/api/") &&
      /model\/|octet-stream|application\/zip|application\/xml/.test(type)
    )
      modelTransfers.push(type);
  });
  await page.route("**/api/**", async (route) => {
    const req = route.request(),
      path = new URL(req.url()).pathname,
      body = req.postDataJSON();
    calls.push({ path, body });
    assert.equal(req.method(), "POST");
    assert(
      path.startsWith("/api/workbench/v1/") ||
        path.startsWith("/api/image2cad/v1/"),
    );
    const ok = (data) =>
      route.fulfill({ json: { code: 0, message: "OK", data } });
    if (path.endsWith("access/context"))
      return ok({
        runtimeLimits: fixtureRuntimeLimits,
        editorLimits: fixtureEditorLimits,
        actorNt: "fixture",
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
      });
    if (path.endsWith("asset/list"))
      return ok({
        items:
          body.scope === "single"
            ? [rig]
            : body.scope === "assembly" && assembly
              ? [assembly]
              : [],
        total:
          body.scope === "single" || (body.scope === "assembly" && assembly)
            ? 1
            : 0,
      });
    if (path.endsWith("asset/detail")) return ok(rig);
    if (path.endsWith("asset/preview"))
      return route.fulfill({
        contentType: "image/png",
        body: Buffer.from(png64, "base64"),
      });
    if (path.endsWith("editor/frame")) {
      if (body.detailPreview && failDetail) {
        failDetail = false;
        return route.fulfill({
          json: { code: 422, message: "Detail unavailable", data: null },
        });
      }
      if (body.exactDisplay && refuseExact) {
        refuseExact = false;
        return route.fulfill({
          json: { code: 422, message: "Exact capacity exceeded", data: null },
        });
      }
      if (body.exactDisplay && busyExact) {
        busyExact = false;
        return route.fulfill({
          status: 503,
          headers: { "Retry-After": "0" },
          json: { code: 503, message: "Busy", data: null },
        });
      }
      if (body.points.length === 2 && holdMeasurement) {
        holdMeasurement = false;
        await new Promise((resolve) => {
          releaseMeasurement = resolve;
        });
      }
      return ok(
        body.points.length === 2
          ? { frameSeq: body.frameSeq, distanceMm: 25.5, calibrated: true }
          : {
              frameSeq: body.frameSeq,
              imageBase64: framePngFor(body.viewport),
              view: body.view,
              originalTriangles: body.scene.instances.some(
                (row) => row.joints?.hinge > 1,
              )
                ? 1200000
                : 100000,
              renderedTriangles: body.scene.instances.some(
                (row) => row.joints?.hinge > 1,
              )
                ? body.exactDisplay
                  ? 1200000
                  : 900000
                : 100000,
              approximate:
                !body.exactDisplay &&
                body.scene.instances.some((row) => row.joints?.hinge > 1),
              spanMm: 500,
              centerMm: [10, 20, 30],
              selected: body.selected ?? "",
              azimuth: 45,
              elevation: body.elevation,
            },
      );
    }
    if (path.endsWith("editor/save")) {
      if (body.name === "Existing")
        return route.fulfill({
          json: {
            code: 409,
            message: "This model name is already in use in the workspace.",
            data: null,
          },
        });
      if (failSave) {
        failSave = false;
        return route.fulfill({
          status: 503,
          json: { code: 503, message: "Busy", data: null },
        });
      }
      if (malformedSave) {
        malformedSave = false;
        return ok({ id: "not-a-uuid", revision: 9 });
      }
      assert.equal(body.kind, "assembly");
      assert.equal(body.scene.instances[0].assetRevision, 1);
      assert(body.scene.instances[0].joints.hinge > 1);
      assembly = {
        ...rig,
        id: "00000000-0000-4000-8000-000000000099",
        kind: "assembly",
        source: "assembly",
        name: "ASSEMBLY-NativeScene",
        revision: 0,
      };
      scene = body.scene;
      return ok({ id: "00000000-0000-4000-8000-000000000099", revision: 0 });
    }
    if (path.endsWith("editor/open"))
      return ok({ asset: assembly, scene, sources: [rig], editable: true });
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
    return route.fulfill({ status: 404, body: "Unexpected endpoint: " + path });
  });
  const origin = server.resolvedUrls.local[0];
  await page.goto(origin + "editor/new");
  await page.locator(".stage-editor-empty").waitFor();
  await shot("01-empty");
  const source = page
    .locator(".stage-source-list button")
    .filter({ hasText: "SINGLE-NativeRig" });
  await source.click();
  await page.locator(".stage-source-preview img").waitFor();
  await inspectImage(
    page,
    page.locator(".stage-source-preview-art .media-enlarge-trigger"),
  );
  await shot("02-source-preview");
  const popup = page.locator(".stage-source-preview"),
    popupBounds = await popup.boundingBox();
  const previewArt = await popup
    .locator(".stage-source-preview-art")
    .boundingBox();
  assert(popupBounds.height < 420, "Anchored preview must be compact");
  assert(
    previewArt.width < popupBounds.width,
    "Preview image must stay within card",
  );
  assert(
    (
      await popup
        .locator(".stage-source-preview-views button")
        .evaluateAll((es) => es.map((e) => e.getBoundingClientRect().height))
    ).every((h) => h >= 28 && h <= 44),
    "View buttons must remain compact",
  );
  await popup.locator(".stage-source-preview-views button").first().hover();
  assert.notEqual(
    await popup
      .locator(".stage-source-preview-views button")
      .first()
      .evaluate((el) => getComputedStyle(el).color),
    "rgb(255, 255, 255)",
    "View hover text remains readable on light fill",
  );
  assert.equal(
    await page.locator(".stage-source-preview-views button").count(),
    6,
  );
  assert(
    await page.locator(".stage-view-column .stage-source-preview").isVisible(),
  );
  await page.locator(".stage-source-preview-views button").nth(1).click();
  await page.locator(".stage-source-preview img").waitFor();
  await shot("02-source-preview");
  assert.equal(
    await page
      .locator(".stage-assembly-canvas img[data-frame-bitmap=composite]")
      .count(),
    0,
  );
  assert.equal(await page.getByRole("button", { name: /載入更多/ }).count(), 0);
  await page.getByRole("button", { name: "加入到場景", exact: true }).click();
  const slider = page.getByRole("slider", { name: "hinge" });
  await slider.waitFor();
  assert.equal(Number(await slider.inputValue()), 0.4);
  await page
    .locator(".stage-assembly-canvas img[data-frame-bitmap=composite]")
    .waitFor();
  await shot("03-selected-model");
  const initialViewPicker = page.getByTestId("view-picker-toggle");
  assert.equal(await initialViewPicker.getAttribute("aria-expanded"), "false");
  assert.match(await initialViewPicker.innerText(), /ISO/);
  await shot("03a-view-picker-collapsed");
  const dimensionHeading = await page
    .locator(".stage-dimension-panel .axis-heading")
    .evaluate((el) => {
      const title = el.querySelector("h4").getBoundingClientRect();
      const unit = el.querySelector("select").getBoundingClientRect();
      return {
        centerDelta: Math.abs(
          title.top + title.height / 2 - unit.top - unit.height / 2,
        ),
        gap: unit.left - title.right,
      };
    });
  assert(
    dimensionHeading.centerDelta <= 1 && dimensionHeading.gap >= 8,
    "dimension unit selector and title share one aligned row",
  );
  await initialViewPicker.click();
  assert.equal(
    await page
      .locator(".stage-view-options [data-view]")
      .first()
      .getAttribute("data-view"),
    "iso",
  );
  assert.equal(
    await page
      .locator(".stage-view-options [data-view=iso]")
      .getAttribute("aria-pressed"),
    "true",
  );
  await shot("03b-view-picker-expanded-iso");
  await initialViewPicker.click();
  assert(
    (
      await page
        .locator(".stage-axis-fieldset label input[type=number]")
        .evaluateAll((es) =>
          es.map((e) => ({
            border: getComputedStyle(e).borderWidth,
            margin: getComputedStyle(e).margin,
          })),
        )
    ).every((x) => x.border === "0px" && x.margin === "0px"),
    "Axis inputs use one border, no nested margins: " +
      JSON.stringify(
        await page
          .locator(".stage-axis-fieldset label input[type=number]")
          .evaluateAll((es) =>
            es.map((e) => ({
              border: getComputedStyle(e).borderWidth,
              margin: getComputedStyle(e).margin,
            })),
          ),
      ),
  );
  await slider.focus();
  await slider.press("End");
  await page.waitForFunction(() =>
    document
      .querySelector('[aria-label="hinge"]')
      .getAttribute("aria-valuetext")
      .includes("°"),
  );
  await page.locator(".stage-approximate").waitFor();
  const approximate = await page.locator(".stage-approximate").boundingBox(),
    viewPicker = await page.locator(".stage-view-picker").boundingBox();
  assert(
    approximate.y + approximate.height < viewPicker.y,
    "Approximate rendering note may not overlap view picker",
  );
  // The compact icon rail must use the same unsaved-draft route blocker.
  let prompted = false;
  page.once("dialog", async (dialog) => {
    prompted = true;
    await dialog.dismiss();
  });
  await page.locator(".stage-editor-rail-links button").first().click();
  await page.waitForFunction(() => location.pathname.endsWith("/editor/new"));
  assert(prompted, "dirty editor rail navigation must prompt");

  const ruler = page.locator(".stage-editor-toolbar button").last();
  assert.equal(await ruler.isDisabled(), false);
  await ruler.click();
  await page.waitForFunction(
    () =>
      document
        .querySelector(".stage-editor-toolbar button:last-child")
        ?.getAttribute("aria-pressed") === "true",
  );
  await page.locator(".stage-assembly-canvas[aria-busy=false]").waitFor();
  await ruler.hover();
  await page.waitForFunction(() => {
    const button = document.querySelector(
      ".stage-editor-toolbar button:last-child",
    );
    return button && getComputedStyle(button).color === "rgb(255, 255, 255)";
  });
  const toolColors = await ruler.evaluate((el) => ({
    color: getComputedStyle(el).color,
    background: getComputedStyle(el).backgroundColor,
  }));
  assert.equal(toolColors.color, "rgb(255, 255, 255)");
  const lum = (rgb) =>
    rgb
      .match(/\d+/g)
      .slice(0, 3)
      .map(Number)
      .map((v) => v / 255)
      .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
      .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
  assert(
    (lum(toolColors.color) + 0.05) / (lum(toolColors.background) + 0.05) >= 4.5,
    "Active tool retains readable hover contrast even during transition",
  );
  assert.equal(
    await page.locator(".stage-approximate").count(),
    1,
    "failed exact keeps approximate raster",
  );
  assert(
    await page.locator(".stage-scene-instance button").first().isEnabled(),
    "list selection remains available",
  );
  await page.locator(".stage-assembly-hit").hover();
  assert.equal(
    await page
      .locator(".stage-assembly-hit")
      .evaluate((el) => getComputedStyle(el).backgroundColor),
    "rgba(0, 0, 0, 0)",
  );
  const bitmapBefore = await page
    .locator('[data-frame-bitmap="composite"]')
    .boundingBox();
  await page.mouse.click(
    bitmapBefore.x + bitmapBefore.width * 0.5,
    bitmapBefore.y + bitmapBefore.height * 0.5,
  );
  await page.locator(".stage-assembly-canvas[aria-busy=false]").waitFor();
  assert.equal(
    calls.filter((c) => c.path.endsWith("editor/frame") && c.body.exactDisplay)
      .length,
    3,
    "one explicit capacity attempt and one busy retry only",
  );
  assert(
    !calls.some(
      (c) => c.path.endsWith("editor/frame") && c.body.points.length > 0,
    ),
    "proxy pixel never replayed",
  );
  const exact = calls.find(
    (c) => c.path.endsWith("editor/frame") && c.body.exactDisplay,
  );
  assert(exact, "precision mode requested explicit exact display");
  assert.equal(exact.body.spanMm, 500);
  assert.deepEqual(exact.body.centerMm, [10, 20, 30]);
  assert.equal(exact.body.view, "orbit");
  const bitmap = page.locator('[data-frame-bitmap="composite"]');
  const rect = await bitmap.boundingBox();
  await page.mouse.click(rect.x + rect.width * 0.3, rect.y + rect.height * 0.4);
  await page.mouse.click(rect.x + rect.width * 0.7, rect.y + rect.height * 0.6);
  await page.locator(".stage-assembly-canvas output").waitFor();
  assert.equal(
    await page.locator(".stage-assembly-canvas output").innerText(),
    "25.50 mm",
  );
  const measurement = calls.find(
    (c) => c.path.endsWith("editor/frame") && c.body.points.length === 2,
  );
  assert(measurement);
  assert.equal(measurement.body.spanMm, 500);
  assert.deepEqual(measurement.body.centerMm, [10, 20, 30]);
  assert.equal(measurement.body.view, "orbit");
  assert.equal(measurement.body.exactDisplay, undefined);
  assert.equal(await page.locator(".stage-assembly-line line").count(), 1);
  await shot("04-measurement");
  await page.mouse.click(rect.x + rect.width * 0.3, rect.y + rect.height * 0.4);
  holdMeasurement = true;
  await page.mouse.click(rect.x + rect.width * 0.7, rect.y + rect.height * 0.6);
  await page.waitForFunction(
    () =>
      document
        .querySelector(".stage-assembly-canvas")
        .getAttribute("aria-busy") === "true",
  );
  while (!releaseMeasurement)
    await new Promise((resolve) => setTimeout(resolve, 10));
  const viewToggle = page.getByTestId("view-picker-toggle");
  assert.equal(await viewToggle.getAttribute("aria-expanded"), "false");
  assert.match(await viewToggle.innerText(), /ISO/);
  assert.equal(await page.locator(".stage-view-options").count(), 0);
  const triggerBox = await viewToggle.boundingBox();
  assert(
    Math.abs(triggerBox.width - triggerBox.height) <= 1,
    "Compact round trigger",
  );
  await shot("04b-view-picker-collapsed");
  await viewToggle.click();
  const views = page.locator(".stage-view-options [data-view]");
  assert.deepEqual(
    await views.evaluateAll((elements) =>
      elements.map((el) => el.getAttribute("data-view")),
    ),
    ["iso", "front", "back", "left", "right", "top", "bottom"],
  );
  assert.equal(await views.first().getAttribute("aria-pressed"), "true");
  await shot("04c-view-picker-iso-first");
  await page.locator(".stage-view-options [data-view=front]").click();
  assert.equal(
    await page.getByTestId("view-picker-toggle").getAttribute("aria-expanded"),
    "true",
  );
  releaseMeasurement();
  await page.locator(".stage-assembly-canvas[aria-busy=false]").waitFor();
  const priorToast = page.locator(".workshop-api-toast button");
  if (await priorToast.isVisible()) await priorToast.click();
  const menuRect = await page.locator(".stage-view-options").boundingBox();
  const noteRect = await page.locator(".stage-approximate").boundingBox();
  assert(
    menuRect.x + menuRect.width <= noteRect.x ||
      noteRect.x + noteRect.width <= menuRect.x,
    "Open view menu must not cover the simplified-model status",
  );
  await shot("04a-persistent-view-picker");
  await page.locator(".stage-view-options [data-view=left]").click();
  await page.locator(".stage-assembly-canvas[aria-busy=false]").waitFor();
  const canvasRect = await page.locator(".stage-assembly-canvas").boundingBox();
  await page.mouse.click(
    canvasRect.x + canvasRect.width * 0.68,
    canvasRect.y + canvasRect.height * 0.45,
  );
  assert.equal(
    await page.getByTestId("view-picker-toggle").getAttribute("aria-expanded"),
    "true",
  );
  await page.locator(".stage-view-options [data-view=front]").click();
  await page.getByTestId("view-picker-toggle").click();
  assert.equal(
    await page.getByTestId("view-picker-toggle").getAttribute("aria-expanded"),
    "false",
  );
  await page.locator(".stage-assembly-canvas[aria-busy=false]").waitFor();
  assert.equal(
    await page.locator(".stage-assembly-canvas output").count(),
    0,
    "late measurement cannot reappear on changed camera",
  );
  await ruler.click();
  await page.locator(".stage-view-cube .cube-top").click();
  await page.locator(".stage-assembly-canvas[aria-busy=false]").waitFor();
  assert.equal(
    calls.filter((c) => c.path.endsWith("editor/frame")).at(-1).body.view,
    "top",
  );
  // The real browser viewport controls the native raster contract; resizing
  // must produce a new frame, not stretch the previous 1000×700 bitmap.
  const canvasElement = page.locator(".stage-assembly-canvas");
  async function verifyRaster() {
    await page.waitForFunction(() => {
      const canvas = document.querySelector(".stage-assembly-canvas");
      const image = canvas?.querySelector(
        '[data-frame-layer="current"] [data-frame-bitmap="composite"]',
      );
      if (!canvas || !image || canvas.getAttribute("aria-busy") !== "false")
        return false;
      return (
        Math.abs(
          image.naturalWidth / image.naturalHeight -
            canvas.clientWidth / canvas.clientHeight,
        ) < 0.01
      );
    });
    const dims = await canvasElement.evaluate((el) => ({
      viewport: [el.clientWidth, el.clientHeight],
      raster: [
        ...el.querySelectorAll(
          '[data-frame-layer="current"] [data-frame-bitmap="composite"]',
        ),
      ].map((img) => [img.naturalWidth, img.naturalHeight])[0],
      seq: Number(el.dataset.frame),
    }));
    const request = calls.find(
      (c) =>
        c.path.endsWith("editor/frame") &&
        c.body.frameSeq === dims.seq &&
        c.body.points.length === 0,
    );
    assert.deepEqual(request.body.viewport, dims.raster);
    assert(dims.raster[0] * dims.raster[1] <= 700000);
    return dims;
  }
  const desktop = await verifyRaster();
  await page.setViewportSize({ width: 390, height: 844 });
  const portrait = await verifyRaster();
  assert.notEqual(portrait.seq, desktop.seq);
  assert.notDeepEqual(portrait.raster, desktop.raster);
  await shot("04-mobile-resized");
  await page.setViewportSize({ width: 1440, height: 900 });
  await verifyRaster();
  const beforeGallery = calls.length;
  await page.locator(".stage-editor-footer .stage-preview-action").click();
  await page.locator("dialog.asset-six-modal").waitFor();
  await shot("05-seven-view");
  const modal = page.locator("dialog.asset-six-modal");
  const galleryBox = await modal.boundingBox();
  assert(
    Math.abs(galleryBox.width - 1440 * 0.8) < 2,
    "Desktop preview occupies 80% width",
  );
  assert.equal(
    await modal.evaluate((el) => getComputedStyle(el).borderWidth),
    "0px",
  );
  assert.equal(
    await modal.evaluate((el) => getComputedStyle(el).borderRadius),
    "18px",
  );
  const gallery = calls
    .slice(beforeGallery)
    .filter(
      (c) =>
        c.path.endsWith("editor/frame") &&
        c.body.viewport?.[0] === 1000 &&
        c.body.viewport?.[1] === 700,
    );
  assert.equal(gallery.length, 7);
  assert.deepEqual(
    gallery.map((c) => c.body.view),
    ["orbit", "front", "back", "left", "right", "top", "bottom"],
  );
  const iso = gallery[0].body;
  assert.equal(iso.azimuth, 45);
  assert(Math.abs(iso.elevation - 35.264389682754654) < 1e-8);
  assert.equal(exact.body.elevation, 30, "editor orbit remains legacy 30°");
  const details = () =>
    calls.filter(
      (c) => c.path.endsWith("editor/frame") && c.body.detailPreview === true,
    );
  const detailBefore = details().length;
  await modal.locator(".six-gallery-view").first().click();
  await modal.getByTestId("gallery-enlarge").click();
  const full = page.getByTestId("gallery-fullscreen");
  await full.waitFor();
  await page.waitForFunction(
    () =>
      document.querySelector("[data-testid=gallery-fullscreen] img")
        ?.naturalWidth === 1600,
  );
  assert.equal(details().length, detailBefore + 1);
  assert.deepEqual(details().at(-1).body.viewport, [1600, 1120]);
  assert.equal(details().at(-1).body.selected, undefined);
  assert.deepEqual(details().at(-1).body.points, []);
  await page.keyboard.press("Escape");
  await full.waitFor({ state: "detached" });
  await modal.getByTestId("gallery-enlarge").click();
  await full.waitFor();
  await page.waitForFunction(
    () =>
      document.querySelector("[data-testid=gallery-fullscreen] img")
        ?.naturalWidth === 1600,
  );
  assert.equal(
    details().length,
    detailBefore + 1,
    "reopening uses the same detail image",
  );
  await page.keyboard.press("Escape");
  await full.waitFor({ state: "detached" });
  failDetail = true;
  await modal.locator(".six-gallery-view").nth(1).click();
  await modal.getByTestId("gallery-enlarge").click();
  await full.waitFor();
  await full.getByRole("status").waitFor();
  await page.waitForFunction(() => {
    const dialog = document.querySelector("[data-testid=gallery-fullscreen]");
    return (
      dialog?.querySelector("img")?.naturalWidth === 1000 &&
      dialog
        ?.querySelector("[role=status]")
        ?.textContent?.includes("無法產生預覽")
    );
  });
  assert.equal(
    details().length,
    detailBefore + 2,
    "failed detail is not automatically resubmitted",
  );
  await page.keyboard.press("Escape");
  await full.waitFor({ state: "detached" });
  await page.keyboard.press("Escape");
  await page.locator("dialog.asset-six-modal").waitFor({ state: "detached" });
  const nameField = page.locator(".stage-editor-footer input");
  const saveButton = page.locator(".stage-editor-footer button").last();
  await nameField.fill("");
  await page
    .locator(".stage-editor-footer button:not([disabled])")
    .last()
    .waitFor({ state: "visible", timeout: 15000 });
  await saveButton.click({ trial: true, timeout: 15000 });
  assert.equal(await saveButton.isEnabled(), true);
  await saveButton.click();
  await page.locator("#stage-editor-name-issue").waitFor();
  assert.equal(
    await page.locator("#stage-editor-name-issue").innerText(),
    "請填寫組裝名稱。",
  );
  assert.equal(await nameField.getAttribute("aria-invalid"), "true");
  assert.equal(
    await nameField.evaluate((el) => el === document.activeElement),
    true,
  );
  assert.equal(calls.filter((c) => c.path.endsWith("editor/save")).length, 0);
  await page.locator(".stage-assembly-canvas[aria-busy=false]").waitFor();
  await shot("06a-required-name");
  await nameField.fill("Existing");
  await saveButton.click();
  await page
    .locator("#stage-editor-name-issue")
    .filter({ hasText: "此名稱已存在，請輸入其他名稱。" })
    .waitFor();
  await page.waitForFunction(() =>
    document.activeElement?.matches(".stage-editor-footer input"),
  );
  assert.equal(await nameField.getAttribute("aria-invalid"), "true");
  assert.equal(await page.locator(".workshop-api-toast").count(), 0);
  await shot("06b-duplicate-name");
  await nameField.fill("NativeScene");
  assert.equal(await page.locator("#stage-editor-name-issue").count(), 0);
  await saveButton.click();
  await saveButton.waitFor({ state: "visible" });
  await page.getByTestId("save-busy-notice").waitFor();
  await shot("06-save-warning");
  assert.equal(
    await page.locator(".stage-editor-footer input").inputValue(),
    "NativeScene",
  );
  assert.match(page.url(), /\/editor\/new/);
  assert.equal(calls.filter((c) => c.path.endsWith("editor/save")).length, 2);
  await page.waitForTimeout(300);
  assert.equal(
    calls.filter((c) => c.path.endsWith("editor/save")).length,
    2,
    "503 must not automatically retry mutation",
  );
  // A subsequent successful non-mutating frame must not hide the save warning.
  await page.getByTestId("view-picker-toggle").click();
  await page.locator(".stage-view-options [data-view=back]").click();
  await page.getByTestId("view-picker-toggle").click();
  await page.locator(".stage-assembly-canvas[aria-busy=false]").waitFor();
  assert(await page.getByTestId("save-busy-notice").isVisible());

  await page.waitForFunction(
    () =>
      document
        .querySelector(".stage-editor-footer button:last-child")
        ?.matches(':not(:disabled, [aria-disabled="true"])') === true,
  );
  await saveButton.click();
  await page.waitForFunction(
    () =>
      document
        .querySelector(".stage-editor-footer button:last-child")
        ?.matches(':not(:disabled, [aria-disabled="true"])') === true,
  );
  assert.match(page.url(), /\/editor\/new/);
  await saveButton.click();
  await page.waitForURL(/\/models\/assemblies$/);
  const saves = calls.filter((c) => c.path.endsWith("editor/save"));
  assert.equal(saves.length, 4);
  assert.notEqual(saves[0].body.requestId, saves[1].body.requestId);
  assert.equal(saves[1].body.requestId, saves[2].body.requestId);
  assert.equal(saves[1].body.requestId, saves[3].body.requestId);
  assert.deepEqual(saves[1].body, saves[2].body);
  assert.deepEqual(saves[1].body, saves[3].body);
  await page
    .locator(".library-result-list li")
    .filter({ hasText: "ASSEMBLY-NativeScene" })
    .getByRole("button", { name: "編輯", exact: true })
    .click();
  await page.waitForURL(/\/editor\/assemblies\//);
  await slider.waitFor();
  assert(Number(await slider.inputValue()) > 1);
  await page.locator(".stage-assembly-canvas[aria-busy=false]").waitFor();
  const toolbar = page.locator(".stage-editor-toolbar");
  for (const label of ["移動", "旋轉", "選擇 / 環視"]) {
    const control = toolbar.getByRole("button", { name: label, exact: true });
    await control.click();
    await control.waitFor();
    assert.equal(await control.getAttribute("aria-pressed"), "true");
    await shot("07a-tool-" + label.replaceAll("/", "-"));
  }
  const zoom = page.locator(".stage-zoom");
  async function zoomFrame(label, predicate) {
    const request = page.waitForResponse(
      (r) =>
        r.url().endsWith("editor/frame") &&
        predicate(r.request().postDataJSON()),
    );
    await zoom.getByRole("button", { name: label, exact: true }).click();
    assert((await request).ok());
    await page.locator(".stage-assembly-canvas[aria-busy=false]").waitFor();
  }
  await zoomFrame("縮小", (body) => body.spanMm > 500);
  await shot("07b-zoom-out");
  await zoomFrame("放大", (body) => body.spanMm < 500);
  await zoomFrame(
    "還原 100%",
    (body) => body.spanMm === undefined || body.spanMm === 500,
  );
  for (const side of ["left", "right"]) {
    const fold = page.locator(".stage-fold-" + side);
    const before = await fold.getAttribute("aria-label");
    await fold.click();
    assert.notEqual(await fold.getAttribute("aria-label"), before);
    await shot("07c-fold-" + side);
    await fold.click();
    assert.equal(await fold.getAttribute("aria-label"), before);
  }
  const fullscreen = page.locator(".stage-fullscreen");
  if (await fullscreen.isEnabled()) {
    await fullscreen.click();
    await page.waitForFunction(() => !!document.fullscreenElement);
    await shot("07d-fullscreen");
    await fullscreen.click();
    await page.waitForFunction(() => !document.fullscreenElement);
  }
  await page.locator(".stage-view-cube .cube-top").click();
  await page.locator(".stage-assembly-canvas[aria-busy=false]").waitFor();
  assert.equal(
    await page
      .locator(".stage-view-cube .cube-top")
      .getAttribute("aria-pressed"),
    "true",
  );
  await page.getByRole("button", { name: "從場景移除", exact: true }).click();
  await page
    .locator(".stage-assembly-canvas img[data-frame-bitmap=composite]")
    .waitFor({ state: "detached" });
  assert.equal(await page.locator(".stage-scene-instance").count(), 0);
  assert.equal(errors.length, 0);
  assert(
    calls.some(
      (c) => c.path.endsWith("asset/preview") && c.body.expectedRevision === 1,
    ),
  );
  await page.setViewportSize({ width: 1280, height: 980 });
  await page.goto(origin + "editor/new?lang=ar-SA");
  await page.locator(".stage-assembly-editor").waitFor();
  await page.waitForFunction(
    () =>
      document.documentElement.dir === "rtl" ||
      document.querySelector(".workshop-editor")?.closest("[dir=rtl]"),
  );
  const rtlBounds = await page.locator(".stage-view-column").evaluate((e) => {
    const r = e.getBoundingClientRect(),
      t = e.querySelector(".stage-editor-toolbar").getBoundingClientRect();
    return {
      left: r.left,
      right: r.right,
      toolbarLeft: t.left,
      toolbarRight: t.right,
      scroll: e.scrollWidth - e.clientWidth,
      innerWidth,
    };
  });
  assert(
    rtlBounds.left >= -1 &&
      rtlBounds.right <= rtlBounds.innerWidth + 1 &&
      rtlBounds.scroll <= 3 &&
      rtlBounds.toolbarLeft >= rtlBounds.left &&
      rtlBounds.toolbarRight <= rtlBounds.right,
    "RTL editor toolbar stays centered without clipping: " +
      JSON.stringify(rtlBounds),
  );
  const rtlZoom = await page.locator(".stage-zoom").boundingBox(),
    rtlPicker = await page.locator(".stage-view-picker").boundingBox(),
    rtlFolds = await page
      .locator(".stage-fold")
      .evaluateAll((es) => es.map((e) => e.getBoundingClientRect().left));
  assert(
    rtlZoom.width < 200 && rtlZoom.x + rtlZoom.width < rtlPicker.x,
    "RTL zoom is compact and separated from view picker: " +
      JSON.stringify({ rtlZoom, rtlPicker }),
  );
  assert(
    rtlFolds.length === 2 && Math.abs(rtlFolds[0] - rtlFolds[1]) > 100,
    "RTL drawer fold controls sit at opposite edges",
  );
  await shot("07-editor-ar-SA");
  assert.deepEqual(
    modelTransfers,
    [],
    "Ordinary editor + previews must never fetch model/mesh/archive bytes",
  );
  assert.equal(
    calls.some((call) => call.path.endsWith("/asset/download")),
    false,
  );
  console.log(
    "PASS: mocked canonical catalog paging, non-blocking preview before add, native URDF preset and angle input, revisioned assembly save/reopen; no uncaught browser errors.",
  );
} finally {
  await browser.close();
  await server.close();
}
