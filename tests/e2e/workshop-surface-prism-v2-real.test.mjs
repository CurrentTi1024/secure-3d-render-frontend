// Independent browser QA: production-built Vite FE + authorized disposable API fixture.
// No raw GLB download, synthetic identity and model only. Keep evidence outside checkouts.
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";
if (process.env.WORKSHOP_CUT_QA_DISPOSABLE !== "1")
  throw Error("Disposable test stack required");
const fixture = JSON.parse(
  readFileSync(process.env.WORKSHOP_CUT_BROWSER_FIXTURE_JSON, "utf8"),
);
assert(
  fixture.disposable === true &&
    fixture.memberToken &&
    fixture.team &&
    fixture.asset,
);
for (const port of [fixture.apiPort, fixture.webPort])
  assert(Number.isInteger(port) && port > 1024 && port < 65536);
assert.notEqual(fixture.apiPort, fixture.webPort);
const fixtureOrigin = "http://127.0.0.1:" + fixture.apiPort;
assert.equal(process.env.WORKSHOP_API_ORIGIN, fixtureOrigin);
assert.equal(process.env.WORKSHOP_IMAGE_ORIGIN, fixtureOrigin);
assert.equal(process.env.WORKSHOP_FIXTURE_MODE, "1");
fixture.token = fixture.memberToken; // Scoped ordinary member; delegated Admin is tested in real API QA.
const root = path.resolve(process.env.WORKSHOP_CUT_QA_FE_ROOT),
  out = path.resolve(process.env.WORKSHOP_CUT_QA_EVIDENCE_DIR);
mkdirSync(out, { recursive: true });
const load = createRequire(path.join(root, "package.json"));
const { chromium } = load("playwright-core");
const { preview } = await import(pathToFileURL(load.resolve("vite")));
const server = await preview({
  root,
  preview: { host: "127.0.0.1", port: fixture.webPort, strictPort: true },
});
const browser = await chromium.launch(
  process.env.WORKSHOP_CHROMIUM
    ? { executablePath: process.env.WORKSHOP_CHROMIUM, headless: true }
    : { channel: "msedge", headless: true },
);
const page = await browser.newPage({
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: 1.5,
  acceptDownloads: false,
});
const requests = [],
  responses = [],
  errors = [],
  origins = new Set(),
  downloads = [],
  violations = [],
  statusDetails = [],
  pendingDiagnostics = [];
const origin = "http://127.0.0.1:" + fixture.webPort;
const views = ["front", "back", "left", "right", "top", "bottom", "iso"];
try {
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("download", (d) => downloads.push(d.suggestedFilename()));
  page.on("request", (r) => {
    const u = new URL(r.url());
    if (["http:", "https:"].includes(u.protocol)) origins.add(u.origin);
    if (u.pathname.startsWith("/api/"))
      requests.push({ path: u.pathname, method: r.method() });
    if (/\/api\/v1\/(access\/context|editor\/)/.test(u.pathname)) {
      const h = r.headers();
      if (
        h.authorization !== undefined ||
        h["x-workspace-id"] !== fixture.team ||
        h["x-role"] ||
        h["x-workshop-role"] ||
        h["x-workshop"]
      )
        violations.push(u.pathname);
    }
  });
  page.on("response", (r) => {
    const pathname = new URL(r.url()).pathname,
      type = r.headers()["content-type"] || "";
    responses.push({ path: pathname, type });
    if (
      !/\/api\/v1\/(?:access\/context|asset\/list|asset\/preview)$/.test(
        pathname,
      )
    )
      return;
    let body = {};
    try {
      body = r.request().postDataJSON() || {};
    } catch {}
    const detail = {
      path: pathname,
      status: r.status(),
      type,
      scope: body.scope,
      view: body.view,
      thumbnail: body.thumbnail === true,
    };
    statusDetails.push(detail);
    if (type.includes("application/json")) {
      pendingDiagnostics.push(
        r
          .json()
          .then((j) =>
            Object.assign(detail, {
              code: j.code,
              message: j.code === 0 ? undefined : j.message,
            }),
          )
          .catch(() => {}),
      );
    }
  });
  await page.route("**/api/**", async (route) =>
    route.continue({
      headers: {
        ...(await route.request().allHeaders()),
        authorization: "Bearer " + fixture.token,
      },
    }),
  );
  const url =
    origin +
    "/editor/models/" +
    fixture.asset +
    "?teamId=" +
    encodeURIComponent(fixture.team) +
    "&lang=zh-TW";
  const access = page.waitForResponse(
    (r) => r.url().endsWith("/access/context"),
    { timeout: 120000 },
  );
  await page.goto(url);
  const c = await (await access).json();
  assert.equal(c.code, 0);
  assert.equal(c.data.activeWorkspaceId, fixture.team);
  assert(c.data.features.surfaceCut);
  const trigger = page.getByRole("button", { name: "移除表面", exact: true });
  await trigger.waitFor({ timeout: 120000 });
  const sourcePromise = page.waitForResponse(
    (r) => r.url().endsWith("/editor/surface-cut-source"),
    { timeout: 120000 },
  );
  await trigger.click();
  const dialog = page.getByRole("dialog", { name: "移除表面", exact: true });
  const receive = async (p) => {
    const r = await p;
    const j = await r.json();
    assert.equal(r.status(), 200);
    assert.equal(j.code, 0, j.message);
    return { data: j.data, request: r.request().postDataJSON() };
  };
  let frame = (await receive(sourcePromise)).data;
  assert.equal(frame.assetId, fixture.asset);
  assert.equal(frame.revision, fixture.revision);
  assert.equal(frame.view, "front");
  assert.equal(frame.width, 1000);
  assert.equal(frame.height, 700);
  assert(/^[a-f\d]{64}$/.test(frame.projectionId));
  const test = (id) => dialog.getByTestId(id);
  const sourceImage = test("surface-cut-source-image");
  await sourceImage.waitFor({ timeout: 120000 });
  assert.equal(
    await sourceImage.getAttribute("href"),
    "data:image/png;base64," + frame.imagePng,
  );
  const drawArea = test("surface-cut-region");
  await drawArea.waitFor({ timeout: 120000 });
  const apply = test("cut-apply");
  assert(await apply.isDisabled());
  const readPng = (raw) => {
    const b = Buffer.from(raw, "base64");
    assert.equal(b.toString("base64"), raw);
    assert(
      b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])),
    );
    assert.equal(b.readUInt32BE(16), 1000);
    assert.equal(b.readUInt32BE(20), 700);
    return b;
  };
  readPng(frame.imagePng);
  const masks = await page.evaluate(async (data) => {
    const img = new Image();
    img.src = "data:image/png;base64," + data;
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = 1000;
    canvas.height = 700;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(img, 0, 0);
    const pixels = ctx.getImageData(0, 0, 1000, 700).data;
    let l = 1000,
      r = 0,
      t = 700,
      b = 0;
    for (let y = 0; y < 700; y++)
      for (let x = 0; x < 1000; x++)
        if (pixels[(y * 1000 + x) * 4 + 3] > 127) {
          l = Math.min(l, x);
          r = Math.max(r, x);
          t = Math.min(t, y);
          b = Math.max(b, y);
        }
    return [l, t, r + 1, b + 1];
  }, frame.imagePng);
  const [l, t, r, b] = masks;
  assert(
    r - l > 70 && b - t > 70,
    "source PNG alpha bounds must cover drawn selections",
  );
  const box = [
    l + (r - l) * 0.3,
    t + (b - t) * 0.25,
    l + (r - l) * 0.65,
    t + (b - t) * 0.65,
  ];
  // Use actual SVG CTM, not page viewport or bounding box approximations. Verify backend receives the same normalized coordinates.
  async function screen(x, y) {
    return drawArea.evaluate(
      (svg, { x, y }) => {
        const q = new DOMPoint(x, y).matrixTransform(svg.getScreenCTM());
        return [q.x, q.y];
      },
      { x, y },
    );
  }
  async function drag(points, { shift = false } = {}) {
    const a = await screen(points[0], points[1]),
      z = await screen(points[2], points[3]);
    if (shift) await page.keyboard.down("Shift");
    try {
      await page.mouse.move(...a);
      await page.mouse.down();
      await page.mouse.move(...z, { steps: 12 });
      await page.mouse.up();
    } finally {
      if (shift) await page.keyboard.up("Shift");
    }
  }
  async function clickPoint(x, y) {
    await page.mouse.click(...(await screen(x, y)));
  }
  async function setThrough(wanted) {
    const v = test("cut-through");
    const active = await v.evaluate((e) =>
      e.tagName === "INPUT"
        ? e.checked
        : e.getAttribute("aria-pressed") === "true" ||
          e.getAttribute("aria-checked") === "true",
    );
    if (active !== wanted) await v.click();
  }
  const proof = [];
  async function previewShape(label) {
    const next = page.waitForResponse(
      (r) => r.url().endsWith("/editor/surface-cut-preview"),
      { timeout: 120000 },
    );
    await test("cut-preview").click();
    const { data, request } = await receive(next);
    assert.equal(request.assetId, fixture.asset);
    assert.equal(request.expectedRevision, fixture.revision);
    assert.equal(request.projectionId, frame.projectionId);
    assert.equal(request.selectionView, frame.view);
    assert.equal(typeof request.through, "boolean");
    assert(
      request.depthMm >= 0.1 && request.depthMm <= frame.depthMaxMm + 0.01,
    );
    if (request.through)
      assert.notEqual(
        data.previewPng,
        data.sourcePreviewPng,
        "through preview must visibly change",
      );
    readPng(data.previewPng);
    readPng(data.sourcePreviewPng);
    await page.waitForFunction(
      () => !document.querySelector("[data-testid=cut-apply]")?.disabled,
      undefined,
      { timeout: 120000 },
    );
    await page.screenshot({
      path: path.join(out, "real-" + label + "-preview.png"),
      animations: "disabled",
    });
    proof.push({
      shape: request.selection.shape,
      selection: request.selection,
      depthMm: request.depthMm,
      through: request.through,
      resultFaces: data.resultFaces,
    });
    return { data, request };
  }
  function approx(a, b, epsilon = 0.008) {
    assert(
      Math.abs(a - b) <= epsilon,
      JSON.stringify({ actual: a, expected: b, epsilon }),
    );
  }
  await test("cut-tool-rectangle").click();
  await drag(box);
  await setThrough(false);
  const depthControl = test("cut-depth"),
    initialDepth = Number(await depthControl.inputValue());
  await depthControl.scrollIntoViewIfNeeded();
  const depthRect = await depthControl.boundingBox();
  await page.mouse.click(
    depthRect.x + depthRect.width * 0.48,
    depthRect.y + depthRect.height / 2,
  );
  const chosenDepth = Number(await depthControl.inputValue());
  assert(
    chosenDepth >= 0.1 &&
      chosenDepth < frame.depthMaxMm &&
      Math.abs(chosenDepth - initialDepth) > 0.5,
  );
  let result = await previewShape("rectangle");
  assert.equal(result.request.selection.shape, "rectangle");
  assert(!result.request.through);
  approx(result.request.depthMm, chosenDepth, 0.11);
  result.request.selection.bbox.forEach((v, i) =>
    approx(v, box[i] / [1000, 700, 1000, 700][i]),
  );
  await test("cut-before").click();
  assert(await apply.isDisabled());
  await test("cut-after").click();
  assert(!(await apply.isDisabled()));
  // Changing selection direction requests real new projection and invalidates prior receipt.
  const frontProjection = frame.projectionId;
  const nextSource = page.waitForResponse(
    (r) =>
      r.url().endsWith("/editor/surface-cut-source") &&
      r.request().postDataJSON().view === "back",
    { timeout: 120000 },
  );
  await test("cut-view-back").click();
  assert(await apply.isDisabled());
  const back = (await receive(nextSource)).data;
  assert.notEqual(back.projectionId, frontProjection);
  await sourceImage.waitFor({ timeout: 120000 });
  assert.equal(
    await sourceImage.getAttribute("href"),
    "data:image/png;base64," + back.imagePng,
  );
  const frontAgain = page.waitForResponse(
    (r) =>
      r.url().endsWith("/editor/surface-cut-source") &&
      r.request().postDataJSON().view === "front",
    { timeout: 120000 },
  );
  await test("cut-view-front").click();
  frame = (await receive(frontAgain)).data;
  assert.equal(frame.projectionId, frontProjection);
  await sourceImage.waitFor({ timeout: 120000 });
  assert.equal(
    await sourceImage.getAttribute("href"),
    "data:image/png;base64," + frame.imagePng,
  );
  // User can go back to edit; changed geometry/shape must immediately disable the stale receipt.
  await test("cut-tool-ellipse").click();
  assert(await apply.isDisabled());
  await test("cut-review-front").click();
  await drag(box);
  await setThrough(true);
  result = await previewShape("ellipse");
  assert.equal(result.request.selection.shape, "ellipse");
  assert(result.request.through);
  approx(result.request.depthMm, frame.depthMaxMm, 0.02);
  result.request.selection.bbox.forEach((v, i) =>
    approx(v, box[i] / [1000, 700, 1000, 700][i]),
  );
  await test("cut-clear").click();
  assert(await apply.isDisabled());
  const squareSize = Math.min(r - l, b - t) * 0.25;
  await drag([box[0], box[1], box[0] + squareSize * 1.2, box[1] + squareSize], {
    shift: true,
  });
  result = await previewShape("circle");
  assert.equal(result.request.selection.shape, "ellipse");
  const circle = result.request.selection.bbox;
  approx((circle[2] - circle[0]) * 1000, (circle[3] - circle[1]) * 700, 4);
  await test("cut-tool-polygon").click();
  assert(await apply.isDisabled());
  const [x0, y0, x1, y1] = box,
    mx = (x0 + x1) / 2,
    my = (y0 + y1) / 2;
  const nodes = [
    [x0, y0],
    [x1, y0],
    [x1, my],
    [mx, my],
    [mx, y1],
    [x0, y1],
  ];
  for (const [x, y] of [
    [x0, y0],
    [x1, y1],
    [x1, y0],
    [x0, y1],
  ])
    await clickPoint(x, y);
  assert(await test("cut-preview").isDisabled());
  assert(
    (await dialog.getByRole("alert").count()) > 0,
    "crossing lasso should visibly reject new segment",
  );
  await test("cut-clear").click();
  for (const [x, y] of nodes) await clickPoint(x, y);
  await test("cut-poly-undo").click();
  await clickPoint(...nodes.at(-1));
  await test("cut-poly-finish").click();
  await setThrough(true);
  result = await previewShape("polygon");
  assert.equal(result.request.selection.shape, "polygon");
  assert.equal(result.request.selection.points.length, 6);
  result.request.selection.points.forEach((point, i) => {
    approx(point[0], nodes[i][0] / 1000);
    approx(point[1], nodes[i][1] / 700);
  });
  const applyPromise = page.waitForResponse(
    (r) => r.url().endsWith("/editor/surface-cut-apply"),
    { timeout: 120000 },
  );
  await apply.click();
  const saved = (await receive(applyPromise)).data;
  assert.equal(saved.id, fixture.asset);
  assert.equal(saved.revision, fixture.revision + 1);
  await page.waitForURL("**/models?*", { timeout: 120000 });
  const openPromise = page.waitForResponse(
    (r) => r.url().endsWith("/editor/open"),
    { timeout: 120000 },
  );
  await page.goto(url);
  const opened = (await receive(openPromise)).data;
  assert.equal(opened.asset.revision, saved.revision);
  assert.deepEqual(new Set(opened.asset.availableViews), new Set(views));
  await page
    .locator('[data-frame-bitmap="composite"]')
    .waitFor({ timeout: 120000 });
  await page.screenshot({
    path: path.join(out, "real-polygon-saved.png"),
    animations: "disabled",
  });
  await page.goto(
    origin +
      "/models?teamId=" +
      encodeURIComponent(fixture.team) +
      "&lang=en-US",
  );
  const card = page
    .locator(".library-result-list li")
    .filter({ hasText: opened.asset.name });
  await card.waitFor({ timeout: 120000 });
  let galleryError;
  const galleryPromises = Promise.all(
    views.map((view) =>
      page.waitForResponse(
        (r) => {
          if (!r.url().endsWith("/asset/preview")) return false;
          const req = r.request().postDataJSON();
          return (
            req.assetId === fixture.asset &&
            req.expectedRevision === saved.revision &&
            req.view === view &&
            req.thumbnail !== true
          );
        },
        { timeout: 60000 },
      ),
    ),
  ).catch((e) => {
    galleryError = e;
    return [];
  });
  await card.locator(".stage-card-media").click();
  await page
    .locator(".asset-six-modal .six-gallery-grid")
    .waitFor({ timeout: 120000 });
  await page.waitForFunction(
    () => {
      const imgs = [
        ...document.querySelectorAll(".asset-six-modal .six-gallery-grid img"),
      ];
      return (
        imgs.length === 7 &&
        imgs.every(
          (i) =>
            i.complete && i.naturalWidth === 512 && i.naturalHeight === 360,
        )
      );
    },
    undefined,
    { timeout: 120000 },
  );
  const galleryResults = await galleryPromises;
  assert.equal(
    galleryResults.length,
    7,
    galleryError?.message || "missing actual gallery responses",
  );
  for (const res of galleryResults) {
    assert.equal(res.status(), 200);
    assert.match(res.headers()["content-type"], /^image\/png/i);
    assert(
      (await res.body())
        .subarray(0, 8)
        .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])),
    );
  }
  await page.screenshot({
    path: path.join(out, "real-seven-views.png"),
    animations: "disabled",
  });
  await Promise.allSettled(pendingDiagnostics);
  assert.deepEqual(violations, []);
  assert.deepEqual(errors, []);
  assert.deepEqual(downloads, []);
  assert(
    !statusDetails.some(
      (r) => r.status >= 400 || (r.code !== undefined && r.code !== 0),
    ),
    JSON.stringify(
      statusDetails.filter(
        (r) => r.status >= 400 || (r.code !== undefined && r.code !== 0),
      ),
    ),
  );
  assert.deepEqual([...origins], [origin]);
  assert(requests.every((r) => r.method === "POST"));
  assert(!requests.some((r) => /derive|download|\/render\//.test(r.path)));
  assert(
    !responses.some(
      (r) =>
        /\.(glb|gltf|urdf|zip)$/i.test(r.path) ||
        /(?:model|application)\/(?:gltf|gltf-binary|octet-stream|zip)/i.test(
          r.type,
        ),
    ),
  );
  writeFileSync(
    path.join(out, "cut-browser-evidence.json"),
    JSON.stringify(
      {
        proof,
        assetRevisionBefore: fixture.revision,
        assetRevisionAfter: saved.revision,
        apiRequests: requests.length,
        sevenNativePNGs: true,
        noDownloads: true,
        sourcePngOnly: true,
        browserErrors: errors.length,
      },
      null,
      2,
    ),
    { flag: "wx" },
  );
  console.log("Independent browser cut QA PASS");
} catch (error) {
  await page
    .screenshot({
      path: path.join(out, "browser-failure.png"),
      animations: "disabled",
    })
    .catch(() => {});
  throw error;
} finally {
  await Promise.allSettled(pendingDiagnostics);
  writeFileSync(
    path.join(out, "browser-network-diagnostics.json"),
    JSON.stringify(statusDetails, null, 2),
    { flag: "wx" },
  );
  await browser.close();
  await new Promise((resolve) => server.httpServer.close(resolve));
}
