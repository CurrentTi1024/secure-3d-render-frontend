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
    if (path.endsWith("editor/frame"))
      return ok(
        body.points.length === 2
          ? { frameSeq: body.frameSeq, distanceMm: 25.5, calibrated: true }
          : {
              frameSeq: body.frameSeq,
              imageBase64: png64,
              approximate: body.scene.instances.some(
                (row) => row.joints?.hinge > 1,
              ),
              spanMm: 500,
              centerMm: [0, 0, 0],
              azimuth: 45,
              elevation: 30,
            },
      );
    if (path.endsWith("editor/save")) {
      assert.equal(body.kind, "assembly");
      assert.equal(body.scene.instances[0].assetRevision, 1);
      assert(body.scene.instances[0].joints.hinge > 1);
      assembly = {
        ...rig,
        id: "saved",
        kind: "assembly",
        source: "assembly",
        name: "ASSEMBLY-NativeScene",
        revision: 1,
      };
      scene = body.scene;
      return ok({ id: "saved", revision: 1 });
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
  assert(
    await page.getByRole("button", { name: "量測", exact: true }).isDisabled(),
  );
  await page.locator(".stage-assembly-editor footer input").fill("NativeScene");
  await page.locator(".stage-assembly-editor footer button").last().click();
  await page.waitForURL(/\/models\/assemblies$/);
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
