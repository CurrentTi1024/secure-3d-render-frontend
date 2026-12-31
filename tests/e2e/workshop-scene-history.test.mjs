import {
  fixtureRuntimeLimits,
  fixtureEditorLimits,
} from "./fixtures/media-policy.mjs";
import { framePngFor } from "./fixtures/render-frame.mjs";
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
const png =
  "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAAAAABX3VL4AAAADElEQVR4nGP4zwAEAAUBAQC7GRCuAAAAAElFTkSuQmCC";
const common = {
  kind: "single",
  source: "upload",
  revision: 0,
  dimensionsMm: [100, 100, 100],
  calibrated: true,
  locked: false,
  editable: true,
};
const arm = {
  ...common,
  id: "arm",
  name: "SINGLE-NativeArm",
  format: "urdf",
  links: ["base", "flange"],
  mountPoints: [{ linkId: "flange", kind: "flange" }],
  controls: [
    { name: "hinge", type: "revolute", lower: -1.57, upper: 1.57, default: 0 },
  ],
  jointPreset: { hinge: 0.4 },
};
const tool = {
  ...common,
  id: "tool",
  name: "SINGLE-Tool",
  format: "glb",
  links: [],
  controls: [],
  jointPreset: {},
};
let latest = [],
  frames = 0;
let holdNextFrame = false,
  releaseSlowFrame;
const calls = [],
  errors = [];
let latestCameraRequest;
try {
  const p = await browser.newPage({ viewport: { width: 1440, height: 980 } });
  p.on("pageerror", (error) => errors.push(error.message));
  await p.route("**/api/**", async (route) => {
    const req = route.request(),
      path = new URL(req.url()).pathname,
      body = req.postDataJSON();
    calls.push(path);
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
        actorNt: "fixture",
        workspaces: [
          {
            teamId: "team",
            teamName: "Test",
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
        items: body.scope === "single" ? [arm, tool] : [],
        total: body.scope === "single" ? 2 : 0,
      });
    if (path.endsWith("asset/detail"))
      return ok(body.assetId === arm.id ? arm : tool);
    if (path.endsWith("asset/preview"))
      return route.fulfill({
        contentType: "image/png",
        body: Buffer.from(png, "base64"),
      });
    if (path.endsWith("editor/frame")) {
      latestCameraRequest = body;
      latest = body.scene.instances;
      frames++;
      if (holdNextFrame) {
        holdNextFrame = false;
        await new Promise((resolve) => {
          releaseSlowFrame = resolve;
        });
      }
      return ok({
        frameSeq: body.frameSeq,
        imageBase64: framePngFor(body.viewport),
        view: body.view,
        originalTriangles: 10,
        renderedTriangles: 10,
        approximate: false,
        spanMm: 500,
        centerMm: [0, 0, 0],
        azimuth: 45,
        elevation: 30,
        right: [1, 0, 0],
        up: [0, 1, 0],
        localRight: [1, 0, 0],
        localUp: [0, 1, 0],
        selected: body.selected,
      });
    }
    return route.fulfill({
      status: 404,
      body: "Unexpected mutation or route " + path,
    });
  });
  const origin = server.resolvedUrls.local[0];
  await p.goto(origin + "editor/new");
  const undo = p.getByRole("button", { name: "復原", exact: true }),
    redo = p.getByRole("button", { name: "重做", exact: true });
  const ready = async () => {
    await p.locator(".stage-assembly-canvas[aria-busy=false]").waitFor();
  };
  async function frameAfter(action, predicate) {
    const promise = p.waitForResponse(
      (r) =>
        r.url().endsWith("/api/workbench/v1/editor/frame") &&
        predicate(r.request().postDataJSON().scene.instances),
    );
    await action();
    assert((await promise).ok());
    await ready();
  }
  async function add(name, count) {
    await p
      .locator(".stage-source-list button")
      .filter({ hasText: name })
      .click();
    await frameAfter(
      () => p.getByRole("button", { name: "加入到場景", exact: true }).click(),
      (rows) => rows.length === count,
    );
  }
  await add(arm.name, 1);
  assert(await undo.isEnabled());
  assert(await redo.isDisabled());
  const armId = latest[0].id;
  const hinge = p.getByRole("slider", { name: "hinge" });
  const sliderBox = await hinge.boundingBox();
  assert(sliderBox);
  const sliderBefore = frames;
  await p.mouse.move(
    sliderBox.x + sliderBox.width * 0.63,
    sliderBox.y + sliderBox.height / 2,
  );
  await p.mouse.down();
  await p.mouse.move(
    sliderBox.x + sliderBox.width * 0.2,
    sliderBox.y + sliderBox.height / 2,
    { steps: 12 },
  );
  await p.waitForTimeout(150);
  assert.equal(
    frames,
    sliderBefore,
    "slider sends no frame before pointer release",
  );
  await frameAfter(
    () => p.mouse.up(),
    (rows) => rows[0].joints.hinge < 0,
  );
  const sliderAfter = latest[0].joints.hinge;
  await frameAfter(
    () => undo.click(),
    (rows) => rows[0].joints.hinge === 0.4,
  );
  await frameAfter(
    () => redo.click(),
    (rows) => rows[0].joints.hinge === sliderAfter,
  );
  await frameAfter(
    () => undo.click(),
    (rows) => rows[0].joints.hinge === 0.4,
  );

  await frameAfter(
    () => hinge.press("End"),
    (rows) => rows[0].joints.hinge > 1,
  );
  await frameAfter(
    () => undo.click(),
    (rows) => rows[0].joints.hinge === 0.4,
  );
  await frameAfter(
    () => redo.click(),
    (rows) => rows[0].joints.hinge > 1,
  );
  await add(tool.name, 2);
  const toolId = latest[1].id;
  const position = p
    .locator(".stage-axis-fieldset")
    .first()
    .locator("input")
    .first();
  await position.focus();
  // Simulate a genuinely slow backend frame. Later edits must not send
  // another HTTP request until that frame settles, and only 100 is sent next.
  const slowStart = frames;
  holdNextFrame = true;
  const firstRequest = p.waitForRequest(
    (r) =>
      r.url().endsWith("/api/workbench/v1/editor/frame") &&
      r.postDataJSON().scene.instances.find((x) => x.id === toolId)
        .positionMm[0] === 1,
  );
  await position.fill("1");
  await firstRequest;
  await p.waitForTimeout(150);
  assert.equal(frames, slowStart + 1);
  assert.equal(typeof releaseSlowFrame, "function");
  await position.fill("10");
  await p.waitForTimeout(180);
  await position.fill("100");
  await p.waitForTimeout(180);
  assert.equal(frames, slowStart + 1, "no overlapping render HTTP request");
  const lastResponse = p.waitForResponse(
    (r) =>
      r.url().endsWith("/api/workbench/v1/editor/frame") &&
      r
        .request()
        .postDataJSON()
        .scene.instances.find((x) => x.id === toolId).positionMm[0] === 100,
  );
  releaseSlowFrame();
  await lastResponse;
  await ready();
  assert.equal(
    frames,
    slowStart + 2,
    "only the newest pending edit is rendered",
  );
  // Ctrl+Z in an active input must remain native, never dispatch scene history.
  const ignored = await p.evaluate(() => {
    const e = new KeyboardEvent("keydown", {
      key: "z",
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    });
    document.activeElement.dispatchEvent(e);
    return !e.defaultPrevented;
  });
  assert(ignored);
  await position.press("Tab");
  await p.waitForFunction(
    () =>
      document
        .querySelector(".stage-assembly-canvas")
        ?.getAttribute("aria-busy") === "false",
  );
  await p.waitForTimeout(200);
  assert.equal(latest.find((x) => x.id === toolId).positionMm[0], 100);
  await frameAfter(
    () => undo.click(),
    (rows) => rows.find((x) => x.id === toolId).positionMm[0] === 0,
  );
  await frameAfter(
    () => redo.click(),
    (rows) => rows.find((x) => x.id === toolId).positionMm[0] === 100,
  );

  const canvasBox = await p.locator(".stage-assembly-canvas").boundingBox();
  assert(canvasBox);
  const dragBefore = frames;
  await p.mouse.move(
    canvasBox.x + canvasBox.width / 2,
    canvasBox.y + canvasBox.height / 2,
  );
  await p.mouse.down({ button: "right" });
  await p.mouse.move(
    canvasBox.x + canvasBox.width / 2 + 70,
    canvasBox.y + canvasBox.height / 2 + 25,
    { steps: 12 },
  );
  await p.waitForTimeout(150);
  assert.equal(
    frames,
    dragBefore,
    "drag sends no frame before pointer release",
  );
  await frameAfter(
    () => p.mouse.up({ button: "right" }),
    (rows) => rows.find((x) => x.id === toolId).positionMm[0] > 100,
  );
  const dragged = latest.find((x) => x.id === toolId).positionMm;
  assert.equal(
    latestCameraRequest.spanMm,
    500,
    "Drag must retain displayed camera span",
  );
  assert.deepEqual(
    latestCameraRequest.centerMm,
    [0, 0, 0],
    "Drag must retain displayed camera center",
  );
  await frameAfter(
    () => undo.click(),
    (rows) => rows.find((x) => x.id === toolId).positionMm[0] === 100,
  );
  await frameAfter(
    () => redo.click(),
    (rows) => rows.find((x) => x.id === toolId).positionMm[0] === dragged[0],
  );
  const rotation = p
    .locator(".stage-axis-fieldset")
    .nth(1)
    .locator("input")
    .nth(2);
  await rotation.focus();
  const rotationFrame = p.waitForResponse(
    (r) =>
      r.url().endsWith("/api/workbench/v1/editor/frame") &&
      r
        .request()
        .postDataJSON()
        .scene.instances.find((x) => x.id === toolId).rotationDeg[2] === 45,
  );
  await rotation.fill("45");
  await rotation.press("Tab");
  await rotationFrame;
  await ready();
  await frameAfter(
    () => undo.click(),
    (rows) => rows.find((x) => x.id === toolId).rotationDeg[2] === 0,
  );
  await frameAfter(
    () => redo.click(),
    (rows) => rows.find((x) => x.id === toolId).rotationDeg[2] === 45,
  );
  const mounted = (rows) => {
    const row = rows.find((x) => x.id === toolId);
    return (
      row.parentId === armId &&
      row.linkId === "flange" &&
      row.positionMm.every((v) => v === 0) &&
      row.rotationDeg.every((v) => v === 0)
    );
  };
  const beforeMount = structuredClone(latest.find((x) => x.id === toolId));
  const startMount = p.getByTestId("mount-start");
  const confirmMount = p.getByTestId("mount-confirm");
  await frameAfter(() => startMount.click(), mounted);
  assert.equal(await p.getByTestId("mount-target").innerText(), arm.name);
  assert.equal(await p.getByTestId("mount-point").innerText(), "末端法蘭");
  assert.equal(await p.getByTestId("mount-status").innerText(), "安裝預覽");
  assert(
    await undo.isDisabled(),
    "preview must not allow committed history changes",
  );
  await frameAfter(
    () => p.getByTestId("mount-cancel").click(),
    (rows) =>
      JSON.stringify(rows.find((x) => x.id === toolId)) ===
      JSON.stringify(beforeMount),
  );
  assert.equal(await p.getByTestId("mount-status").innerText(), "未安裝");
  await frameAfter(() => startMount.click(), mounted);
  await frameAfter(() => confirmMount.click(), mounted);
  assert.equal(await p.getByTestId("mount-status").innerText(), "已安裝");
  await frameAfter(
    () => undo.click(),
    (rows) =>
      JSON.stringify(rows.find((x) => x.id === toolId)) ===
      JSON.stringify(beforeMount),
  );
  await frameAfter(() => redo.click(), mounted);
  // Remove a leaf, restore its original profile and attachment via history.
  await frameAfter(
    () => p.getByRole("button", { name: "從場景移除", exact: true }).click(),
    (rows) => rows.length === 1,
  );
  await frameAfter(
    () => undo.click(),
    (rows) => rows.length === 2 && rows[1].parentId === armId,
  );
  await frameAfter(
    () => redo.click(),
    (rows) => rows.length === 1,
  );
  await frameAfter(
    () => undo.click(),
    (rows) => rows.length === 2,
  );
  // Camera/view changes are not undo history; undo must still remove
  // the previously removed model, not revert a view or a measurement.
  const viewPicker = p.getByTestId("view-picker-toggle");
  await viewPicker.click();
  await frameAfter(
    () => p.locator('#stage-view-options button[data-view="front"]').click(),
    (rows) => rows.length === 2,
  );
  assert.equal(await viewPicker.getAttribute("aria-expanded"), "true");
  await viewPicker.click();
  await p.locator(".stage-assembly-editor header h2").click();
  await frameAfter(
    () => p.keyboard.press("Control+Shift+Z"),
    (rows) => rows.length === 1,
  );
  await frameAfter(
    () => p.keyboard.press("Control+z"),
    (rows) => rows.length === 2,
  );
  // New edit after undo abandons redo; local only, no API writes.
  await p
    .locator(".stage-scene-instance")
    .last()
    .getByRole("button")
    .first()
    .click();
  await ready();
  await p.waitForTimeout(150);
  await frameAfter(
    () => p.getByRole("button", { name: "從場景移除", exact: true }).click(),
    (rows) => rows.length === 1,
  );
  assert(await redo.isDisabled());
  assert(
    !calls.some(
      (path) =>
        path.endsWith("editor/save") ||
        path.endsWith("asset/delete") ||
        path.endsWith("asset/import"),
    ),
  );
  assert.deepEqual(errors, []);
  console.log(
    "PASS synthetic Chromium: scene history add/remove, pointer slider+drag coalescing, native joint, placement typing coalesced, rotation, mount, Ctrl+Z/Shift+Z, camera-only excluded, no API mutations; " +
      frames +
      " real frame requests.",
  );
} finally {
  await browser.close();
  await server.close();
}
