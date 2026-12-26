import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright-core";
import { preview } from "vite";
if (process.env.WORKSHOP_CUT_BROWSER_FIXTURE !== "1")
  throw Error("Explicit disposable GLB edit fixture required.");
const apiPort = Number(process.env.WORKSHOP_API_PORT),
  webPort = Number(process.env.WORKSHOP_CUT_BROWSER_PORT || 58655);
const token = process.env.WORKSHOP_CUT_BROWSER_TOKEN,
  team = process.env.WORKSHOP_CUT_BROWSER_TEAM,
  asset = process.env.WORKSHOP_CUT_BROWSER_ASSET;
const revision = Number(process.env.WORKSHOP_CUT_BROWSER_REVISION);
const expectedAdmin = process.env.WORKSHOP_CUT_BROWSER_ADMIN_NT;
const cutter = JSON.parse(process.env.WORKSHOP_CUT_BROWSER_BOX || "null");
assert(Number.isInteger(apiPort) && apiPort > 1024 && apiPort < 65536);
assert(Number.isInteger(webPort) && webPort > 1024 && webPort < 65536);
assert(token && team && asset && Number.isSafeInteger(revision) && cutter);
assert(
  cutter.min?.length === 3 &&
    cutter.max?.length === 3 &&
    [...cutter.min, ...cutter.max].every(Number.isFinite),
);
mkdirSync(".local", { recursive: true });
const server = await preview({
  preview: { host: "127.0.0.1", port: webPort, strictPort: true },
});
const browser = await chromium.launch(
  process.env.WORKSHOP_CHROMIUM
    ? { executablePath: process.env.WORKSHOP_CHROMIUM, headless: true }
    : { channel: "chrome", headless: true },
);
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  const requests = [],
    responses = [],
    browserOrigins = new Set(),
    errors = [],
    authorityViolations = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => {
    const url = new URL(r.url());
    if (url.protocol === "http:" || url.protocol === "https:")
      browserOrigins.add(url.origin);
    if (url.pathname.startsWith("/api/"))
      requests.push({ path: url.pathname, method: r.method() });
    if (/\/api\/v1\/(access\/context|editor\/)/u.test(url.pathname)) {
      const headers = r.headers();
      if (
        headers.authorization !== undefined ||
        headers["x-workspace-id"] !== team ||
        headers["x-role"] ||
        headers["x-workshop"] ||
        headers["x-workshop-role"]
      )
        authorityViolations.push(url.pathname);
    }
  });
  page.on("response", (r) => {
    responses.push({
      path: new URL(r.url()).pathname,
      contentType: r.headers()["content-type"] || "",
    });
  });
  await page.route("**/api/**", async (route) =>
    route.continue({
      headers: {
        ...(await route.request().allHeaders()),
        authorization: "Bearer " + token,
      },
    }),
  );
  const url =
    "http://127.0.0.1:" +
    webPort +
    "/editor/models/" +
    asset +
    "?teamId=" +
    encodeURIComponent(team) +
    "&lang=zh-TW";
  const access = page.waitForResponse(
    (r) => r.url().endsWith("/access/context"),
    { timeout: 120000 },
  );
  await page.goto(url);
  const context = await (await access).json();
  assert.equal(context.code, 0);
  assert.equal(context.data.activeWorkspaceId, team);
  assert.equal(context.data.permissions.canEdit, true);
  assert.equal(context.data.features?.surfaceCut, true);
  if (expectedAdmin) {
    assert.equal(context.data.isAdmin, true);
    assert.equal(context.data.actorNt, expectedAdmin);
    assert.equal(context.data.permissions.canSubmitRegistration, false);
    await page.locator(".workspace-admin-badge").waitFor();
    assert(
      (await page.locator(".workspace-admin-badge").innerText()).includes(
        expectedAdmin,
      ),
    );
  }
  const trigger = page.getByRole("button", { name: "移除表面", exact: true });
  await trigger.waitFor({ timeout: 120000 });
  await page.screenshot({
    path: ".local/surface-cut-real-before.png",
    animations: "disabled",
  });
  const sourcePromise = page.waitForResponse(
    (r) => r.url().endsWith("/editor/surface-cut-source"),
    { timeout: 120000 },
  );
  await trigger.click();
  const dialog = page.getByRole("dialog", { name: "移除表面", exact: true });
  const sourceResponse = await sourcePromise;
  assert.equal(sourceResponse.status(), 200);
  const sourceResult = await sourceResponse.json();
  assert.equal(sourceResult.code, 0, sourceResult.message);
  const projection = sourceResult.data;
  assert.equal(projection.assetId, asset);
  assert.equal(projection.revision, revision);
  assert.equal(projection.view, "front");
  assert.match(projection.projectionId, /^[a-f0-9]{64}$/);
  assert.equal(projection.width, 1000);
  assert.equal(projection.height, 700);
  const sourceImage = dialog.getByTestId("surface-cut-source-image");
  await sourceImage.waitFor({ timeout: 120000 });
  assert.equal(
    await sourceImage.getAttribute("href"),
    "data:image/png;base64," + projection.imagePng,
  );
  // Legacy fixture provides authored cutter bounds; derive the user-facing raster rectangle
  // using exact server projection (not the object's AABB-relative image proportions).
  const corners = (lo, hi) =>
    [lo[0], hi[0]].flatMap((x) =>
      [lo[1], hi[1]].flatMap((y) => [lo[2], hi[2]].map((z) => [x, y, z])),
    );
  const dot = (a, b) => a.reduce((sum, x, i) => sum + x * b[i], 0);
  const project = (p) => {
    const centered = p.map((x, i) => x - projection.centerM[i]);
    return [
      0.5 + dot(centered, projection.right) / ((projection.spanM * 1000) / 700),
      0.5 - dot(centered, projection.up) / projection.spanM,
    ];
  };
  const pts = corners(cutter.min, cutter.max).map(project);
  const box = [
    Math.min(...pts.map((p) => p[0])),
    Math.min(...pts.map((p) => p[1])),
    Math.max(...pts.map((p) => p[0])),
    Math.max(...pts.map((p) => p[1])),
  ].map((n) => Math.max(0, Math.min(1, n)));
  const pixel = async (u, v) =>
    dialog.getByTestId("surface-cut-region").evaluate(
      (el, [u, v]) => {
        const q = el.createSVGPoint();
        q.x = u * 1000;
        q.y = v * 700;
        const p = q.matrixTransform(el.getScreenCTM());
        return [p.x, p.y];
      },
      [u, v],
    );
  const a = await pixel(box[0], box[1]),
    b = await pixel(box[2], box[3]);
  await page.mouse.move(...a);
  await page.mouse.down();
  await page.mouse.move(...b, { steps: 9 });
  await page.mouse.up();
  const cross = (a, b) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
  const outward = cross(projection.right, projection.up);
  const front = Math.max(
    ...corners(projection.boundsMinM, projection.boundsMaxM).map((p) =>
      dot(p, outward),
    ),
  );
  const lo = Math.min(
    ...corners(cutter.min, cutter.max).map((p) => dot(p, outward)),
  );
  const depth = Math.max(
    0.1,
    Math.min(projection.depthMaxMm, (front - lo) * 1000),
  );
  if (depth >= projection.depthMaxMm - 1e-7) {
    const through = dialog.getByTestId("cut-through");
    if ((await through.getAttribute("aria-pressed")) !== "true")
      await through.click();
  } else {
    await dialog.locator(".surface-cut-depth-precision summary").click();
    await dialog.getByTestId("cut-depth-mm").fill(String(depth));
    await dialog.getByTestId("cut-depth-mm").press("Enter");
    await dialog.locator(".surface-cut-depth-precision summary").click();
  }

  const responsePromise = page.waitForResponse(
    (r) => r.url().endsWith("/editor/surface-cut-preview"),
    { timeout: 120000 },
  );
  await dialog.getByRole("button", { name: "預覽", exact: true }).click();
  const response = await responsePromise;
  const result = await response.json();
  assert.equal(response.status(), 200);
  assert.equal(result.code, 0, result.message);
  assert.equal(result.data.assetId, asset);
  assert.equal(result.data.revision, revision);
  assert.equal(result.data.view, "iso");
  assert.notEqual(result.data.sourcePreviewPng, result.data.previewPng);
  const pngSizes = [result.data.sourcePreviewPng, result.data.previewPng].map(
    (value) => {
      assert.equal(typeof value, "string");
      const bytes = Buffer.from(value, "base64");
      assert.equal(bytes.toString("base64"), value);
      assert(bytes.length > 24 && bytes.length <= 3 * 1024 * 1024);
      assert.deepEqual(
        bytes.subarray(0, 8),
        Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      );
      assert.equal(bytes.readUInt32BE(8), 13);
      assert.equal(bytes.toString("ascii", 12, 16), "IHDR");
      assert.equal(bytes.readUInt32BE(16), 1000);
      assert.equal(bytes.readUInt32BE(20), 700);
      return bytes.length;
    },
  );
  assert(pngSizes[0] + pngSizes[1] <= 3.5 * 1024 * 1024);
  const apply = dialog.getByRole("button", { name: "確認並儲存" });
  await apply.waitFor();
  await page.waitForFunction(
    () => !document.querySelector(".surface-cut-modal .primary")?.disabled,
    undefined,
    { timeout: 120000 },
  );
  const resultImage = dialog.locator(".surface-cut-raster img");
  assert.equal(
    await resultImage.getAttribute("src"),
    "data:image/png;base64," + result.data.previewPng,
  );
  await page.screenshot({
    path: ".local/surface-cut-real-preview.png",
    animations: "disabled",
  });
  await dialog.getByRole("button", { name: "裁切前", exact: true }).click();
  assert(await apply.isDisabled());
  assert.equal(
    await resultImage.getAttribute("src"),
    "data:image/png;base64," + result.data.sourcePreviewPng,
  );
  await page.screenshot({
    path: ".local/surface-cut-real-source-preview.png",
    animations: "disabled",
  });
  await dialog.getByRole("button", { name: "裁切後", exact: true }).click();
  assert.equal(
    await resultImage.getAttribute("src"),
    "data:image/png;base64," + result.data.previewPng,
  );
  const applyPromise = page.waitForResponse(
    (r) => r.url().endsWith("/editor/surface-cut-apply"),
    { timeout: 120000 },
  );
  await apply.click();
  const saved = await (await applyPromise).json();
  assert.equal(saved.code, 0, saved.message);
  assert.equal(saved.data.id, asset);
  assert.equal(saved.data.revision, revision + 1);
  await page.waitForURL("**/models?*", { timeout: 120000 });
  const openPromise = page.waitForResponse(
    (r) => r.url().endsWith("/editor/open"),
    { timeout: 120000 },
  );
  await page.goto(url);
  const opened = await (await openPromise).json();
  assert.equal(opened.data.asset.revision, saved.data.revision);
  await page
    .locator('[data-frame-bitmap="composite"]')
    .waitFor({ timeout: 120000 });
  await page.screenshot({
    path: ".local/surface-cut-real-after.png",
    animations: "disabled",
  });
  // Normal seven-view asset inspection must survive the committed cut revision.
  const views = ["front", "back", "left", "right", "top", "bottom", "iso"];
  assert.deepEqual(new Set(opened.data.asset.availableViews), new Set(views));
  assert.equal(opened.data.asset.source, "ai");
  await page.goto(
    "http://127.0.0.1:" +
      webPort +
      "/models?teamId=" +
      encodeURIComponent(team) +
      "&lang=en-US",
  );
  const card = page
    .locator(".library-result-list li")
    .filter({ hasText: opened.data.asset.name });
  await card.waitFor({ timeout: 120000 });
  const viewResponses = views.map((view) =>
    page.waitForResponse(
      (r) => {
        if (!r.url().endsWith("/asset/preview")) return false;
        const body = r.request().postDataJSON();
        return (
          body.assetId === asset &&
          body.expectedRevision === saved.data.revision &&
          body.view === view
        );
      },
      { timeout: 120000 },
    ),
  );
  await card.locator(".stage-card-media").click();
  const gallery = page.locator(".asset-six-modal .six-gallery-grid");
  await gallery.waitFor({ timeout: 120000 });
  await page.waitForFunction(
    () => {
      const images = [
        ...document.querySelectorAll(".asset-six-modal .six-gallery-grid img"),
      ];
      return (
        images.length === 7 &&
        images.every(
          (image) =>
            image.complete &&
            image.naturalWidth === 512 &&
            image.naturalHeight === 360,
        )
      );
    },
    undefined,
    { timeout: 120000 },
  );
  const actualViews = await Promise.all(viewResponses);
  for (const r of actualViews) {
    assert.equal(r.status(), 200);
    assert.match(r.headers()["content-type"], /^image\/png/i);
    assert.deepEqual(
      (await r.body()).subarray(0, 8),
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    );
    assert.equal(r.request().headers()["x-workspace-id"], team);
    assert.equal(r.request().headers().authorization, undefined);
  }
  await page.screenshot({
    path: ".local/surface-cut-real-seven-views.png",
    animations: "disabled",
  });
  if (expectedAdmin) {
    await page.goto(
      "http://127.0.0.1:" +
        webPort +
        "/?teamId=" +
        encodeURIComponent(team) +
        "&lang=en-US",
    );
    const step4 = page.locator(".workbench-step[data-step='04']");
    await step4.waitFor();
    assert.equal(await step4.locator("a").count(), 0);
    assert.match(await step4.innerText(), /Only team members can register/);
  }
  assert.deepEqual(authorityViolations, []);
  assert(requests.every((r) => r.method === "POST"));
  assert(!requests.some((r) => /derive|download|\/render\//.test(r.path)));
  assert.deepEqual([...browserOrigins], ["http://127.0.0.1:" + webPort]);
  assert(
    !responses.some(
      (r) =>
        /\.(glb|gltf|urdf|zip)$/iu.test(r.path) ||
        /(?:model|application)\/(?:gltf|gltf-binary|octet-stream|zip)/iu.test(
          r.contentType,
        ),
    ),
  );
  assert.deepEqual(errors, []);
  console.log(
    JSON.stringify({
      previewSourceBytes: pngSizes[0],
      previewResultBytes: pngSizes[1],
      assetRevisionBefore: revision,
      assetRevisionAfter: saved.data.revision,
      sourceFaces: result.data.sourceFaces,
      resultFaces: result.data.resultFaces,
      apiRequests: requests.length,
      browserErrors: errors.length,
      modelDownloads: 0,
      delegatedAdminScopeVerified: Boolean(expectedAdmin),
      sevenNativePngs: actualViews.length,
    }),
  );
} finally {
  await browser.close();
  await new Promise((r) => server.httpServer.close(r));
}
