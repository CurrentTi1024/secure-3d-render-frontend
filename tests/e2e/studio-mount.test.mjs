import assert from "node:assert/strict";
import path from "node:path";
import { chromium } from "playwright-core";
import { createServer } from "vite";

const dev = await createServer({ server: { host: "127.0.0.1", port: 0 } });
await dev.listen();
const browser = await chromium.launch({ channel: "chrome", headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 980 } });
page.setDefaultTimeout(6500);
const png =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aCd0AAAAASUVORK5CYII=";
const demo = dev.resolvedUrls.local[0];
const asset = (id, name, links = []) => ({
  id,
  name,
  links,
  locked: true,
  source: "library",
  editable: false,
  dimensions: [10, 20, 30],
  version: 1,
});
const arm = asset("arm", "Robot Arm", ["base", "tool0"]);
const gripper = asset("grip", "Parallel Gripper", ["jaw"]);
const finger = asset("finger", "Attached Finger", ["tip"]);
const assembly = {
  ...asset("assy", "assembly-Demo Workcell"),
  editable: true,
  source: "assembly",
};
const node = (a, parentId = "", linkId = "") => ({
  id: a.id,
  assetId: a.id,
  assetVersion: 1,
  name: a.name,
  positionMm: [10, 20, 30],
  rotationDeg: [15, 25, 35],
  parentId,
  linkId,
  joints: {},
});
const initial = {
  schemaVersion: 1,
  instances: [node(arm), node(gripper), node(finger, "grip", "jaw")],
};
const snapshots = [];
await page.route("**/api/**", async (route) => {
  const u = new URL(route.request().url()),
    p = u.pathname;
  const ok = (data) => route.fulfill({ json: { code: 0, message: "", data } });
  if (p === "/api/access") return ok({ role: "editor" });
  if (p === "/api/tasks") return ok({ items: [], total: 0, revision: 1 });
  if (p === "/api/catalog") {
    const items = u.searchParams.get("scope") === "assembly" ? [assembly] : [];
    return ok({ items, total: items.length, revision: 1 });
  }
  if (p === "/api/drafts/assy")
    return ok({
      asset: assembly,
      revision: 1,
      scene: initial,
      sources: [arm, gripper, finger],
    });
  if (p.startsWith("/api/thumb/"))
    return route.fulfill({
      contentType: "image/png",
      body: Buffer.from(png, "base64"),
    });
  if (p === "/api/drafts/frame") {
    const body = route.request().postDataJSON();
    snapshots.push(body.scene);
    return ok({
      frameSeq: body.frameSeq,
      view: "iso",
      right: [1, 0, 0],
      up: [0, 0, 1],
      center: [0, 0, 0],
      span: 1,
      elevation: 0,
      azimuth: 0,
      selected: "",
      calibrated: false,
      image: png,
    });
  }
  return route.fulfill({ status: 404, json: { code: 404, message: p } });
});
const button = (root, name) => root.getByRole("button", { name, exact: true });
const ui = (tw, cn) => new RegExp("^(" + tw + "|" + cn + ")$");
const mounting = ui("安裝到模型", "安装到模型");
try {
  await page.goto(demo);
  await button(page.locator(".rail"), "我的模型").click();
  await page
    .getByRole("radio", { name: ui("組裝模型", "组装模型"), exact: true })
    .click();
  await button(page, ui("編輯組裝", "编辑组装")).click();
  await page.locator(".surface img").first().waitFor();
  await button(page.locator("#studio-tree"), "Parallel Gripper").click();
  const sidebar = page.getByRole("region", { name: "安裝關係" });
  await sidebar.getByText("未安裝", { exact: true }).waitFor();
  await button(sidebar, mounting).click();
  const dialog = page.getByRole("dialog", { name: mounting });
  const target = dialog.getByLabel("目標模型");
  const location = dialog.getByLabel("安裝位置");
  const confirm = button(dialog, "確認安裝");

  const modalBox = await dialog.boundingBox();
  const titleBox = await dialog
    .getByRole("heading", { name: mounting })
    .boundingBox();
  const modelBox = await target.boundingBox();
  const locationBox = await location.boundingBox();
  const footerBox = await confirm.boundingBox();
  assert.ok(modalBox.width <= 420 && titleBox.y + titleBox.height < modelBox.y);
  assert.ok(modelBox.y + modelBox.height < locationBox.y);
  assert.ok(locationBox.y + locationBox.height < footerBox.y);
  assert.ok(await location.isDisabled());
  assert.ok(await confirm.isDisabled());
  assert.deepEqual(
    await target.locator("option").allTextContents(),
    ["選擇模型", "Robot Arm"],
    "cannot mount onto itself or descendants",
  );
  await target.selectOption("arm");
  assert.ok(
    await confirm.isDisabled(),
    "multiple connector choices require explicit selection",
  );
  await location.selectOption("tool0");
  assert.equal(
    snapshots.at(-1).instances[1].parentId,
    "",
    "select fields are not scene edits",
  );
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "detached" });
  assert.equal(snapshots.at(-1).instances[1].parentId, "");
  await button(sidebar, mounting).click();
  await target.selectOption("arm");

  await location.selectOption("tool0");
  if (process.env.WORKSHOP_MOUNT_CAPTURE_DIR)
    await page.screenshot({
      path: path.join(
        process.env.WORKSHOP_MOUNT_CAPTURE_DIR,
        "workshop-mount-dialog.png",
      ),
    });
  const attach = page.waitForResponse(
    (r) =>
      r.url().endsWith("/drafts/frame") &&
      r.request().postDataJSON().scene.instances[1].linkId === "tool0",
  );
  await confirm.click();
  const mounted = (await attach).request().postDataJSON().scene.instances[1];
  assert.equal(mounted.parentId, "arm");
  assert.deepEqual(mounted.positionMm, [0, 0, 0]);
  await sidebar.getByText("已安裝", { exact: true }).waitFor();
  await sidebar.getByText("Robot Arm", { exact: true }).waitFor();

  await sidebar.getByText("tool0", { exact: true }).waitFor();
  const summaryBox = await sidebar.boundingBox();
  assert.ok(
    summaryBox.height < 200,
    "installed card stays compact rather than inheriting the legacy full-height section",
  );
  if (process.env.WORKSHOP_MOUNT_CAPTURE_DIR)
    await page.screenshot({
      path: path.join(
        process.env.WORKSHOP_MOUNT_CAPTURE_DIR,
        "workshop-installed-sidebar.png",
      ),
    });
  await button(sidebar, "變更安裝").click();
  assert.equal(await target.inputValue(), "arm");
  assert.equal(await location.inputValue(), "tool0");
  assert.ok(await confirm.isDisabled(), "unchanged mount is not a mutation");
  await location.selectOption("base");
  const changed = page.waitForResponse(
    (r) =>
      r.url().endsWith("/drafts/frame") &&
      r.request().postDataJSON().scene.instances[1].linkId === "base",
  );
  await confirm.click();
  await changed;
  await sidebar.getByText("base", { exact: true }).waitFor();
  const unlink = page.waitForResponse(
    (r) =>
      r.url().endsWith("/drafts/frame") &&
      r.request().postDataJSON().scene.instances[1].parentId === "",
  );
  await button(sidebar, "解除安裝").click();
  await unlink;
  await sidebar.getByText("未安裝", { exact: true }).waitFor();
  console.log(
    "PASS: compact mounting modal, invalid target guards, explicit confirmation, change and unlink",
  );
} finally {
  await browser.close();
  await dev.close();
}
