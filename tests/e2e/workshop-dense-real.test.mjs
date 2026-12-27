import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { createServer } from "vite";

// Actual local Vite / API / PG / MinIO / Render integration. Synthetic assets only.
if (
  process.env.WORKSHOP_V23_BROWSER_FIXTURE !== "1" ||
  !process.env.WORKSHOP_V23_BROWSER_TOKEN
)
  throw Error(
    "Explicit disposable browser fixture and synthetic token required.",
  );
const apiPort = Number(process.env.WORKSHOP_API_PORT || 58624);
const webPort = Number(process.env.WORKSHOP_V23_BROWSER_PORT || 58625);
assert(Number.isInteger(apiPort) && Number.isInteger(webPort));
process.env.WORKSHOP_API_PORT = String(apiPort);
const server = await createServer({
  server: { host: "127.0.0.1", port: webPort, strictPort: true },
});
await server.listen();
const browser = await chromium.launch(
  process.env.WORKSHOP_CHROMIUM
    ? { executablePath: process.env.WORKSHOP_CHROMIUM, headless: true }
    : { channel: "chrome", headless: true },
);

function denseGrid(n) {
  const vertices = (n + 1) ** 2,
    triangles = 2 * n * n;
  const positionSize = vertices * 12,
    indicesSize = triangles * 12;
  const bin = Buffer.alloc(positionSize + indicesSize);
  const min = [Infinity, Infinity, Infinity],
    max = [-Infinity, -Infinity, -Infinity];
  for (let y = 0; y <= n; y++)
    for (let x = 0; x <= n; x++) {
      const u = x / n,
        v = y / n;
      const point = [
        (u - 0.5) * 0.5,
        (v - 0.5) * 0.5,
        0.04 * Math.sin(u * 8 * Math.PI) * Math.cos(v * 8 * Math.PI),
      ];
      const vertex = y * (n + 1) + x;
      for (let k = 0; k < 3; k++) {
        const q = Math.fround(point[k]);
        bin.writeFloatLE(q, vertex * 12 + k * 4);
        min[k] = Math.min(min[k], q);
        max[k] = Math.max(max[k], q);
      }
    }
  let at = positionSize;
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const a = y * (n + 1) + x,
        b = a + 1,
        c = a + n + 1,
        d = c + 1;
      for (const index of [a, b, d, a, d, c]) {
        bin.writeUInt32LE(index, at);
        at += 4;
      }
    }
  const gltf = {
    asset: { version: "2.0" },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [
      {
        primitives: [{ attributes: { POSITION: 0 }, indices: 1, material: 0 }],
      },
    ],
    materials: [
      {
        doubleSided: true,
        pbrMetallicRoughness: {
          baseColorFactor: [0.26, 0.52, 0.8, 1],
          metallicFactor: 0,
          roughnessFactor: 0.8,
        },
      },
    ],
    buffers: [{ byteLength: bin.length }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: positionSize, target: 34962 },
      {
        buffer: 0,
        byteOffset: positionSize,
        byteLength: indicesSize,
        target: 34963,
      },
    ],
    accessors: [
      {
        bufferView: 0,
        componentType: 5126,
        count: vertices,
        type: "VEC3",
        min,
        max,
      },
      {
        bufferView: 1,
        componentType: 5125,
        count: triangles * 3,
        type: "SCALAR",
        min: [0],
        max: [vertices - 1],
      },
    ],
  };
  const raw = Buffer.from(JSON.stringify(gltf)),
    json = Buffer.concat([raw, Buffer.alloc((4 - (raw.length % 4)) % 4, 32)]);
  const head = Buffer.alloc(12);
  head.write("glTF");
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(12 + 8 + json.length + 8 + bin.length, 8);
  function chunk(data, type) {
    const h = Buffer.alloc(8);
    h.writeUInt32LE(data.length);
    h.writeUInt32LE(type, 4);
    return Buffer.concat([h, data]);
  }
  return {
    buffer: Buffer.concat([
      head,
      chunk(json, 0x4e4f534a),
      chunk(bin, 0x004e4942),
    ]),
    triangles,
  };
}
async function success(page, response, label) {
  const path = new URL(response.url()).pathname;
  // Chromium evicts request/response bodies for uploads >20 MiB from its
  // DevTools cache. Read the actual XHR receipt captured in-page instead.
  await page.waitForFunction(
    (path) => window.__denseReceipts.some((x) => x.path === path),
    path,
  );
  const receipt = await page.evaluate((path) => {
    const i = window.__denseReceipts.findIndex((x) => x.path === path);
    return window.__denseReceipts.splice(i, 1)[0];
  }, path);
  assert(
    response.ok() && receipt.status === 200,
    label +
      " HTTP " +
      response.status() +
      " " +
      JSON.stringify(receipt.body).slice(0, 400),
  );
  const body = receipt.body;
  assert.equal(
    body.code,
    0,
    label + " business response: " + JSON.stringify(body).slice(0, 400),
  );
  return body.data;
}

try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 960 },
  });
  await page.route("**/api/**", async (route) =>
    route.continue({
      headers: {
        ...(await route.request().allHeaders()),
        authorization: "Bearer " + process.env.WORKSHOP_V23_BROWSER_TOKEN,
      },
    }),
  );
  await page.addInitScript(() => {
    window.__denseReceipts = [];
    const open = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function (method, url, ...rest) {
      const path = new URL(url, location.href).pathname;
      if (
        path.startsWith("/api/robotic-3d-workbench/v1/") ||
        path.startsWith("/api/image2cad/v1/")
      )
        this.addEventListener(
          "loadend",
          () => {
            try {
              const body =
                this.responseType === "json"
                  ? this.response
                  : JSON.parse(this.responseText);
              if (body?.data?.imageBase64) delete body.data.imageBase64;
              if (body?.data?.layerBase64) delete body.data.layerBase64;
              if (body?.data?.backgroundBase64)
                delete body.data.backgroundBase64;
              window.__denseReceipts.push({ path, status: this.status, body });
              if (window.__denseReceipts.length > 50)
                window.__denseReceipts.shift();
            } catch {}
          },
          { once: true },
        );
      return open.call(this, method, url, ...rest);
    };
  });
  const errors = [],
    calls = [],
    timings = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("request", (req) => {
    if (req.url().endsWith("/api/robotic-3d-workbench/v1/editor/frame"))
      console.log("FRAME request", req.postDataJSON().scene.instances.length);
    const path = new URL(req.url()).pathname;
    if (path.startsWith("/api/")) calls.push({ method: req.method(), path });
  });
  const origin = server.resolvedUrls.local[0];
  let unique = "Dense-" + Date.now();
  let totalTriangles = 0;
  const assets = [];
  if (process.env.WORKSHOP_DENSE_REUSE === "1") {
    await page.goto(origin + "models");
    await page
      .locator(".library-result-list li")
      .first()
      .waitFor({ timeout: 30000 });
    const names = await page
      .locator(".library-result-list li strong")
      .allTextContents();
    const candidates = names
      .filter((x) => /^SINGLE-Dense-\d+-0$/.test(x))
      .map((x) => x.slice(7, -2))
      .sort()
      .reverse();
    unique = candidates.find((x) => names.includes("SINGLE-" + x + "-1"));
    assert(
      unique,
      "No complete synthetic dense pair from prior actual browser upload",
    );
    for (const i of [0, 1]) assets.push({ name: "SINGLE-" + unique + "-" + i });
    totalTriangles = 2288200;
    console.log("Reusing successfully imported prior synthetic pair", unique);
  } else
    for (const [i, n] of [
      [0, 800],
      [1, 710],
    ]) {
      const fixture = denseGrid(n);
      assert(fixture.buffer.length < 32 * 1024 * 1024);
      totalTriangles += fixture.triangles;
      const name = unique + "-" + i;
      await page.goto(origin + "models");
      await page
        .getByRole("button", { name: "匯入模型", exact: true })
        .click({ timeout: 15000 });
      await page.locator(".model-import-modal input[type=file]").setInputFiles({
        name: "grid-" + i + ".glb",
        mimeType: "model/gltf-binary",
        buffer: fixture.buffer,
      });
      await page
        .locator(".model-import-modal .model-name-control input")
        .fill(name);
      const response = page.waitForResponse(
        (r) => r.url().endsWith("/api/robotic-3d-workbench/v1/asset/import"),
        { timeout: 245000 },
      );
      const start = Date.now();
      await page
        .locator(".model-import-modal form button[type=submit]")
        .click();
      const data = await success(page, await response, "dense upload " + i);
      timings.push({
        operation: "upload",
        triangles: fixture.triangles,
        bytes: fixture.buffer.length,
        ms: Date.now() - start,
      });
      await page
        .locator(".library-result-list li")
        .filter({ hasText: "SINGLE-" + name })
        .waitFor({ timeout: 90000 });
      assets.push({ name: "SINGLE-" + name, id: data.id ?? data.assetId });
      console.log("Upload success", i, timings.at(-1), assets.at(-1));
    }
  assert(totalTriangles > 1500000);
  await page.goto(origin + "editor/new");
  let combined;
  for (const [i, asset] of assets.entries()) {
    await page
      .locator(".stage-source-list button")
      .filter({ hasText: asset.name })
      .click({ timeout: 30000 });
    await page.locator(".stage-source-preview").waitFor();
    const start = Date.now();
    let frameMs = 0;
    console.log("Add source", i, asset.name);
    const framePromise = page
      .waitForResponse(
        (r) => {
          if (!r.url().endsWith("/api/robotic-3d-workbench/v1/editor/frame"))
            return false;
          return r.request().postDataJSON().scene.instances.length === i + 1;
        },
        { timeout: 60000 },
      )
      .then((response) => {
        frameMs = Date.now() - start;
        return response;
      });
    await page.getByRole("button", { name: "加入到場景", exact: true }).click();
    const wait = page.locator(".stage-render-wait");
    const visible = await wait.waitFor({ timeout: 5000 }).then(
      () => true,
      () => false,
    );
    const frame = await framePromise;
    const data = await success(page, frame, "dense frame " + i);
    console.log(
      "Frame response",
      i,
      data.approximate,
      data.originalTriangles,
      data.renderedTriangles,
    );
    const ms = frameMs;
    if (ms > 5000) assert(visible, "Cold frame needs visible loading feedback");
    timings.push({
      operation: "frame",
      instances: i + 1,
      ms,
      approximate: data.approximate,
      originalTriangles: data.originalTriangles,
      renderedTriangles: data.renderedTriangles,
    });
    await page
      .locator(".stage-assembly-canvas img[data-frame-bitmap=composite]")
      .waitFor({ timeout: 30000 });
    await page.locator(".stage-assembly-canvas[aria-busy=false]").waitFor();
    if (i === 1) combined = { data, request: frame.request().postDataJSON() };
  }
  assert.equal(combined.data.approximate, true);
  assert.equal(combined.data.originalTriangles, totalTriangles);
  assert(
    combined.data.renderedTriangles > 0 &&
      combined.data.renderedTriangles <= 1500000,
  );
  await page.locator(".stage-approximate").waitFor();
  assert.match(
    await page.locator(".stage-approximate").innerText(),
    /無法精確量測/,
  );
  assert(
    await page.getByRole("button", { name: "量測", exact: true }).isDisabled(),
  );
  await page.locator(".stage-editor-footer input").fill(unique + "-assembly");
  const savePromise = page.waitForResponse(
    (r) => r.url().endsWith("/api/robotic-3d-workbench/v1/editor/save"),
    { timeout: 245000 },
  );
  const start = Date.now();
  await page.locator(".stage-editor-footer button").last().click();
  const result = await success(page, await savePromise, "dense assembly save");
  timings.push({ operation: "save", ms: Date.now() - start });
  await page.waitForURL(/\/models\/assemblies$/, { timeout: 120000 });
  const card = page
    .locator(".library-result-list li")
    .filter({ hasText: "ASSEMBLY-" + unique + "-assembly" });
  await card.waitFor({ timeout: 60000 });
  assert.match(await card.innerText(), /已簡化互動顯示/);
  const openPromise = page.waitForResponse(
    (r) => r.url().endsWith("/api/robotic-3d-workbench/v1/editor/open"),
    { timeout: 60000 },
  );
  await card.getByRole("button", { name: "編輯", exact: true }).click();
  const opened = await success(
    page,
    await openPromise,
    "dense assembly reopen",
  );
  assert.equal(opened.asset.id, result.id);
  assert.deepEqual(
    opened.scene.instances.map((x) => [x.assetId, x.assetRevision]),
    combined.request.scene.instances.map((x) => [x.assetId, x.assetRevision]),
  );
  assert(
    opened.scene.instances.every((x) => x.pin?.assemblyId === result.id),
    "assembly must reopen from pinned originals",
  );
  await page.locator(".stage-approximate").waitFor({ timeout: 60000 });
  assert(
    await page.getByRole("button", { name: "量測", exact: true }).isDisabled(),
  );
  assert.deepEqual(errors, []);
  assert(
    calls.every(
      (c) =>
        c.method === "POST" &&
        (c.path.startsWith("/api/robotic-3d-workbench/v1/") ||
          c.path.startsWith("/api/image2cad/v1/")),
    ),
  );
  console.log(
    JSON.stringify(
      {
        totalTriangles,
        timings,
        loadedPinnedSources: opened.scene.instances.length,
      },
      null,
      2,
    ),
  );
  console.log(
    "PASS: real dense GLB upload, display-only proxy, exact measurement guard, saved/reopened pinned originals; synthetic identity.",
  );
} catch (error) {
  for (const page of browser.contexts().flatMap((c) => c.pages())) {
    console.error(
      "Dense diagnostic",
      await page
        .evaluate(() => ({
          url: location.href,
          body: document.body.innerText.slice(-3000),
          receipts: window.__denseReceipts?.map((x) => ({
            path: x.path,
            status: x.status,
            code: x.body?.code,
            message: x.body?.message,
          })),
        }))
        .catch(() => null),
    );
  }
  throw error;
} finally {
  await browser.close();
  await server.close();
}
