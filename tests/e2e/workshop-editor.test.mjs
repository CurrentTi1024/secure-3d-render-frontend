import { framePng } from "./fixtures/render-frame.mjs";
import assert from "node:assert/strict";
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
let refuseExact = true,
  busyExact = true,
  holdMeasurement = false,
  releaseMeasurement,
  failSave = true,
  malformedSave = true;
const calls = [],
  errors = [];
try {
  const page = await browser.newPage();
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(
    () => (window.workshopIdentity = { getToken: () => "editor-fixture" }),
  );
  await page.route("**/api/**", async (route) => {
    const req = route.request(),
      path = new URL(req.url()).pathname,
      body = req.postDataJSON();
    calls.push({ path, body });
    assert.equal(req.method(), "POST");
    assert(path.startsWith("/api/v1/"));
    const ok = (data) =>
      route.fulfill({ json: { code: 0, message: "OK", data } });
    if (path.endsWith("access/context"))
      return ok({
        actorNt: "fixture",
        isAdmin: false,
        workspaces: [
          {
            id: "team-1",
            teamName: "Test",
            role: { canRead: true, canEdit: true, canSubmitRegistration: true },
          },
        ],
        activeWorkspaceId: "team-1",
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
              imageBase64: framePng,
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
  const source = page
    .locator(".stage-source-list button")
    .filter({ hasText: "SINGLE-NativeRig" });
  await source.click();
  await page.locator(".stage-source-preview img").waitFor();
  assert.equal(
    await page.locator(".stage-source-preview-views button").count(),
    6,
  );
  assert(
    await page.locator(".stage-view-column .stage-source-preview").isVisible(),
  );
  await page.locator(".stage-source-preview-views button").nth(1).click();
  await page.locator(".stage-source-preview img").waitFor();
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
  await slider.focus();
  await slider.press("End");
  await page.waitForFunction(() =>
    document
      .querySelector('[aria-label="hinge"]')
      .getAttribute("aria-valuetext")
      .includes("°"),
  );
  await page.locator(".stage-approximate").waitFor();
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
  await page.locator(".stage-assembly-canvas[aria-busy=false]").waitFor();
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
  await page.locator(".stage-view-picker select").selectOption("front");
  releaseMeasurement();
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
  const beforeGallery = calls.length;
  await page.locator(".stage-editor-footer .stage-preview-action").click();
  await page.locator("dialog.asset-six-modal").waitFor();
  const gallery = calls
    .slice(beforeGallery)
    .filter((c) => c.path.endsWith("editor/frame"));
  assert.equal(gallery.length, 7);
  assert.deepEqual(
    gallery.map((c) => c.body.view),
    ["front", "back", "left", "right", "top", "bottom", "orbit"],
  );
  const iso = gallery.at(-1).body;
  assert.equal(iso.azimuth, 45);
  assert(Math.abs(iso.elevation - 35.264389682754654) < 1e-8);
  assert.equal(exact.body.elevation, 30, "editor orbit remains legacy 30°");
  await page.keyboard.press("Escape");
  await page.locator("dialog.asset-six-modal").waitFor({ state: "detached" });
  await page.locator(".stage-editor-footer input").fill("NativeScene");
  const saveButton = page.locator(".stage-editor-footer button").last();
  await saveButton.click();
  await saveButton.waitFor({ state: "visible" });
  await page.getByTestId("save-busy-notice").waitFor();
  assert.equal(
    await page.locator(".stage-editor-footer input").inputValue(),
    "NativeScene",
  );
  assert.match(page.url(), /\/editor\/new/);
  assert.equal(calls.filter((c) => c.path.endsWith("editor/save")).length, 1);
  await page.waitForTimeout(300);
  assert.equal(
    calls.filter((c) => c.path.endsWith("editor/save")).length,
    1,
    "503 must not automatically retry mutation",
  );
  // A subsequent successful non-mutating frame must not hide the save warning.
  await page.locator(".stage-view-picker select").selectOption("back");
  await page.locator(".stage-assembly-canvas[aria-busy=false]").waitFor();
  assert(await page.getByTestId("save-busy-notice").isVisible());

  await page.waitForFunction(
    () =>
      !document.querySelector(".stage-editor-footer button:last-child")
        .disabled,
  );
  await saveButton.click();
  await page.waitForFunction(
    () =>
      !document.querySelector(".stage-editor-footer button:last-child")
        .disabled,
  );
  assert.match(page.url(), /\/editor\/new/);
  await saveButton.click();
  await page.waitForURL(/\/models\/assemblies$/);
  const saves = calls.filter((c) => c.path.endsWith("editor/save"));
  assert.equal(saves.length, 3);
  assert.equal(saves[0].body.requestId, saves[1].body.requestId);
  assert.equal(saves[0].body.requestId, saves[2].body.requestId);
  assert.deepEqual(saves[0].body, saves[1].body);
  assert.deepEqual(saves[0].body, saves[2].body);
  await page
    .locator(".library-result-list li")
    .filter({ hasText: "ASSEMBLY-NativeScene" })
    .getByRole("button", { name: "編輯", exact: true })
    .click();
  await page.waitForURL(/\/editor\/assemblies\//);
  await slider.waitFor();
  assert(Number(await slider.inputValue()) > 1);
  await page.locator(".stage-assembly-canvas[aria-busy=false]").waitFor();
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
  console.log(
    "PASS: mocked canonical catalog paging, non-blocking preview before add, native URDF preset and angle input, revisioned assembly save/reopen; no uncaught browser errors.",
  );
} finally {
  await browser.close();
  await server.close();
}
