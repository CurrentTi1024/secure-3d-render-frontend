import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright-core";
import { preview } from "vite";
import { deflateSync } from "node:zlib";
import { randomUUID } from "node:crypto";
// Built production route against synthetic transport; real API/Render E2E is separate.
mkdirSync(".local", { recursive: true });
const server = await preview({ preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch(
  process.env.WORKSHOP_CHROMIUM
    ? { executablePath: process.env.WORKSHOP_CHROMIUM, headless: true }
    : { channel: "chrome", headless: true },
);
const base = "http://127.0.0.1:" + server.httpServer.address().port;
function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type), data]);
  let crc = 0xffffffff;
  for (const byte of body) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  const header = Buffer.alloc(4),
    trailer = Buffer.alloc(4);
  header.writeUInt32BE(data.length);
  trailer.writeUInt32BE((crc ^ 0xffffffff) >>> 0);
  return Buffer.concat([header, body, trailer]);
}
function fixturePng(cut = false) {
  const w = 1000,
    h = 700,
    ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const pixels = Buffer.alloc((1 + w * 3) * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const machine = x > 180 && x < 820 && y > 110 && y < 610;
      const window = cut && x > 405 && x < 595 && y > 260 && y < 460;
      const c = machine && !window ? [90, 150, 195] : [242, 245, 249];
      const at = y * (1 + w * 3) + 1 + x * 3;
      pixels.set(c, at);
    }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(pixels)),
    chunk("IEND", Buffer.alloc(0)),
  ]).toString("base64");
}
const png = fixturePng(),
  cutPng = fixturePng(true);
const assetId = "22222222-1234-1234-1234-123456789abc";
let admin = false,
  feature = false,
  capability = true,
  format = "glb",
  source = "ai",
  editable = true,
  revision = 1,
  malformed = false,
  stale = false,
  holdPreview = false,
  expired = false,
  failApply = false,
  holdApply = false;
let release, releaseApply;
const calls = [],
  errors = [];
const model = () => ({
  id: assetId,
  kind: "single",
  source,
  name: "SINGLE-Cabinet",
  format,
  revision,
  dimensionsMm: [2000, 2000, 800],
  locked: source === "library",
  editable,
  calibrated: true,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
});
try {
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  p.on("pageerror", (e) => errors.push(e.message));
  await p.addInitScript(
    () => (window.workshopIdentity = { getToken: () => "fixture" }),
  );
  await p.route("**/api/**", async (route) => {
    const req = route.request(),
      path = new URL(req.url()).pathname,
      body = req.postDataJSON();
    assert.equal(req.method(), "POST");
    assert.equal(req.headers().authorization, "Bearer fixture");
    const explicit = req.headers()["x-workspace-id"];
    const pinned = req.headers()["x-expected-workspace-id"];
    assert(!(explicit && pinned));
    if (!path.endsWith("access/context"))
      assert.equal(explicit || pinned, "team");
    calls.push({ path, body, explicit, pinned });
    const ok = (data) =>
      route.fulfill({ json: { code: 0, message: "OK", data } });
    if (path.endsWith("access/context"))
      return ok({
        actorNt: admin ? "ADMIN-FIXTURE" : "fixture",
        isAdmin: admin,
        workspaces: [
          {
            id: "team",
            teamName: "Team",
            role: {
              canRead: true,
              canEdit: editable,
              canSubmitRegistration: editable && !admin,
            },
          },
        ],
        activeWorkspaceId: "team",
        permissions: {
          canRead: true,
          canEdit: editable,
          canSubmitRegistration: editable && !admin,
        },
        libraryAdmin: admin,
        ...(feature === undefined ? {} : { features: { surfaceCut: feature } }),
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
    if (path.endsWith("asset/list"))
      return ok({
        items: body.scope === "single" ? [model()] : [],
        total: body.scope === "single" ? 1 : 0,
      });
    if (path.endsWith("asset/preview"))
      return route.fulfill({
        contentType: "image/png",
        body: Buffer.from(png, "base64"),
      });
    if (path.endsWith("editor/open"))
      return ok({
        asset: model(),
        editable,
        scene: {
          schemaVersion: 1,
          instances: [
            {
              id: "instance",
              assetId,
              assetRevision: revision,
              name: model().name,
              positionMm: [0, 0, 0],
              rotationDeg: [0, 0, 0],
              joints: {},
            },
          ],
        },
        sources: [model()],
      });
    if (path.endsWith("editor/frame"))
      return ok({
        frameSeq: body.frameSeq,
        view: body.view,
        approximate: false,
        originalTriangles: 312,
        renderedTriangles: 312,
        imageBase64: png,
        spanMm: 2200,
        centerMm: [0, 0, 0],
        azimuth: 45,
        elevation: 30,
        selected: body.selected,
      });
    if (path.endsWith("surface-cut-capability"))
      return ok({
        enabled: capability,
        boundsMinM: [-1, 0, -0.4],
        boundsMaxM: [1, 2, 0.4],
      });
    if (path.endsWith("surface-cut-preview")) {
      assert.equal(body.assetId, assetId);
      assert.equal(body.expectedRevision, revision);
      assert.deepEqual(body.cutterMinM, [-0.2, 0.5, -0.5]);
      assert.deepEqual(body.cutterMaxM, [0.2, 1.5, 0.5]);
      if (holdPreview) await new Promise((r) => (release = r));
      return ok({
        previewId: randomUUID(),
        assetId: stale ? "wrong" : assetId,
        revision,
        sourceFaces: 312,
        resultFaces: 342,
        view: body.view,
        previewPng: malformed ? "glTF" : cutPng,
        sourcePreviewPng: png,
        expiresAt: new Date(Date.now() + (expired ? 300 : 60000)).toISOString(),
        anchorCompensationM: [0, 0, 0],
      });
    }
    if (path.endsWith("surface-cut-cancel")) return ok({ cancelled: true });
    if (path.endsWith("surface-cut-apply")) {
      assert.equal(body.assetId, assetId);
      assert.equal(body.expectedRevision, revision);
      assert.equal(typeof body.requestId, "string");
      if (failApply)
        return route.fulfill({
          json: { code: 409, message: "Asset revision changed.", data: null },
        });
      if (holdApply) await new Promise((r) => (releaseApply = r));
      revision++;
      return ok({ id: assetId, revision });
    }
    throw Error("Unexpected browser request " + path);
  });
  const url = base + "/editor/models/" + assetId + "?teamId=team&lang=zh-TW";
  const trigger = p.getByRole("button", { name: "移除表面", exact: true });
  const dialog = p.getByRole("dialog", { name: "移除表面", exact: true });
  const apply = dialog.getByRole("button", { name: "確認並儲存" });
  const previewButton = dialog.getByRole("button", {
    name: "預覽",
    exact: true,
  });
  const count = (suffix) => calls.filter((c) => c.path.endsWith(suffix)).length;
  async function open() {
    await p.goto(url);
    await p.locator('[data-frame-bitmap="composite"]').waitFor();
  }
  async function enter() {
    await trigger.click();
    await dialog.waitFor();
    for (const [axis, min, max] of [
      ["X", "-0.2", "0.2"],
      ["Y", "0.5", "1.5"],
      ["Z", "-0.5", "0.5"],
    ]) {
      await dialog
        .getByRole("spinbutton", { name: axis + " 最小值", exact: true })
        .fill(min);
      await dialog
        .getByRole("spinbutton", { name: axis + " 最大值", exact: true })
        .fill(max);
    }
  }
  await open();
  assert.equal(await trigger.count(), 0);
  assert.equal(count("surface-cut-capability"), 0);
  feature = true;
  capability = false;
  await open();
  await p.waitForTimeout(800);
  assert.equal(await trigger.count(), 0);
  assert.equal(count("surface-cut-capability"), 1);
  capability = true;
  format = "urdf";
  await open();
  assert.equal(await trigger.count(), 0);
  format = "glb";
  source = "library";
  await open();
  assert.equal(await trigger.count(), 0);
  source = "upload";
  const beforeUpload = count("surface-cut-capability");
  await open();
  assert.equal(await trigger.count(), 0);
  assert.equal(count("surface-cut-capability"), beforeUpload);
  source = "ai";
  editable = false;
  await p.goto(url);
  await p.locator("main.registration-preview").waitFor();
  assert.equal(await trigger.count(), 0);
  editable = true;
  await open();
  await trigger.waitFor();
  const name = p.locator(".stage-editor-footer input").first();
  await name.fill("Cabinet-edited");
  assert(await trigger.isDisabled());
  await name.fill("Cabinet");
  await p.waitForFunction(
    () => !document.querySelector(".surface-cut-trigger button")?.disabled,
  );
  await trigger.click();
  await dialog.waitFor();
  await dialog
    .getByRole("button", { name: "置中裁切範圍", exact: true })
    .click();
  assert(!(await previewButton.isDisabled()));
  const region = await dialog.getByTestId("surface-cut-region").boundingBox();
  await p.mouse.move(
    region.x + region.width * 0.25,
    region.y + region.height * 0.25,
  );
  await p.mouse.down();
  await p.mouse.move(
    region.x + region.width * 0.65,
    region.y + region.height * 0.75,
    { steps: 6 },
  );
  await p.mouse.up();
  assert(!(await previewButton.isDisabled()));
  assert.equal(
    await dialog
      .getByRole("spinbutton", { name: "Z 最小值", exact: true })
      .inputValue(),
    "-0.408",
  );
  // Changing projection while the pointer is captured must not reinterpret
  // coordinates picked in the previous orthographic view.
  const priorX = await dialog
    .getByRole("spinbutton", { name: "X 最小值", exact: true })
    .inputValue();
  await p.mouse.move(
    region.x + region.width * 0.3,
    region.y + region.height * 0.3,
  );
  await p.mouse.down();
  await dialog
    .getByRole("group", { name: "裁切方向" })
    .getByRole("button", { name: "左側", exact: true })
    .focus();
  await p.keyboard.press("Enter");
  await p.mouse.move(
    region.x + region.width * 0.7,
    region.y + region.height * 0.7,
  );
  await p.mouse.up();
  assert.equal(
    await dialog
      .getByRole("spinbutton", { name: "X 最小值", exact: true })
      .inputValue(),
    priorX,
  );
  await p.keyboard.press("Escape");
  await dialog.waitFor({ state: "detached" });
  await enter();
  assert(await apply.isDisabled());
  await previewButton.click();
  await dialog.getByRole("img", { name: "裁切結果" }).waitFor();
  await p.waitForFunction(() =>
    [...document.querySelectorAll(".surface-cut-modal button")].some(
      (b) => b.textContent?.includes("確認並儲存") && !b.disabled,
    ),
  );
  assert.equal(
    calls.filter((c) => c.path.endsWith("surface-cut-preview")).at(-1).body
      .view,
    "iso",
  );
  await dialog.getByRole("button", { name: "裁切前", exact: true }).click();
  assert(await apply.isDisabled());
  assert.equal(
    await dialog
      .getByRole("img", { name: "裁切前", exact: true })
      .getAttribute("src"),
    "data:image/png;base64," + png,
  );
  await dialog.getByRole("button", { name: "裁切後", exact: true }).click();
  assert.equal(
    await dialog
      .getByRole("img", { name: "裁切結果", exact: true })
      .getAttribute("src"),
    "data:image/png;base64," + cutPng,
  );
  assert.equal(count("surface-cut-apply"), 0);
  const footerBox = await dialog.locator(".surface-cut-footer").boundingBox();
  assert(footerBox.y + footerBox.height <= 900);
  const desktopBox = await dialog.boundingBox();
  assert(desktopBox.height < 900);
  await p.setViewportSize({ width: 390, height: 760 });
  assert(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
  await dialog.locator(".surface-cut-footer").scrollIntoViewIfNeeded();
  assert(await apply.isVisible());
  const beforeWheel = count("surface-cut-preview");
  await p.mouse.move(180, 500);
  await p.mouse.wheel(0, -300);
  await p.waitForTimeout(100);
  assert.equal(count("surface-cut-preview"), beforeWheel);
  const mobileButton = await apply.boundingBox();
  assert(mobileButton.y + mobileButton.height <= 760);
  await p.screenshot({
    path: ".local/surface-cut-mobile.png",
    animations: "disabled",
  });
  await p.setViewportSize({ width: 1440, height: 900 });
  await dialog.locator(".surface-cut-footer").scrollIntoViewIfNeeded();
  await p.screenshot({
    path: ".local/surface-cut-browser.png",
    animations: "disabled",
  });
  await dialog
    .locator(".surface-cut-review")
    .getByRole("button", { name: "背面", exact: true })
    .click();
  assert(await apply.isDisabled());
  assert.equal(await dialog.getByRole("img", { name: "裁切結果" }).count(), 0);
  await previewButton.click();
  await dialog.getByRole("img", { name: "裁切結果" }).waitFor();
  assert.equal(count("surface-cut-cancel"), 1);
  await dialog.getByRole("button", { name: "取消", exact: true }).click();
  await dialog.waitFor({ state: "detached" });
  assert.equal(count("surface-cut-apply"), 0);
  assert.equal(count("surface-cut-cancel"), 2);
  // A real active pointer gesture can overlap a keyboard-triggered preview.
  // The displayed coordinates must stay bound to the server's preview recipe.
  holdPreview = true;
  await enter();
  const raceRegion = await dialog
    .getByTestId("surface-cut-region")
    .boundingBox();
  assert(raceRegion);
  await p.mouse.move(
    raceRegion.x + raceRegion.width * 0.2,
    raceRegion.y + raceRegion.height * 0.3,
  );
  await p.mouse.down();
  await previewButton.focus();
  await p.keyboard.press("Enter");
  await p.waitForFunction(
    () => document.querySelector(".surface-cut-preview-button")?.disabled,
  );
  await p.mouse.move(
    raceRegion.x + raceRegion.width * 0.8,
    raceRegion.y + raceRegion.height * 0.7,
  );
  await p.mouse.up();
  assert.equal(
    await dialog
      .getByRole("spinbutton", { name: "X 最小值", exact: true })
      .inputValue(),
    "-0.2",
    "an in-flight preview must not be relabeled by an overlapping pointer gesture",
  );
  assert.equal(typeof release, "function");
  release();
  holdPreview = false;
  await dialog.getByRole("img", { name: "裁切結果" }).waitFor();
  await p.waitForFunction(
    () => !document.querySelector(".surface-cut-modal .primary")?.disabled,
  );
  await dialog
    .getByRole("spinbutton", { name: "X 最小值", exact: true })
    .fill("-0.3");
  assert(await apply.isDisabled());
  assert.equal(await dialog.getByRole("img", { name: "裁切結果" }).count(), 0);
  await dialog.getByRole("button", { name: "取消", exact: true }).click();
  await dialog.waitFor({ state: "detached" });
  malformed = true;
  await enter();
  await previewButton.click();
  await p.waitForTimeout(350);
  assert(await apply.isDisabled());
  assert.equal(await dialog.getByRole("img", { name: "裁切結果" }).count(), 0);
  await dialog.getByRole("button", { name: "取消", exact: true }).click();
  malformed = false;
  stale = true;
  await enter();
  await previewButton.click();
  await p.waitForTimeout(350);
  assert(await apply.isDisabled());
  await dialog.getByRole("button", { name: "取消", exact: true }).click();
  stale = false;
  expired = true;
  await enter();
  await previewButton.click();
  await p.waitForTimeout(1000);
  assert(await apply.isDisabled());
  await dialog.getByRole("button", { name: "取消", exact: true }).click();
  expired = false;
  holdPreview = true;
  await enter();
  await previewButton.click();
  await p.waitForFunction(
    () => document.querySelector(".surface-cut-preview-button")?.disabled,
  );
  await dialog.getByRole("button", { name: "取消", exact: true }).click();
  await dialog.waitFor({ state: "detached" });
  release?.();
  holdPreview = false;
  failApply = true;
  await enter();
  await previewButton.click();
  await dialog.getByRole("img", { name: "裁切結果" }).waitFor();
  await apply.click();
  await dialog
    .getByRole("alert")
    .filter({ hasText: "儲存結果未能確認" })
    .waitFor();
  assert.equal(count("surface-cut-apply"), 1);
  await dialog.getByRole("button", { name: "我的模型", exact: true }).click();
  await p.waitForURL("**/models?*");
  ((failApply = false), (holdApply = false));
  await open();
  await trigger.waitFor();
  await enter();
  await previewButton.click();
  await dialog.getByRole("img", { name: "裁切結果" }).waitFor();
  holdApply = true;
  await apply.evaluate((el) => {
    el.click();
    el.click();
  });
  await p.waitForFunction(
    () => document.querySelector(".surface-cut-modal .primary")?.disabled,
  );
  await p.keyboard.press("Escape");
  assert(await dialog.isVisible());
  assert(
    await dialog
      .getByRole("button", { name: "關閉預覽", exact: true })
      .isDisabled(),
  );
  await p.waitForTimeout(100);
  assert.equal(count("surface-cut-apply"), 2);
  releaseApply();
  await p.waitForURL("**/models?*");
  assert.equal(count("surface-cut-apply"), 2);
  assert.equal(revision, 2);
  // The independent GLB feature coexists with the verified admin policy.
  // A delegated admin is still the real actor, keeps explicit team scope, and
  // cannot submit the target team's registration even when cutting is enabled.
  admin = true;
  holdApply = false;
  feature = undefined;
  const beforeAdmin = count("surface-cut-capability");
  await open();
  await p.locator(".workspace-admin-badge").waitFor();
  assert.match(
    await p.locator(".workspace-admin-badge").innerText(),
    /ADMIN-FIXTURE/,
  );
  assert.equal(await trigger.count(), 0);
  assert.equal(count("surface-cut-capability"), beforeAdmin);
  feature = true;
  await open();
  await enter();
  const cancelled = count("surface-cut-cancel");
  await previewButton.click();
  await p.waitForFunction(
    () => !document.querySelector(".surface-cut-modal .primary")?.disabled,
  );
  await dialog
    .getByRole("button", { name: "\u53d6\u6d88", exact: true })
    .click();
  await dialog.waitFor({ state: "detached" });
  assert.equal(count("surface-cut-cancel"), cancelled + 1);
  assert.equal(count("surface-cut-apply"), 2);
  await p.goto(base + "/?teamId=team&lang=en-US");
  const registration = p.locator(".workbench-step[data-step='04']");
  await registration.waitFor();
  assert.equal(await registration.locator("a").count(), 0);
  assert.match(
    await registration.innerText(),
    /Only team members can register/,
  );
  assert.equal(
    await p.getByRole("combobox", { name: "Workshop team" }).inputValue(),
    "team",
  );
  admin = false;
  await p.goto(base + "/editor/models/" + assetId + "?lang=zh-TW");
  await p.locator('[data-frame-bitmap="composite"]').waitFor();
  const pinnedStart = calls.length;
  await enter();
  await previewButton.click();
  await p.waitForFunction(
    () => !document.querySelector(".surface-cut-modal .primary")?.disabled,
  );
  await dialog.getByRole("button", { name: "取消", exact: true }).click();
  await dialog.waitFor({ state: "detached" });
  for (const call of calls
    .slice(pinnedStart)
    .filter((c) => c.path.includes("surface-cut-"))) {
    assert.equal(call.explicit, undefined);
    assert.equal(call.pinned, "team");
  }
  assert(
    calls
      .slice(pinnedStart)
      .some((c) => c.path.endsWith("surface-cut-preview")),
  );
  assert(
    calls.slice(pinnedStart).some((c) => c.path.endsWith("surface-cut-cancel")),
  );
  assert.equal(count("editor/save"), 0);
  assert(!calls.some((c) => /derive|download|render\//.test(c.path)));
  assert.deepEqual(errors, []);
  console.log(
    "Built surface-cut browser fixture passed: role/feature/format/source/dirty gating, preview-only, stale/malformed/expiry/cancel, uncertain save, successful apply; no model download.",
  );
} finally {
  await browser.close();
  await new Promise((r) => server.httpServer.close(r));
}
