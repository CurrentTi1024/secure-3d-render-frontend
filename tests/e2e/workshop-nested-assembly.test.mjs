import {
  fixtureRuntimeLimits,
  fixtureEditorLimits,
} from "./fixtures/media-policy.mjs";
import { framePngFor } from "./fixtures/render-frame.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { createServer } from "vite";

// Mocked browser contract matches the actual API's editor/open response:
// per-component metadata, existing assembly pins, and named linked instances.
const server = await createServer({ server: { host: "127.0.0.1", port: 0 } });
await server.listen();
const browser = await chromium.launch(
  process.env.WORKSHOP_CHROMIUM
    ? { executablePath: process.env.WORKSHOP_CHROMIUM, headless: true }
    : { channel: "chrome", headless: true },
);
const ids = {
  assembly: "00000000-0000-4000-8000-000000000001",
  arm: "00000000-0000-4000-8000-000000000002",
  tool: "00000000-0000-4000-8000-000000000003",
  saved: "00000000-0000-4000-8000-000000000004",
};
const base = {
  dimensionsMm: [100, 200, 300],
  calibrated: true,
  locked: false,
  editable: true,
  revision: 1,
};
const assembly = {
  ...base,
  id: ids.assembly,
  name: "ASSEMBLY-PinnedExample",
  kind: "assembly",
  source: "assembly",
  format: "assembly_json",
  revision: 4,
};
const arm = {
  ...base,
  id: ids.arm,
  name: "Arm",
  kind: "single",
  source: "library",
  format: "urdf",
  revision: 2,
  locked: true,
  links: ["base", "flange"],
  controls: [],
  jointPreset: {},
};
const tool = {
  ...base,
  id: ids.tool,
  name: "Tool",
  kind: "single",
  source: "upload",
  format: "glb",
  revision: 7,
  links: [],
  controls: [],
  jointPreset: {},
};
const originals = [
  {
    id: "original-arm",
    assetId: ids.arm,
    assetRevision: 2,
    name: "Arm A",
    positionMm: [20, 0, 0],
    rotationDeg: [0, 0, 0],
    joints: {},
    parentId: null,
    linkId: null,
    pin: { assemblyId: ids.assembly, instanceId: "original-arm" },
  },
  {
    id: "original-tool",
    assetId: ids.tool,
    assetRevision: 7,
    name: "Tool A",
    positionMm: [0, 0, 20],
    rotationDeg: [0, 0, 90],
    joints: {},
    parentId: "original-arm",
    linkId: "flange",
    pin: { assemblyId: ids.assembly, instanceId: "original-tool" },
  },
];
const png64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAAAAABX3VL4AAAADElEQVR4nGP4zwAEAAUBAQC7GRCuAAAAAElFTkSuQmCC";
let submitted;
function checkScene(instances, count) {
  assert.equal(instances.length, count * 2);
  assert.equal(new Set(instances.map((x) => x.id)).size, count * 2);
  for (let i = 0; i < count; i++) {
    const [a, b] = instances.slice(i * 2, i * 2 + 2);
    assert.notEqual(a.id, originals[0].id);
    assert.notEqual(b.id, originals[1].id);
    assert.equal(a.name, "Arm A");
    assert.equal(b.name, "Tool A");
    assert.equal(a.assetId, ids.arm);
    assert.equal(b.assetId, ids.tool);
    assert.equal(a.assetRevision, 2);
    assert.equal(b.assetRevision, 7);
    assert.deepEqual(a.pin, originals[0].pin);
    assert.deepEqual(b.pin, originals[1].pin);
    assert.equal(b.parentId, a.id);
    assert.equal(b.linkId, "flange");
    assert.deepEqual(a.positionMm, originals[0].positionMm);
    assert.deepEqual(b.rotationDeg, originals[1].rotationDeg);
  }
}
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 980 },
  });
  const issues = [];
  page.on("pageerror", (e) => issues.push(e.message));
  await page.route("**/api/**", async (route) => {
    const req = route.request(),
      path = new URL(req.url()).pathname,
      payload = req.postDataJSON();
    assert.equal(req.method(), "POST");
    assert(
      path.startsWith("/api/workbench/v1/") ||
        path.startsWith("/api/image2cad/v1/"),
    );
    const ok = (data) =>
      route.fulfill({ json: { code: 0, message: "OK", data } });
    if (path.endsWith("access/context"))
      return ok({
        runtimeLimits: fixtureRuntimeLimits,
        editorLimits: fixtureEditorLimits,
        actorNt: "T01",
        workspaces: [
          {
            teamId: "team",
            teamName: "Team",
            role: { canRead: true, canEdit: true, canSubmitRegistration: true },
          },
        ],
        activeTeamId: "team",
        permissions: {
          canRead: true,
          canEdit: true,
          canSubmitRegistration: true,
        },
        libraryAdmin: false,
      });
    if (path.endsWith("asset/list"))
      return ok({
        items: payload.scope === "assembly" ? [assembly] : [],
        total: payload.scope === "assembly" ? 1 : 0,
      });
    if (path.endsWith("asset/preview"))
      return route.fulfill({
        contentType: "image/png",
        body: Buffer.from(png64, "base64"),
      });
    if (path.endsWith("editor/open")) {
      assert.equal(payload.assetId, ids.assembly);
      return ok({
        asset: assembly,
        scene: { schemaVersion: 1, instances: originals },
        sources: [
          { ...arm, name: "Arm A" },
          { ...tool, name: "Tool A" },
        ],
        editable: true,
      });
    }
    if (path.endsWith("editor/frame")) {
      checkScene(payload.scene.instances, payload.scene.instances.length / 2);
      return ok({
        frameSeq: payload.frameSeq,
        imageBase64: framePngFor(payload.viewport),
        view: payload.view,
        originalTriangles: 10,
        renderedTriangles: 10,
        approximate: false,
        spanMm: 500,
        centerMm: [0, 0, 0],
        azimuth: 45,
        elevation: 30,
      });
    }
    if (path.endsWith("editor/save")) {
      checkScene(payload.scene.instances, 2);
      submitted = payload;
      return ok({ id: ids.saved, revision: 0 });
    }
    return route.fulfill({ status: 404, body: "Unexpected API " + path });
  });
  await page.goto(server.resolvedUrls.local[0] + "editor/new");
  const source = page
    .locator(".stage-source-list button")
    .filter({ hasText: assembly.name });
  for (const count of [1, 2]) {
    await source.click();
    const response = page.waitForResponse(
      (r) =>
        r.url().endsWith("/api/workbench/v1/editor/frame") &&
        r.request().postDataJSON().scene.instances.length === count * 2,
    );
    await page.getByRole("button", { name: "加入到場景", exact: true }).click();
    assert((await response).ok());
    await page.locator(".stage-assembly-canvas[aria-busy=false]").waitFor();
    assert.equal(
      await page.locator(".stage-scene-instance").count(),
      count * 2,
    );
  }
  await page.locator(".stage-editor-footer input").fill("Nested twice");
  await page.locator(".stage-editor-footer button").last().click();
  await page.waitForURL(/\/models\/assemblies$/);
  assert(submitted);
  assert.deepEqual(issues, []);
  console.log(
    "PASS synthetic Chromium: real API-shaped assembly pins, repeated expansion, preserved names and revisions, remapped parents, canonical save.",
  );
} finally {
  await browser.close();
  await server.close();
}
