import {
  fixtureRuntimeLimits,
  fixtureEditorLimits,
} from "./fixtures/media-policy.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { createServer } from "vite";
import { framePng, framePngFor } from "./fixtures/render-frame.mjs";

const server = await createServer({ server: { host: "127.0.0.1", port: 0 } });
await server.listen();
const browser = await chromium.launch(
  process.env.WORKSHOP_CHROMIUM
    ? { executablePath: process.env.WORKSHOP_CHROMIUM, headless: true }
    : { channel: "chrome", headless: true },
);
const assetId = "22222222-1234-1234-1234-123456789abc";
const model = {
  id: assetId,
  kind: "single",
  source: "ai",
  name: "SINGLE-Cabinet",
  format: "glb",
  revision: 1,
  dimensionsMm: [200, 100, 80],
  locked: false,
  editable: true,
  calibrated: true,
  availableViews: ["front", "back", "left", "right", "top", "bottom", "iso"],
};
const hold = () => {
  let resolve;
  const promise = new Promise((r) => (resolve = r));
  return { promise, resolve };
};
async function entered(gate, label) {
  let timer;
  try {
    await Promise.race([
      gate.promise,
      new Promise((_, reject) => {
        timer = setTimeout(
          () => reject(Error(label + " did not start")),
          10000,
        );
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}
try {
  for (const scenario of [
    "save-during-capability",
    "preview-during-capability",
    "rapid-resize-during-capability",
  ]) {
    const p = await browser.newPage({ viewport: { width: 1440, height: 980 } });
    let active = 0,
      frames = 0,
      saves = 0;
    const overlap = [],
      errors = [],
      events = [];
    let savePayload;
    const capability = hold(),
      capStarted = hold(),
      frameGate = hold(),
      frameStarted = hold();
    p.on("pageerror", (e) => errors.push(e.message));
    await p.route("**/api/**", async (route) => {
      const req = route.request(),
        routePath = new URL(req.url()).pathname,
        body = req.postDataJSON();
      const ok = (data) =>
        route.fulfill({ json: { code: 0, message: "OK", data } });
      if (routePath.endsWith("access/context"))
        return ok({
          runtimeLimits: fixtureRuntimeLimits,
          editorLimits: fixtureEditorLimits,
          actorNt: "fixture",
          isAdmin: false,
          workspaces: [
            {
              teamId: "team",
              teamName: "Test",
              role: {
                canRead: true,
                canEdit: true,
                canSubmitRegistration: true,
              },
            },
          ],
          activeTeamId: "team",
          permissions: {
            canRead: true,
            canEdit: true,
            canSubmitRegistration: true,
          },
          libraryAdmin: false,
          features: { surfaceCut: true },
        });
      if (routePath.endsWith("asset/list"))
        return ok({
          items: body.scope === "single" ? [model] : [],
          total: body.scope === "single" ? 1 : 0,
        });
      if (routePath.endsWith("editor/open"))
        return ok({
          asset: model,
          editable: true,
          scene: {
            schemaVersion: 1,
            instances: [
              {
                id: "instance",
                assetId,
                assetRevision: 1,
                name: model.name,
                positionMm: [0, 0, 0],
                rotationDeg: [0, 0, 0],
                joints: {},
              },
            ],
          },
          sources: [model],
        });
      if (routePath.endsWith("job/list"))
        return ok({
          items: [],
          total: 0,
          summary: {
            uploading: 0,
            upload_failed: 0,
            queued: 0,
            running: 0,
            pending_review: 0,
            saved: 0,
            discarded: 0,
            failed: 0,
          },
        });
      if (routePath.endsWith("asset/preview"))
        return route.fulfill({
          contentType: "image/png",
          body: Buffer.from(framePng, "base64"),
        });
      const native = async (kind, fn) => {
        if (active) overlap.push(kind);
        active++;
        events.push(kind + "-start");
        try {
          return await fn();
        } finally {
          active--;
          events.push(kind + "-end");
        }
      };
      if (routePath.endsWith("editor/frame"))
        return native("frame", async () => {
          frames++;
          if (frames > 1 && scenario === "rapid-resize-during-capability") {
            frameStarted.resolve();
            await frameGate.promise;
          }
          return ok({
            frameSeq: body.frameSeq,
            view: body.view,
            approximate: false,
            originalTriangles: 312,
            renderedTriangles: 312,
            imageBase64: framePngFor(body.viewport),
            spanMm: 500,
            centerMm: [0, 0, 0],
            azimuth: 45,
            elevation: 30,
            selected: body.selected,
          });
        });
      if (routePath.endsWith("surface-cut-capability"))
        return native("capability", async () => {
          capStarted.resolve();
          await capability.promise;
          return ok({
            enabled: true,
            boundsMinM: [-0.1, -0.05, -0.04],
            boundsMaxM: [0.1, 0.05, 0.04],
          });
        });
      if (routePath.endsWith("editor/save"))
        return native("save", async () => {
          saves++;
          savePayload = body;
          return ok({ id: assetId, revision: 2 });
        });
      return route.fulfill({ status: 404, body: "Unexpected " + routePath });
    });
    try {
      await p.goto(server.resolvedUrls.local[0] + "editor/models/" + assetId);
      await p
        .locator(
          ".stage-assembly-canvas[aria-busy=false] [data-frame-bitmap=composite]",
        )
        .waitFor();
      await entered(capStarted, "capability");
      const save = p.locator(".stage-editor-footer button").last();
      if (scenario === "preview-during-capability") {
        // Preview-seven has the same native admission constraints as save.
        await p.locator(".stage-preview-action").click();
        await p.waitForTimeout(200);
        assert.equal(frames, 1);
        assert.equal(active, 1);
        capability.resolve();
        await p.locator("dialog.asset-six-modal").waitFor();
        assert.equal(frames, 8);
        assert.deepEqual(overlap, []);
        assert.equal(saves, 0);
        assert.deepEqual(errors, []);
        console.log("PASS", scenario, events.join(" → "));
        continue;
      }
      if (scenario === "save-during-capability") {
        // User clicks Save while the optional background capability probe is busy.
        await save.click();
        await p.waitForTimeout(200);
        assert.equal(saves, 0);
        assert(await save.isDisabled(), "Save locks while native lane drains");
        assert.equal(active, 1);
        capability.resolve();
      } else {
        const dim = p.locator(".stage-dimension-panel .axes input").first();
        await dim.fill("145");
        await dim.press("Tab");
        await p.waitForTimeout(180);
        await dim.fill("150");
        await dim.press("Tab");
        await p.waitForTimeout(180);
        assert.equal(
          frames,
          1,
          "No native frame while capability occupies the slot",
        );
        assert(await save.isDisabled(), "New frame must complete before save");
        capability.resolve();
        await entered(frameStarted, "latest frame");
        assert.equal(frames, 2, "Superseded frame coalesces to latest");
        assert(await save.isDisabled());
        frameGate.resolve();
        await p.waitForFunction(
          () =>
            document
              .querySelector(".stage-editor-footer button:last-child")
              ?.matches(':not(:disabled, [aria-disabled="true"])') === true,
        );
        await save.click();
      }
      await p.waitForURL(/\/models(?:\?|$)/u);
      assert.equal(saves, 1);
      assert.deepEqual(
        overlap,
        [],
        "Native work must never overlap its own editor capability or save: " +
          events.join(","),
      );
      assert.deepEqual(errors, []);
      assert.equal(savePayload.kind, "single");
      if (scenario === "rapid-resize-during-capability")
        assert.equal(savePayload.scene.instances[0].dimensionsMm[0], 150);
      console.log("PASS", scenario, events.join(" → "));
    } finally {
      capability.resolve();
      frameGate.resolve();
      await p.close();
    }
  }
} finally {
  await browser.close();
  await server.close();
}
