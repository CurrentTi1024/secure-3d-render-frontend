import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright-core";
import { createServer } from "vite";
import { framePng, framePngFor } from "./fixtures/render-frame.mjs";
import {
  fixtureRuntimeLimits,
  fixtureEditorLimits,
} from "./fixtures/media-policy.mjs";
const server = await createServer({ server: { host: "127.0.0.1", port: 0 } });
await server.listen();
const browser = await chromium.launch(
  process.env.WORKSHOP_CHROMIUM
    ? { executablePath: process.env.WORKSHOP_CHROMIUM, headless: true }
    : { channel: "chrome", headless: true },
);
const date = "2026-12-31T00:00:00Z";
const vendor = { id: "vendor-1", slug: "vendor", displayName: "Dynamic Fab" };
const category = {
  id: "category-1",
  slug: "new-type",
  displayName: "New custom category",
};
const summary = (id, name, assetType, instanceResizeAllowed) => ({
  id,
  name,
  assetType,
  instanceResizeAllowed,
  revision: 1,
  kind: "single",
  format: "glb",
  source: "library",
  locked: true,
  editable: false,
  dimensionsMm: [600, 500, 100],
  vendorId: vendor.id,
  categoryId: category.id,
  calibrated: true,
  createdAt: date,
  updatedAt: date,
  updatedBy: "fixture",
  visible: true,
  status: "published",
  availableViews: ["iso", "front", "back", "left", "right", "top", "bottom"],
});
const arm = summary("arm", "Standard arm", "robot", false);
const tile = summary("tile", "Dynamic floor tile", "fab_static", true);
const locked = summary("locked", "Legacy static lock", "fab_static", undefined);
const models = [arm, tile, locked];
const calls = [],
  errors = [];
let rejectAdd = false,
  uploaded;
let admin = true;
let savedScene;
const evidence = process.env.WORKSHOP_FAB_VISUAL_DIR;
if (evidence) mkdirSync(evidence, { recursive: true });
try {
  const p = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  p.on("pageerror", (e) => errors.push(e.message));
  const shot = async (name) => {
    if (evidence) await p.screenshot({ path: evidence + "/" + name + ".png" });
  };
  await p.route("**/api/**", async (route) => {
    const req = route.request(),
      path = new URL(req.url()).pathname;
    const body = path.endsWith("library/upload")
      ? req.postDataBuffer().toString("latin1")
      : req.postDataJSON();
    calls.push({ path, body });
    const ok = (data) =>
      route.fulfill({ json: { code: 0, message: "OK", data } });
    const err = (code, message) =>
      route.fulfill({ json: { code, message, data: null } });
    if (path.endsWith("access/context"))
      return ok({
        actorNt: "fixture",
        isAdmin: admin,
        libraryAdmin: admin,
        activeTeamId: "team",
        runtimeLimits: fixtureRuntimeLimits,
        editorLimits: fixtureEditorLimits,
        workspaces: [
          {
            teamId: "team",
            teamName: "Test team",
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
        body.scope === "library"
          ? models.filter(
              (x) =>
                x.assetType === (body.assetType ?? "robot") &&
                (!body.keyword ||
                  x.name.toLowerCase().includes(body.keyword.toLowerCase())),
            )
          : [];
      return ok({
        items,
        total: items.length,
        vendors: [vendor],
        categories: [category],
        vendorFacets: [vendor],
      });
    }
    if (path.endsWith("asset/detail"))
      return ok({
        ...models.find((x) => x.id === body.assetId),
        controls: [],
        links: [],
        jointPreset: {},
      });
    if (path.endsWith("asset/preview"))
      return route.fulfill({
        contentType: "image/png",
        body: Buffer.from(framePng, "base64"),
      });
    if (path.endsWith("editor/save")) {
      savedScene = body.scene;
      assert.deepEqual(
        savedScene.instances.find((x) => x.assetId === tile.id).dimensionsMm,
        [1200, 500, 100],
      );
      return ok({ id: "00000000-0000-4000-8000-000000000123", revision: 0 });
    }
    if (path.endsWith("editor/open")) {
      return ok({
        asset: {
          ...arm,
          id: "00000000-0000-4000-8000-000000000123",
          kind: "assembly",
          source: "assembly",
          name: "ASSEMBLY-Fab scene",
          locked: false,
          editable: true,
          revision: 0,
        },
        scene: savedScene,
        sources: savedScene.instances.map((x) =>
          models.find((m) => m.id === x.assetId),
        ),
        editable: true,
      });
    }
    if (path.endsWith("editor/frame")) {
      if (rejectAdd && body.scene.instances.length > 1) {
        rejectAdd = false;
        return err(422, "Scene exceeds geometry capacity");
      }
      return ok({
        frameSeq: body.frameSeq,
        imageBase64: framePngFor(body.viewport),
        view: body.view,
        originalTriangles: 20,
        renderedTriangles: 20,
        approximate: false,
        spanMm: 1000,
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
    if (path.endsWith("config/query"))
      return ok({
        items: body.group === "vendor" ? [vendor] : [category],
        total: 1,
      });
    if (path.endsWith("library/upload")) {
      assert.match(body, /name="assetType"\r\n\r\nfab_static/);
      uploaded = body;
      return ok({
        id: "new-fab",
        status: "unlisted",
        revision: 0,
        ready: true,
      });
    }
    return err(404, "Unexpected route: " + path);
  });
  const origin = server.resolvedUrls.local[0];
  await p.goto(origin + "library?lang=zh-TW&teamId=team");
  await p.getByText(arm.name, { exact: true }).waitFor();
  await p.getByRole("radio", { name: "環境元件" }).click();
  await p.getByText(tile.name, { exact: true }).waitFor();
  assert.equal(await p.getByText(arm.name, { exact: true }).count(), 0);
  await shot("01-library-environment");
  await p.getByRole("button", { name: "上傳標準模型" }).click();
  const purpose = p.getByTestId("library-asset-purpose");
  await purpose.selectOption("fab_static");
  assert.equal(
    await p.locator("input[type=file]").getAttribute("accept"),
    ".glb",
  );
  await p.locator("input[type=file]").setInputFiles({
    name: "bad.urdf",
    mimeType: "application/xml",
    buffer: Buffer.from("<robot/>"),
  });
  await p.getByText("環境元件僅支援 GLB 檔案。", { exact: true }).waitFor();
  await p.locator("input[type=file]").setInputFiles({
    name: "new-floor.glb",
    mimeType: "model/gltf-binary",
    buffer: Buffer.from("glTF"),
  });
  await shot("02-admin-purpose-upload");
  // Select dynamic taxonomy through the same real admin controls.
  const form = p.locator(".library-admin-form");
  for (const [index, name] of [
    vendor.displayName,
    category.displayName,
  ].entries()) {
    await form.getByRole("combobox").nth(index).fill(name);
    await form.getByRole("option", { name, exact: true }).click();
  }
  await form.locator("button[type=submit]").click();
  await p.locator(".stage-library-draft").waitFor();
  assert(uploaded, "multipart carries explicit fab_static purpose");
  await p.goto(origin + "editor/new?lang=zh-TW&teamId=team");
  const fab = p.getByTestId("catalog-fab_static");
  await fab.getByText(tile.name, { exact: true }).waitFor();
  await p
    .getByTestId("catalog-robot")
    .getByText(arm.name, { exact: true })
    .waitFor();
  assert.equal(await fab.getByText(arm.name, { exact: true }).count(), 0);
  await fab.getByText(category.displayName, { exact: true }).waitFor();
  await p.locator(".stage-left-tools input").fill("floor");
  await p.waitForFunction(
    () =>
      document
        .querySelector('[data-testid="catalog-fab_static"]')
        .textContent.includes("Dynamic floor tile") &&
      !document
        .querySelector('[data-testid="catalog-fab_static"]')
        .textContent.includes("Legacy static lock"),
  );
  assert(
    calls.some(
      (c) =>
        c.path.endsWith("asset/list") &&
        c.body.assetType === "fab_static" &&
        c.body.keyword === "floor",
    ),
  );
  await p.locator(".stage-left-tools input").fill("");
  await fab.getByText(locked.name, { exact: true }).waitFor();
  async function add(target) {
    await target.click();
    await p.getByRole("button", { name: "加入到場景", exact: true }).click();
    await p.locator(".stage-assembly-canvas[aria-busy=false]").waitFor();
  }
  await add(fab.getByText(tile.name, { exact: true }));
  await p.locator(".stage-dimension-panel").waitFor();
  assert.equal(
    await p.locator(".stage-dimension-panel input[type=number]").count(),
    3,
  );
  await p.locator(".stage-uniform input").uncheck();
  const dimension = p
    .locator(".stage-dimension-panel input[type=number]")
    .first();
  await dimension.fill("1200");
  await dimension.press("Enter");
  await p.waitForFunction(
    () =>
      document.querySelector(".stage-dimension-panel input[type=number]")
        .value === "1200",
  );
  await p.locator(".stage-assembly-canvas[aria-busy=false]").waitFor();
  assert(
    calls.some(
      (c) =>
        c.path.endsWith("editor/frame") &&
        c.body.scene.instances.some(
          (x) =>
            x.assetId === "tile" &&
            x.dimensionsMm?.[0] === 1200 &&
            x.dimensionsMm?.[1] === 500,
        ),
    ),
  );
  await shot("03-editor-fab-dimensions");
  rejectAdd = true;
  await add(
    p.getByTestId("catalog-robot").getByText(arm.name, { exact: true }),
  );
  await p
    .getByText("此模型未能加入，已保留原有場景。", { exact: true })
    .waitFor();
  assert.equal(await p.locator(".stage-scene-instance").count(), 1);
  await add(
    p.getByTestId("catalog-robot").getByText(arm.name, { exact: true }),
  );
  assert.equal(await p.locator(".stage-scene-instance").count(), 2);
  assert.equal(await p.locator(".stage-dimension-panel").count(), 0);
  await add(fab.getByText(locked.name, { exact: true }));
  assert.equal(
    await p.locator(".stage-dimension-panel").count(),
    0,
    "missing capability fails closed",
  );
  await p.locator(".stage-editor-footer input").fill("Fab scene");
  await p
    .locator(".stage-editor-footer")
    .getByRole("button", { name: "儲存", exact: true })
    .click();
  await p.waitForFunction(() => !location.pathname.endsWith("editor/new"));
  assert(savedScene);
  await p.goto(
    origin +
      "editor/assemblies/00000000-0000-4000-8000-000000000123?lang=zh-TW&teamId=team",
  );
  await p.locator(".stage-dimension-panel").waitFor();
  assert.equal(
    await p
      .locator(".stage-dimension-panel input[type=number]")
      .first()
      .inputValue(),
    "1200",
  );
  await p.setViewportSize({ width: 390, height: 844 });
  await shot("04-mobile");
  assert.equal(
    await p.evaluate(
      () =>
        document.documentElement.scrollWidth >
        document.documentElement.clientWidth,
    ),
    false,
  );
  assert.deepEqual(errors, []);
  console.log(
    "PASS dynamic Fab catalog, GLB-only admin picker, remote keyword, instance resize authorization, failed addition rollback and mobile layout",
  );
} finally {
  await browser.close();
  await server.close();
}
