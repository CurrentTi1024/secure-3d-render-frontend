import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { createServer } from "vite";
// Requires parent's explicitly disposable loopback API fixture (PG/MinIO/VTK, synthetic identity).
if (
  process.env.WORKSHOP_V23_BROWSER_FIXTURE !== "1" ||
  !process.env.WORKSHOP_V23_BROWSER_TOKEN
)
  throw Error(
    "Explicit disposable browser fixture and synthetic token required.",
  );
const apiPort = Number(process.env.WORKSHOP_API_PORT || 58624),
  webPort = Number(process.env.WORKSHOP_V23_BROWSER_PORT || 58625);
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
function cube() {
  const positions = [
    -0.1, -0.05, -0.04, 0.1, -0.05, -0.04, 0.1, 0.05, -0.04, -0.1, 0.05, -0.04,
    -0.1, -0.05, 0.04, 0.1, -0.05, 0.04, 0.1, 0.05, 0.04, -0.1, 0.05, 0.04,
  ];
  const indices = [
    0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2,
    3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7,
  ];
  const bin = Buffer.alloc(positions.length * 4 + indices.length * 2);
  positions.forEach((n, i) => bin.writeFloatLE(n, i * 4));
  indices.forEach((n, i) => bin.writeUInt16LE(n, positions.length * 4 + i * 2));
  const gltf = {
    asset: { version: "2.0" },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }],
    buffers: [{ byteLength: bin.length }],
    bufferViews: [
      {
        buffer: 0,
        byteOffset: 0,
        byteLength: positions.length * 4,
        target: 34962,
      },
      {
        buffer: 0,
        byteOffset: positions.length * 4,
        byteLength: indices.length * 2,
        target: 34963,
      },
    ],
    accessors: [
      {
        bufferView: 0,
        componentType: 5126,
        count: 8,
        type: "VEC3",
        min: [-0.1, -0.05, -0.04],
        max: [0.1, 0.05, 0.04],
      },
      {
        bufferView: 1,
        componentType: 5123,
        count: indices.length,
        type: "SCALAR",
        min: [0],
        max: [7],
      },
    ],
  };
  const raw = Buffer.from(JSON.stringify(gltf));
  const json = Buffer.concat([
    raw,
    Buffer.alloc((4 - (raw.length % 4)) % 4, 32),
  ]);
  const head = Buffer.alloc(12);
  head.write("glTF");
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(12 + 8 + json.length + 8 + bin.length, 8);
  const chunk = (data, type) => {
    const h = Buffer.alloc(8);
    h.writeUInt32LE(data.length);
    h.writeUInt32LE(type, 4);
    return Buffer.concat([h, data]);
  };
  return Buffer.concat([head, chunk(json, 0x4e4f534a), chunk(bin, 0x004e4942)]);
}
try {
  const page = await browser.newPage();
  await page.route("**/api/**", async (route) =>
    route.continue({
      headers: {
        ...(await route.request().allHeaders()),
        authorization: "Bearer " + process.env.WORKSHOP_V23_BROWSER_TOKEN,
      },
    }),
  );
  const calls = [],
    errors = [],
    pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  page.on("request", (request) => {
    if (new URL(request.url()).pathname.startsWith("/api/")) {
      calls.push({
        path: new URL(request.url()).pathname,
        method: request.method(),
        body: request.postData(),
      });
    }
  });
  page.on("response", async (response) => {
    if (
      new URL(response.url()).pathname.startsWith("/api/") &&
      response.headers()["content-type"]?.includes("application/json")
    ) {
      try {
        const body = await response.json();
        if (body.code !== 0)
          errors.push({ path: new URL(response.url()).pathname, body });
      } catch {}
    }
  });
  const origin = server.resolvedUrls.local[0],
    unique = "Browser-" + Date.now();
  await page.goto(origin + "models");
  await page
    .getByRole("button", { name: "匯入模型", exact: true })
    .click({ timeout: 15000 });
  await page.locator(".model-import-modal input[type=file]").setInputFiles({
    name: "cube.glb",
    mimeType: "model/gltf-binary",
    buffer: cube(),
  });
  await page
    .locator(".model-import-modal .model-name-control input")
    .fill(unique);
  await page.locator(".model-import-modal form button[type=submit]").click();
  const card = page
    .locator(".library-result-list li")
    .filter({ hasText: "SINGLE-" + unique });
  await card.waitFor({ timeout: 120000 });
  await card.getByRole("button", { name: "檢視", exact: true }).click();
  await page
    .locator(".asset-six-modal img")
    .first()
    .waitFor({ timeout: 60000 });
  await page.locator(".asset-six-modal button").first().click();
  await card.getByRole("button", { name: "編輯", exact: true }).click();
  await page.waitForURL(/\/editor\/models\//);
  await page
    .locator(".stage-assembly-canvas img[data-frame-bitmap=composite]")
    .first()
    .waitFor({ timeout: 60000 });
  // Calibration uses camera-only navigation; dragging must not persist a
  // world transform, which is valid only for assembly instances.
  const canvas = page.locator(".stage-assembly-canvas");
  const beforeOrbit = await canvas.getAttribute("data-frame");
  const bitmap = await canvas
    .locator('[data-frame-bitmap="composite"]')
    .boundingBox();
  assert(bitmap);
  await page.mouse.move(
    bitmap.x + bitmap.width / 2,
    bitmap.y + bitmap.height / 2,
  );
  await page.mouse.down();
  await page.mouse.move(
    bitmap.x + bitmap.width / 2 + 45,
    bitmap.y + bitmap.height / 2 + 16,
    { steps: 5 },
  );
  await page.mouse.up();
  await page.waitForFunction(
    (before) =>
      document
        .querySelector(".stage-assembly-canvas")
        .getAttribute("data-frame") !== before,
    beforeOrbit,
    { timeout: 60000 },
  );
  await canvas.locator('[data-frame-bitmap="composite"]').waitFor();
  const dimension = page.locator(".stage-assembly-editor .axes input").first();
  await dimension.fill("150");
  await dimension.press("Tab");
  await page.waitForTimeout(500);
  const saveResponse = page.waitForResponse((r) =>
    r.url().endsWith("/api/robotic-3d-workbench/v1/editor/save"),
  );
  await page.locator(".stage-editor-footer button").last().click();
  const savedResponse = await saveResponse;
  const singleSave = JSON.parse(savedResponse.request().postData());
  assert.equal(singleSave.kind, "single");
  assert.deepEqual(singleSave.scene.instances[0].positionMm, [0, 0, 0]);
  assert.deepEqual(singleSave.scene.instances[0].rotationDeg, [0, 0, 0]);
  assert.equal(singleSave.scene.instances[0].dimensionsMm[0], 150);

  assert(
    savedResponse.ok(),
    "editor/save: " +
      savedResponse.status() +
      " " +
      (await savedResponse.text()),
  );
  await page.waitForURL(/\/models$/, { timeout: 120000 });
  await page.goto(origin + "editor/new");
  const sourceButton = page
    .locator(".stage-assembly-editor aside button")
    .filter({ hasText: "SINGLE-" + unique })
    .first();
  await sourceButton.click({ timeout: 30000 });
  await page.getByRole("button", { name: "加入到場景", exact: true }).click();
  await page
    .locator(".stage-assembly-canvas img[data-frame-bitmap=composite]")
    .first()
    .waitFor({ timeout: 60000 });
  await page.locator(".stage-editor-footer input").fill(unique + "-scene");
  await page.locator(".stage-editor-footer button").last().click();
  await page.waitForURL(/\/models\/assemblies$/, { timeout: 120000 });
  const saved = page
    .locator(".library-result-list li")
    .filter({ hasText: "ASSEMBLY-" + unique + "-scene" });
  await saved.waitFor({ timeout: 60000 });
  await saved.getByRole("button", { name: "編輯", exact: true }).click();
  await page.waitForURL(/\/editor\/assemblies\//);
  await page
    .locator(".stage-assembly-canvas img[data-frame-bitmap=composite]")
    .first()
    .waitFor({ timeout: 60000 });
  // Native URDF primitives exercise the real loader, plus radian -> degree UI.
  const urdf = Buffer.from(`<?xml version="1.0"?>
  <robot name="browser_rig">
    <link name="base"><visual><geometry><box size="0.1 0.1 0.1"/></geometry></visual></link>
    <link name="arm"><visual><origin xyz="0.1 0 0"/><geometry><box size="0.2 0.03 0.03"/></geometry></visual></link>
    <joint name="hinge" type="revolute"><parent link="base"/><child link="arm"/><origin xyz="0 0 0.05"/><axis xyz="0 0 1"/><limit lower="-1.57" upper="1.57" effort="10" velocity="1"/></joint>
  </robot>`);
  await page.goto(origin + "models");
  await page
    .getByRole("button", { name: "匯入模型", exact: true })
    .click({ timeout: 15000 });
  await page.locator(".model-import-modal input[type=file]").setInputFiles({
    name: "browser-rig.urdf",
    mimeType: "application/xml",
    buffer: urdf,
  });
  await page
    .locator(".model-import-modal .model-name-control input")
    .fill(unique + "-rig");
  await page.locator(".model-import-modal form button[type=submit]").click();
  const rig = page
    .locator(".library-result-list li")
    .filter({ hasText: "SINGLE-" + unique + "-rig" });
  await rig.waitFor({ timeout: 120000 });
  await rig.getByRole("button", { name: "編輯", exact: true }).click();
  await page.waitForURL(/\/editor\/models\//);
  await page
    .locator(".stage-assembly-canvas img[data-frame-bitmap=composite]")
    .first()
    .waitFor({ timeout: 60000 });
  const slider = page.getByRole("slider", { name: "hinge" });
  await slider.waitFor({ timeout: 30000 });
  const frame = page.waitForRequest(
    (req) => {
      if (!req.url().endsWith("/api/robotic-3d-workbench/v1/editor/frame"))
        return false;
      return req
        .postDataJSON()
        .scene.instances.some((row) => row.joints?.hinge > 0.1);
    },
    { timeout: 60000 },
  );
  await slider.focus();
  await slider.press("End");
  const jointRequest = await frame;
  const jointResponse = await jointRequest.response();
  assert(
    jointResponse && jointResponse.ok(),
    "joint frame must finish before save",
  );
  assert.match(await slider.getAttribute("aria-valuetext"), /°$/);
  const urdfSave = page.waitForResponse((r) =>
    r.url().endsWith("/api/robotic-3d-workbench/v1/editor/save"),
  );
  await page.locator(".stage-editor-footer button").last().click();
  const urdfSaved = await urdfSave;
  assert(
    urdfSaved.ok(),
    "URDF editor/save: " + urdfSaved.status() + " " + (await urdfSaved.text()),
  );
  await page.waitForURL(/\/models$/, { timeout: 120000 });
  await rig.getByRole("button", { name: "編輯", exact: true }).click();
  await page.waitForURL(/\/editor\/models\//);
  const reopenedJoint = page.getByRole("slider", { name: "hinge" });
  await reopenedJoint.waitFor({ timeout: 30000 });
  assert(
    Number(await reopenedJoint.inputValue()) > 0.1,
    "joint preset persisted across overwrite and reopen",
  );
  assert.deepEqual(pageErrors, []);
  assert(
    calls.every(
      (x) =>
        x.method === "POST" &&
        (x.path.startsWith("/api/robotic-3d-workbench/v1/") ||
          x.path.startsWith("/api/image2cad/v1/")),
    ),
  );
  for (const name of [
    "asset/import",
    "asset/preview",
    "editor/open",
    "editor/frame",
    "editor/save",
  ]) {
    assert(
      calls.some((x) => x.path === `/api/robotic-3d-workbench/v1/${name}`),
    );
  }
  assert.deepEqual(errors, []);
  console.log(
    "PASS: real Windows Chromium -> Vite -> API -> disposable PG/MinIO/VTK: GLB import+protected preview, model open+calibration overwrite, assembly create+open, native URDF joint edit+overwrite+reopen. Official identity synthetic, AI not exercised.",
  );
} catch (error) {
  console.error(error);
  throw error;
} finally {
  await browser.close();
  await server.close();
}
