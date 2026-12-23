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
    errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => {
    if (new URL(r.url()).pathname.startsWith("/api/"))
      requests.push({ path: new URL(r.url()).pathname, method: r.method() });
  });
  await page.addInitScript(
    (t) => (window.workshopIdentity = { getToken: () => t }),
    token,
  );
  const url =
    "http://127.0.0.1:" +
    webPort +
    "/editor/models/" +
    asset +
    "?teamId=" +
    encodeURIComponent(team) +
    "&lang=zh-TW";
  await page.goto(url);
  const trigger = page.getByRole("button", { name: "移除表面", exact: true });
  await trigger.waitFor({ timeout: 120000 });
  await page.screenshot({
    path: ".local/surface-cut-real-before.png",
    animations: "disabled",
  });
  await trigger.click();
  const dialog = page.getByRole("dialog", { name: "移除表面", exact: true });
  for (const [i, axis] of ["X", "Y", "Z"].entries()) {
    await dialog
      .getByRole("spinbutton", { name: axis + " 最小值", exact: true })
      .fill(String(cutter.min[i]));
    await dialog
      .getByRole("spinbutton", { name: axis + " 最大值", exact: true })
      .fill(String(cutter.max[i]));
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
  const apply = dialog.getByRole("button", { name: "確認並儲存" });
  await apply.waitFor();
  await page.waitForFunction(
    () => !document.querySelector(".surface-cut-modal .primary")?.disabled,
    { timeout: 120000 },
  );
  await page.screenshot({
    path: ".local/surface-cut-real-preview.png",
    animations: "disabled",
  });
  await dialog.getByRole("button", { name: "裁切前", exact: true }).click();
  assert(await apply.isDisabled());
  await page.screenshot({
    path: ".local/surface-cut-real-source-preview.png",
    animations: "disabled",
  });
  await dialog.getByRole("button", { name: "裁切後", exact: true }).click();
  const applyPromise = page.waitForResponse(
    (r) => r.url().endsWith("/editor/surface-cut-apply"),
    { timeout: 120000 },
  );
  await apply.click();
  const saved = await (await applyPromise).json();
  assert.equal(saved.code, 0, saved.message);
  assert.equal(saved.data.id, asset);
  assert(saved.data.revision > revision);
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
  assert(requests.every((r) => r.method === "POST"));
  assert(!requests.some((r) => /derive|download|\/render\//.test(r.path)));
  assert.deepEqual(errors, []);
  console.log(
    JSON.stringify({
      assetRevisionBefore: revision,
      assetRevisionAfter: saved.data.revision,
      sourceFaces: result.data.sourceFaces,
      resultFaces: result.data.resultFaces,
      apiRequests: requests.length,
      browserErrors: errors.length,
      modelDownloads: 0,
    }),
  );
} finally {
  await browser.close();
  await new Promise((r) => server.httpServer.close(r));
}
