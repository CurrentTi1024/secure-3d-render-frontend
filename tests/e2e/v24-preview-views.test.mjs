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
const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAAAAABX3VL4AAAADElEQVR4nGP4zwAEAAUBAQC7GRCuAAAAAElFTkSuQmCC",
  "base64",
);
const ortho = ["front", "back", "left", "right", "top", "bottom"];
const seven = [...ortho, "iso"];
let availableViews = seven;
let held = false;
let release;
let failIso = false;
const requestViews = [];
const assetViews = [];
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  await page.addInitScript(
    () => (window.workshopIdentity = { getToken: () => "test-token" }),
  );
  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const ok = (data) =>
      route.fulfill({ json: { code: 0, message: "Success", data } });
    assert.equal(request.method(), "POST");
    if (path.endsWith("access/context"))
      return ok({
        actorNt: "NT001",
        isAdmin: false,
        workspaces: [
          {
            id: "team-1",
            teamName: "Test",
            role: { canRead: true, canEdit: true },
          },
        ],
        activeWorkspaceId: "team-1",
        permissions: { canRead: true, canEdit: true },
        libraryAdmin: false,
      });
    const job = {
      jobId: "job-1",
      name: "SINGLE-Views",
      sourceType: "image",
      phase: "pending_review",
      attemptNo: 1,
      createdBy: "NT001",
      createdAt: "2026-12-24T00:00:00Z",
      updatedAt: "2026-12-24T00:00:00Z",
      canRetry: false,
      availableViews,
    };
    if (path.endsWith("job/list"))
      return ok({
        items: [job],
        total: 1,
        summary: {
          uploading: 0,
          upload_failed: 0,
          queued: 0,
          running: 0,
          pending_review: 1,
          failed: 0,
          saved: 0,
          discarded: 0,
        },
      });
    if (path.endsWith("job/detail")) return ok(job);
    if (path.endsWith("asset/list")) {
      const { scope } = request.postDataJSON();
      const model = {
        id: scope === "library" ? "library-test" : "asset-test",
        kind: scope === "assembly" ? "assembly" : "single",
        source: scope === "library" ? "library" : "ai",
        name: "Views Fixture",
        format: "glb",
        revision: 0,
        calibrated: true,
        locked: scope === "library",
        editable: scope !== "library",
        dimensionsMm: [100, 100, 100],
        createdAt: job.createdAt,
        updatedAt: job.updatedAt,
        availableViews,
      };
      return ok({
        items: [model],
        total: 1,
        vendors: [],
        categories: [],
        vendorFacets: [],
      });
    }
    if (path.endsWith("asset/preview")) {
      const { source, view } = request.postDataJSON();
      assetViews.push({ source, view });
      return route.fulfill({ contentType: "image/png", body: png });
    }
    if (path.endsWith("job/preview")) {
      const { view } = request.postDataJSON();
      requestViews.push(view);
      if (held && view === "iso")
        await new Promise((resolve) => (release = resolve));
      if (failIso && view === "iso")
        return route.fulfill({
          json: {
            code: 404,
            message: "Preview view not available",
            data: null,
          },
        });
      return route
        .fulfill({ contentType: "image/png", body: png })
        .catch(() => {});
    }
    return route.fulfill({ status: 404 });
  });
  const origin = server.resolvedUrls.local[0];
  const open = async () => {
    await page.goto(origin + "tasks/job-1?teamId=team-1");
    await page.locator("dialog.asset-six-modal").waitFor();
  };
  const gallery = page.locator("dialog .six-gallery-grid");
  const view = page.locator("dialog .six-gallery-view");
  await open();
  await view.last().waitFor();
  assert.equal(await view.count(), 7);
  assert.deepEqual([...new Set(requestViews)].sort(), seven.slice().sort());
  const bounds = await page.locator("dialog.asset-six-modal").boundingBox();
  assert(Math.abs(bounds.width - 1440 * 0.8) < 4);
  await page.getByRole("button", { name: "放大等角視圖", exact: true }).click();
  await page
    .getByRole("button", { name: "目前視角：等角視圖", exact: true })
    .waitFor();
  assert.equal(
    await gallery.locator(".six-gallery-view:not(.is-current)").count(),
    6,
  );
  await gallery.hover();
  await page.mouse.wheel(0, 160);
  await page
    .getByRole("button", { name: "目前視角：正面", exact: true })
    .waitFor();
  await page.waitForTimeout(210);
  await page.mouse.wheel(0, -160);
  await page
    .getByRole("button", { name: "目前視角：等角視圖", exact: true })
    .waitFor();
  for (const size of [
    { width: 375, height: 812 },
    { width: 812, height: 375 },
  ]) {
    await page.setViewportSize(size);
    const dialog = await page.locator("dialog.asset-six-modal").boundingBox();
    assert(dialog.x >= -1 && dialog.x + dialog.width <= size.width + 1);
    const right = await gallery
      .locator(".six-gallery-view:not(.is-current)")
      .last()
      .boundingBox();
    assert(right.x >= 0 && right.x + right.width <= size.width + 1);
  }
  availableViews = ortho;
  requestViews.length = 0;
  await open();
  await view.last().waitFor();
  assert.equal(await view.count(), 6);
  assert(!requestViews.includes("iso"));
  availableViews = [];
  requestViews.length = 0;
  await open();
  await page.locator("dialog").getByText("暫無預覽", { exact: true }).waitFor();
  assert.equal(await view.count(), 0);
  assert.equal(
    await page.locator("dialog .generation-controls .primary").count(),
    0,
  );
  assert.deepEqual(requestViews, []);
  availableViews = seven;
  failIso = true;
  await open();
  await page
    .getByText("Preview view not available", { exact: true })
    .first()
    .waitFor();
  assert.equal(
    await page.locator("dialog .generation-controls .primary").count(),
    0,
  );
  failIso = false;
  await page
    .locator("dialog")
    .getByRole("button", { name: "重試", exact: true })
    .click();
  await view.last().waitFor();
  assert.equal(await view.count(), 7);
  held = true;
  await open();
  await page.waitForFunction(
    () => document.querySelector("dialog .six-gallery-view") === null,
  );
  for (let i = 0; i < 100 && !release; i++) await page.waitForTimeout(20);
  assert(release);
  await page.goto(origin + "tasks?teamId=team-1");
  release();
  held = false;
  assert.equal(await page.locator("dialog.asset-six-modal").count(), 0);
  for (const [route, backendSource] of [
    ["models", "workspace"],
    ["models/assemblies", "workspace"],
    ["library", "library"],
  ]) {
    for (const expected of [seven, ortho]) {
      availableViews = expected;
      assetViews.length = 0;
      await page.goto(origin + route + "?teamId=team-1");
      await page.locator(".stage-card-media").first().click();
      await view.last().waitFor();
      assert.equal(await view.count(), expected.length, route);
      assert.deepEqual(
        [...new Set(assetViews.map((item) => item.view))].sort(),
        expected.slice().sort(),
        route,
      );
      assert(assetViews.every((item) => item.source === backendSource));
    }
  }
  console.log(
    "PASS: catalog single/assembly/library 7/6 actual requests; seven images, legacy six, authoritative empty, 80% modal, scroll wrap, responsive portrait/landscape, unavailable image retry, stale in-flight close.",
  );
} finally {
  await browser.close();
  await server.close();
}
