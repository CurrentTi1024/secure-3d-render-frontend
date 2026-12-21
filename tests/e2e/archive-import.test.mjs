import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { createServer } from "vite";

const server = await createServer({ server: { host: "127.0.0.1", port: 0 } });
await server.listen();
const origin = server.resolvedUrls.local[0];
const browser = await chromium.launch(
  process.env.WORKSHOP_CHROMIUM
    ? { executablePath: process.env.WORKSHOP_CHROMIUM, headless: true }
    : { channel: "chrome", headless: true },
);
// Unencrypted 7z containing one toy robot.urdf (box geometry, no external files).
const bytes = Buffer.from(
  "N3q8ryccAAPdVzrLXgAAAAAAAABsAAAAAAAAAJfqKc0AHhyJ5jWqy9Z8gpOPGhsZ41II150LWRNgxZeANbmFWto375j0nUdb6xg8ko1B14QK+8VPXmgMFbHfmbJv7uxoeMWyn/YoLygrCRCT3r8uE+hj2vzmYfzT04f+qbeAAQQGAAEJXgAHCwEAASMDAQEFXQAAgAAMcwAICgGfAuyrAAAFAREXAHIAbwBiAG8AdAAuAHUAcgBkAGYAAAAUCgEAhwO1u6WQ3QESCgEAddy0u6WQ3QETCgEAhwO1u6WQ3QEVBgEAIIC2gQAA",
  "base64",
);
const png =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aCd0AAAAASUVORK5CYII=";
const uploads = [];
const frameContents = [];
let model;
async function install(page) {
  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const reply = (data) =>
      route.fulfill({ json: { code: 0, message: "", data } });
    const endpoint = url.pathname.slice(5);
    if (endpoint === "access") return reply({ role: "owner" });
    if (endpoint === "upload") {
      const body = request.postDataBuffer();
      const headers = request.headers();
      const form = await new Response(body, { headers }).formData();
      const uploaded = form.get("file"),
        name = form.get("name");
      uploads.push({
        name,
        kind: form.get("kind"),
        filename: uploaded.name,
        bytes: Buffer.from(await uploaded.arrayBuffer()),
      });
      model = {
        id: "test-robot",
        name,
        dimensions: [100, 200, 300],
        version: 1,
        source: "import",
        editable: false,
        locked: false,
      };
      return reply({ id: model.id, revision: 2 });
    }
    if (endpoint === "catalog") {
      const items =
        model && url.searchParams.get("scope") === "single" ? [model] : [];
      return reply({ items, total: items.length, revision: model ? 2 : 1 });
    }
    if (endpoint === "tasks")
      return reply({ items: [], total: 0, revision: 1 });
    if (endpoint.startsWith("thumb/"))
      return route.fulfill({
        contentType: "image/png",
        body: Buffer.from(png, "base64"),
      });
    if (endpoint === "drafts/test-robot") {
      return reply({
        asset: model,
        revision: 2,
        sources: [model],
        scene: {
          schemaVersion: 1,
          instances: [
            {
              id: "test-instance",
              assetId: model.id,
              assetVersion: 1,
              name: model.name,
              positionMm: [0, 0, 0],
              rotationDeg: [0, 0, 0],
              joints: {},
              parentId: "",
              linkId: "",
            },
          ],
        },
      });
    }
    if (endpoint === "drafts/frame") {
      const body = request.postDataJSON();
      frameContents.push(body.scene.instances);
      return reply({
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
    return route.fulfill({ status: 404 });
  });
}
const button = (scope, name) =>
  scope.getByRole("button", { name, exact: true });
async function upload(dialog, name, action) {
  const file = dialog.getByLabel("模型檔案");
  assert.match(await file.getAttribute("accept"), /(?:^|,)\.7z(?:,|$)/u);
  await file.setInputFiles({
    name: "robot.urdf.7Z",
    mimeType: "application/x-7z-compressed",
    buffer: bytes,
  });
  assert.equal(
    await dialog.getByLabel("模型名稱").getAttribute("placeholder"),
    "robot",
  );
  assert.equal(
    await button(dialog, action).isEnabled(),
    false,
    "manual name required",
  );
  await dialog.getByLabel("模型名稱").fill(name + ".urdf.7Z");
  await button(dialog, action).click();
  await dialog.waitFor({ state: "hidden" });
}

try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  page.setDefaultTimeout(6500);
  await install(page);
  await page.goto(origin);
  await button(page.getByRole("navigation"), "我的模型").click();
  await button(page, "匯入模型").click();
  const listDialog = page.getByRole("dialog", {
    name: "匯入模型",
    exact: true,
  });
  await listDialog.locator("summary").click();
  await listDialog
    .getByText(/一個 URDF 和相依檔案.*未加密的 ZIP 或 7z/u)
    .waitFor();
  await upload(listDialog, "集成測試", "匯入");
  await page
    .getByRole("heading", { name: "SINGLE-集成測試", exact: true })
    .waitFor();

  await page.getByRole("radio", { name: "組裝模型", exact: true }).click();
  await button(page, "新建組裝").click();
  await page
    .getByRole("button", { name: "匯入並加入", exact: true })
    .first()
    .click();
  const editorDialog = page.getByRole("dialog", {
    name: "匯入模型並加入到場景",
    exact: true,
  });
  const rendered = page.waitForResponse(
    (r) =>
      r.url().endsWith("/drafts/frame") &&
      r
        .request()
        .postDataJSON()
        .scene.instances.some((i) => i.name === "SINGLE-場景模型"),
  );
  await upload(editorDialog, "場景模型", "匯入並加入");
  await rendered;
  assert.equal(frameContents.at(-1).length, 1);
  assert.equal(uploads.length, 2);
  assert.deepEqual(
    uploads.map(({ name }) => name),
    ["SINGLE-集成測試", "SINGLE-場景模型"],
  );
  for (const uploaded of uploads) {
    assert.equal(uploaded.filename, "robot.urdf.7Z");
    assert.equal(uploaded.kind, "single");
    assert.deepEqual(uploaded.bytes, bytes);
  }

  const localized = await browser.newPage();
  localized.setDefaultTimeout(6500);
  await install(localized);
  await localized.goto(origin + "?lang=en-US");
  await button(localized.getByRole("navigation"), "My models").click();
  await button(localized, "Import model").click();
  const english = localized.getByRole("dialog");
  await english.locator("summary").click();
  await english
    .getByText(/exactly one URDF.*unencrypted ZIP or 7z archive/u)
    .waitFor();
  await english.getByLabel("Model file").setInputFiles({
    name: "invalid.rar",
    mimeType: "application/vnd.rar",
    buffer: Buffer.from("fake"),
  });
  await english
    .getByRole("alert")
    .filter({ hasText: /Choose a GLB, URDF, ZIP or 7z file/u })
    .waitFor();
  await localized.setViewportSize({ width: 340, height: 740 });
  for (const code of ["zh-TW", "de-DE", "ar-SA", "ja-JP"]) {
    await localized.goto(new URL("models?lang=" + code, origin).href);
    await localized
      .locator(".content .model-page-head button")
      .filter({ has: localized.locator("svg.lucide-upload") })
      .click();
    const helper = localized.locator(".model-import-zone-copy small");
    await helper.waitFor();
    assert.match(await helper.innerText(), /7z.*32 MiB|32 MiB.*7z/u);
    const fits = await helper.evaluate((node) => {
      const zone = node.closest(".model-import-zone").getBoundingClientRect();
      const text = document.createRange();
      text.selectNodeContents(node);
      return Array.from(text.getClientRects()).every(
        (rect) =>
          rect.left >= zone.left &&
          rect.right <= zone.right &&
          rect.bottom <= zone.bottom,
      );
    });
    assert.equal(fits, true, "File formats must fit at 340px in " + code);
  }
  console.log(
    "PASS: exact original 7z bytes uploaded through My Models and the 3D editor, extension stripped from name, English guidance and format error localized",
  );
} finally {
  await browser.close();
  await server.close();
}
