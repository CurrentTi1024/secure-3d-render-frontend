import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright-core";
import { createServer } from "vite";
import { framePng, framePngFor } from "./fixtures/render-frame.mjs";
import { fixtureRuntimeLimits } from "./fixtures/media-policy.mjs";
const server = await createServer({ server: { host: "127.0.0.1", port: 0 } });
await server.listen();
const browser = await chromium.launch(
  process.env.WORKSHOP_CHROMIUM
    ? { executablePath: process.env.WORKSHOP_CHROMIUM, headless: true }
    : { channel: "chrome", headless: true },
);
const savedId = "00000000-0000-4000-8000-000000000111";
const packId = "00000000-0000-4000-8000-000000000222";
const tooManyId = "00000000-0000-4000-8000-000000000333";
const date = "2026-12-31T00:00:00Z";
const tile = {
  id: "tile",
  name: "Floor tile",
  kind: "single",
  source: "library",
  assetType: "fab_static",
  instanceResizeAllowed: true,
  format: "glb",
  revision: 1,
  dimensionsMm: [600, 600, 100],
  locked: true,
  editable: false,
  availableViews: ["iso"],
  createdAt: date,
  updatedAt: date,
  updatedBy: "fixture",
  vendorId: "vendor",
  categoryId: "category",
};
const assembly = (id, name) => ({
  id,
  name,
  kind: "assembly",
  source: "assembly",
  format: "glb",
  revision: 1,
  locked: false,
  editable: true,
  createdAt: date,
  updatedAt: date,
  updatedBy: "fixture",
});
function opened(id, count) {
  return {
    asset: assembly(
      id,
      id === savedId
        ? "ASSEMBLY-Historical 24"
        : id === packId
          ? "ASSEMBLY-Pack24"
          : "ASSEMBLY-Pack25",
    ),
    editable: true,
    scene: {
      schemaVersion: 1,
      instances: Array.from({ length: count }, (_, i) => ({
        id: "old-" + i,
        assetId: tile.id,
        assetRevision: 1,
        name: "Floor " + String(i + 1),
        positionMm: [600 * i, 0, 0],
        rotationDeg: [0, 0, 0],
        joints: {},
        pin: { assemblyId: id, instanceId: "old-" + i },
      })),
    },
    sources: Array.from({ length: count }, () => tile),
  };
}
let limit = 48;
const calls = [],
  errors = [];
const evidence = process.env.WORKSHOP_FAB_VISUAL_DIR;
if (evidence) mkdirSync(evidence, { recursive: true });
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 960 },
  });
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/api/**", async (route) => {
    const req = route.request(),
      path = new URL(req.url()).pathname,
      body = req.postDataJSON();
    calls.push({ path, body });
    const ok = (data) =>
      route.fulfill({ json: { code: 0, message: "OK", data } });
    if (path.endsWith("access/context"))
      return ok({
        actorNt: "fixture",
        isAdmin: false,
        libraryAdmin: false,
        activeTeamId: "team",
        runtimeLimits: fixtureRuntimeLimits,
        ...(limit === undefined
          ? {}
          : { editorLimits: { maxSceneInstances: limit } }),
        workspaces: [
          {
            teamId: "team",
            teamName: "Capacity fixture",
            role: { canRead: true, canEdit: true, canSubmitRegistration: true },
          },
        ],
        permissions: {
          canRead: true,
          canEdit: true,
          canSubmitRegistration: true,
        },
      });
    if (path.endsWith("asset/list")) {
      const items =
        body.scope === "assembly"
          ? [
              assembly(packId, "ASSEMBLY-Pack24"),
              assembly(tooManyId, "ASSEMBLY-Pack25"),
            ]
          : body.scope === "library" && body.assetType === "fab_static"
            ? [tile]
            : [];
      return ok({
        items,
        total: items.length,
        vendors: [{ id: "vendor", displayName: "Maker" }],
        categories: [{ id: "category", displayName: "Environment" }],
      });
    }
    if (path.endsWith("editor/open"))
      return ok(opened(body.assetId, body.assetId === tooManyId ? 25 : 24));
    if (path.endsWith("asset/detail"))
      return ok({ ...tile, links: [], controls: [], jointPreset: {} });
    if (path.endsWith("asset/preview"))
      return route.fulfill({
        contentType: "image/png",
        body: Buffer.from(framePng, "base64"),
      });
    if (path.endsWith("editor/frame")) {
      assert(
        body.scene.instances.length <= 48,
        "never submits 49+ to renderer",
      );
      return ok({
        frameSeq: body.frameSeq,
        imageBase64: framePngFor(body.viewport),
        view: body.view,
        originalTriangles: 100,
        renderedTriangles: 100,
        approximate: false,
        spanMm: 20000,
        centerMm: [0, 0, 0],
        selected: body.selected ?? "",
        azimuth: body.azimuth,
        elevation: body.elevation,
        right: [1, 0, 0],
        up: [0, 1, 0],
      });
    }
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
    return route.fulfill({
      json: { code: 404, message: "Unexpected " + path, data: null },
    });
  });
  const origin = server.resolvedUrls.local[0],
    url = origin + "editor/assemblies/" + savedId + "?lang=zh-TW&teamId=team";
  const count = page.locator(".stage-scene-heading > span");
  const waitFrame = () =>
    page
      .locator(
        ".stage-assembly-canvas[aria-busy=false] img[data-frame-bitmap=composite]",
      )
      .waitFor();
  const openSource = async (name) => {
    await page
      .locator(".stage-source-list")
      .getByRole("button", { name, exact: true })
      .click();
    await page.locator(".stage-source-preview").waitFor();
    return page.getByRole("button", { name: "加入到場景", exact: true });
  };
  await page.goto(url);
  await waitFrame();
  assert.equal(await count.innerText(), "24");
  let add = await openSource("ASSEMBLY-Pack25");
  await add.click();
  await page
    .getByText("此模型未能加入，已保留原有場景。", { exact: true })
    .waitFor();
  assert.equal(await count.innerText(), "24");
  add = await openSource("ASSEMBLY-Pack24");
  await add.click();
  await page.waitForFunction(
    () =>
      document.querySelector(".stage-scene-heading > span").textContent ===
      "48",
  );
  await waitFrame();
  assert(
    calls.some(
      (c) =>
        c.path.endsWith("editor/frame") && c.body.scene.instances.length === 48,
    ),
  );
  await page
    .getByText("每個場景最多可加入 48 個物件。請先移除部分物件。", {
      exact: true,
    })
    .waitFor();
  const list = page.locator(".stage-scene-list");
  assert(
    await list.evaluate(
      (el) => el.scrollHeight > el.clientHeight && el.clientHeight <= 301,
    ),
    "large scene has bounded inner scrolling",
  );
  await page.waitForFunction(() => {
    const button = document.querySelector(
      ".stage-editor-footer button:last-child",
    );
    return button && !button.matches(':disabled,[aria-disabled="true"]');
  });
  assert(
    await page.locator(".stage-scene-heading").evaluate((el) => {
      const r = el.getBoundingClientRect();
      return r.top >= 0 && r.bottom <= window.innerHeight;
    }),
    "scene count remains visible after the 48th object",
  );
  assert(
    await page.locator(".stage-library-heading").evaluate((el) => {
      const r = el.getBoundingClientRect();
      return r.top >= 0 && r.bottom <= window.innerHeight;
    }),
    "model library remains visible after the 48th object",
  );
  if (evidence)
    await page.screenshot({ path: evidence + "/07-scene-48-capacity.png" });
  add = await openSource("Floor tile");
  assert(
    (await add.isDisabled()) ||
      (await add.getAttribute("aria-disabled")) === "true",
  );
  assert.equal(await count.innerText(), "48");
  assert(
    !calls.some(
      (c) =>
        c.path.endsWith("editor/frame") && c.body.scene.instances.length === 49,
    ),
  );
  await page.getByRole("button", { name: "關閉預覽" }).click();
  await page.getByRole("button", { name: "從場景移除", exact: true }).click();
  await page.waitForFunction(
    () =>
      document.querySelector(".stage-scene-heading > span").textContent ===
      "47",
  );
  await waitFrame();
  // Current context is authoritative even when it differs from this release's usual value.
  limit = 24;
  await page.goto(url);
  await waitFrame();
  assert.equal(await count.innerText(), "24");
  add = await openSource("Floor tile");
  assert(
    (await add.isDisabled()) ||
      (await add.getAttribute("aria-disabled")) === "true",
  );
  limit = undefined;
  await page.goto(url);
  await waitFrame();
  assert.equal(await count.innerText(), "24");
  await page
    .getByText("目前無法確認場景容量。仍可檢視既有場景，暫時無法新增物件。", {
      exact: true,
    })
    .waitFor();
  add = await openSource("Floor tile");
  assert(
    (await add.isDisabled()) ||
      (await add.getAttribute("aria-disabled")) === "true",
  );
  await page.getByRole("button", { name: "關閉預覽" }).click();
  await page.getByRole("button", { name: "從場景移除", exact: true }).click();
  await page.waitForFunction(
    () =>
      document.querySelector(".stage-scene-heading > span").textContent ===
      "23",
  );
  await waitFrame();
  if (evidence)
    await page.screenshot({
      path: evidence + "/08-missing-capacity-preserved.png",
    });
  assert.deepEqual(errors, []);
  console.log(
    "PASS legacy 24 opens, 24+24=48, 24+25 rejected atomically, no 49 wire, quota 24 honored, missing quota preserves existing scene and removal",
  );
} finally {
  await browser.close();
  await server.close();
}
