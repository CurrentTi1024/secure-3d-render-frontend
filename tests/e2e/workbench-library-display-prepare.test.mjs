import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright-core";
import { createServer } from "vite";
import { framePng } from "./fixtures/render-frame.mjs";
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
const vendor = { id: "v", slug: "vendor", displayName: "Maker", count: 4 };
const category = { id: "c", slug: "robot", displayName: "Robot", count: 4 };
const model = (id, name, available, format = "glb") => ({
  id,
  name,
  displayPreparationAvailable: available,
  format,
  kind: "single",
  source: "library",
  assetType: "robot",
  revision: 1,
  locked: true,
  editable: false,
  dimensionsMm: [10, 20, 30],
  vendorId: vendor.id,
  categoryId: category.id,
  createdAt: date,
  updatedAt: date,
  availableViews: ["iso"],
  status: "published",
  visible: true,
});
const models = [
  model("legacy", "Legacy model", true),
  model("low", "Unknown old model", true),
  model("ready", "Prepared model", false),
  model("urdf", "Articulated model", true, "urdf"),
];
let admin = true,
  stage = 0;
const requests = [],
  errors = [];
let release;
const evidence = process.env.WORKSHOP_FAB_VISUAL_DIR;
if (evidence) mkdirSync(evidence, { recursive: true });
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 960 },
  });
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/api/**", async (route) => {
    const request = route.request(),
      path = new URL(request.url()).pathname,
      body = request.postDataJSON();
    assert.equal(request.method(), "POST");
    const ok = (data) =>
      route.fulfill({ json: { code: 0, message: "OK", data } });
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
            teamName: "Test",
            role: { canRead: true, canEdit: true, canSubmitRegistration: true },
          },
        ],
        permissions: {
          canRead: true,
          canEdit: true,
          canSubmitRegistration: true,
        },
      });
    if (path.endsWith("asset/list"))
      return ok({
        items: body.scope === "library" ? models : [],
        total: body.scope === "library" ? models.length : 0,
        vendors: [vendor],
        categories: [category],
        vendorFacets: [vendor],
      });
    if (path.endsWith("asset/preview"))
      return route.fulfill({
        contentType: "image/png",
        body: Buffer.from(framePng, "base64"),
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
    if (path.endsWith("library/display-prepare")) {
      assert(admin);
      requests.push(body);
      assert.equal(body.expectedRevision, 1);
      assert.match(
        body.requestId,
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
      );
      if (body.assetId === "low") {
        models[1].displayPreparationAvailable = false;
        return ok({ assetId: body.assetId, status: "not_needed" });
      }
      assert.equal(body.assetId, "legacy");
      stage++;
      if (stage === 1) {
        await new Promise((resolve) => (release = resolve));
        return route.abort("failed");
      }
      if (stage === 2)
        return ok({ assetId: body.assetId, status: "unavailable" });
      models[0].displayPreparationAvailable = false;
      return ok({ assetId: body.assetId, status: "ready" });
    }
    return route.fulfill({
      json: { code: 404, message: "Unexpected " + path, data: null },
    });
  });
  const origin = server.resolvedUrls.local[0];
  await page.goto(origin + "library?lang=zh-TW&teamId=team");
  const card = (name) =>
    page.locator(".library-result-list li").filter({ hasText: name });
  const prepare = (name) => card(name).getByTestId("library-display-prepare");
  await prepare("Legacy model").waitFor();
  assert.equal(await prepare("Prepared model").count(), 0);
  assert.equal(await prepare("Articulated model").count(), 0);
  const a = await card("Legacy model")
    .locator(".stage-library-maintenance")
    .boundingBox();
  const b = await card("Prepared model")
    .locator(".stage-library-maintenance")
    .boundingBox();
  assert(
    Math.abs(a.y - b.y) <= 1,
    "mixed eligibility edit/delete footers share baseline",
  );

  if (evidence)
    await page.screenshot({ path: evidence + "/05-legacy-prepare.png" });
  await prepare("Legacy model").click();
  await page.waitForFunction(
    () =>
      document.querySelector('[data-testid="library-display-prepare"]')
        ?.disabled === true,
  );
  while (!release) await page.waitForTimeout(25);
  assert.equal(requests.length, 1);
  assert(await prepare("Unknown old model").isDisabled());
  release();
  await card("Legacy model").getByRole("alert").waitFor();
  await prepare("Legacy model").click();
  await card("Legacy model").getByRole("alert").waitFor();
  assert.equal(
    requests[0].requestId,
    requests[1].requestId,
    "retry ambiguous network response reuses request UUID",
  );
  await prepare("Legacy model").click();
  await card("Legacy model")
    .getByText("互動顯示已就緒。原始模型未變更。")
    .waitFor();
  assert.notEqual(
    requests[1].requestId,
    requests[2].requestId,
    "definite unavailable starts new manual UUID",
  );
  assert.equal(await prepare("Legacy model").count(), 0);
  await prepare("Unknown old model").click();
  await card("Unknown old model").getByText("此模型不需要額外準備。").waitFor();
  assert.equal(await prepare("Unknown old model").count(), 0);
  if (evidence)
    await page.screenshot({ path: evidence + "/06-prepared-legacy.png" });
  models[0].displayPreparationAvailable = true;
  admin = false;
  await page.reload();
  await card("Legacy model").waitFor();
  assert.equal(
    await page.getByTestId("library-display-prepare").count(),
    0,
    "member never receives an action even if fixture flag true",
  );
  assert.deepEqual(errors, []);
  console.log(
    "PASS legacy display prepare: trusted eligibility, admin only, busy suppression, network replay UUID, manual retry, ready/not-needed and fresh list",
  );
} finally {
  await browser.close();
  await server.close();
}
