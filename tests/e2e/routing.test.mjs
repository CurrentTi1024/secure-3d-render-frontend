import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { createServer } from "vite";

const model = {
  id: "asset-1",
  name: "Route fixture part",
  source: "upload",
  version: 1,
  dimensions: [30, 20, 10],
  locked: false,
  editable: false,
};
const assembly = {
  ...model,
  id: "assembly-1",
  name: "Route fixture assembly",
  source: "assembly",
  editable: true,
};
const part = {
  id: "part-1",
  assetId: model.id,
  assetVersion: 1,
  name: model.name,
  positionMm: [0, 0, 0],
  rotationDeg: [0, 0, 0],
  joints: {},
  parentId: "",
  linkId: "",
};
const task = {
  id: "task-1",
  name: "Route fixture task",
  status: "ready",
  stage: "ready",
  kind: "text",
};
const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aCd0AAAAASUVORK5CYII=",
  "base64",
);

const browser = await chromium.launch(
  process.env.WORKSHOP_CHROMIUM
    ? { executablePath: process.env.WORKSHOP_CHROMIUM, headless: true }
    : { channel: "chrome", headless: true },
);
async function fixture(context, admin = false) {
  await context.route("**/api/**", (route) => {
    const request = route.request(),
      url = new URL(request.url());
    const endpoint = url.pathname.slice(5);
    const ok = (data, code = 0, message = "") =>
      route.fulfill({ json: { code, message, data } });
    if (endpoint === "access")
      return ok({ role: "editor", libraryAdmin: admin });
    if (endpoint === "tasks")
      return ok({ items: [task], total: 1, revision: 1, activeTotal: 0 });
    if (endpoint === "jobs/task-1") return ok({ ...task, revision: 1 });
    if (endpoint === "jobs/task-saved")
      return ok({ ...task, id: "task-saved", status: "saved", revision: 2 });
    if (endpoint === "jobs/missing") return ok(null, 404, "Task not found.");
    if (endpoint === "catalog") {
      const scope = url.searchParams.get("scope");
      const items =
        scope === "assembly" ? [assembly] : scope === "single" ? [model] : [];
      return ok({
        items,
        total: items.length,
        revision: 1,
        categories: [],
        vendors: [],
      });
    }
    if (endpoint === "library/taxonomy")
      return ok({ categories: [], vendors: [] });
    if (endpoint === "drafts/assembly-1" || endpoint === "drafts/asset-1") {
      return ok({
        asset: endpoint.endsWith("assembly-1") ? assembly : model,
        sources: [model],
        revision: 1,
        scene: { schemaVersion: 1, instances: [part] },
      });
    }
    if (endpoint === "drafts/frame") {
      const body = request.postDataJSON();
      return ok({
        frameSeq: body.frameSeq,
        view: body.view,
        selected: body.selected,
        center: body.center,
        right: [1, 0, 0],
        up: [0, 0, 1],
        span: 700,
        azimuth: 0,
        elevation: 0,
        image: png.toString("base64"),
        calibrated: true,
      });
    }
    if (endpoint === "drafts/save") return ok({ id: assembly.id, revision: 2 });
    if (/^thumb\/|\/preview\/|^preview\//.test(endpoint))
      return route.fulfill({ contentType: "image/png", body: png });
    return ok(null, 404, "Fixture resource not found.");
  });
}
const button = (scope, name) =>
  scope.getByRole("button", { name, exact: true });

for (const base of ["/", "/robotic-workshop/"]) {
  const server = await createServer({
    base,
    server: { host: "127.0.0.1", port: 0 },
  });
  await server.listen();
  const origin = new URL(server.resolvedUrls.local[0]).origin;
  const url = (path = "") => origin + base + path;
  const context = await browser.newContext({
    viewport: { width: 1440, height: 920 },
  });
  await fixture(context);
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  try {
    await page.goto(url("?lang=zh-TW"));
    const nav = page.getByRole("navigation", { name: "主選單" });
    await page.locator(".workbench-step").first().waitFor();
    assert.ok(
      (
        await page.locator(".workbench-demo-link").getAttribute("href")
      ).startsWith(base + "workshop-demo.html?"),
    );
    if (base !== "/") {
      const demo = await page.request.get(url("workshop-demo.html"));
      assert.equal(demo.status(), 200);
      assert.match(await demo.text(), /prototype|Robotic Workshop/);
    }
    await page.evaluate(() => {
      window.workshopHistoryIdentity = 17;
    });
    await button(nav, "Image/Video to CAD").click();
    await page.waitForURL(url("generate/image?lang=zh-TW"));
    await page.getByRole("heading", { name: "用照片或影片做模型" }).waitFor();
    const sampleRequest = page.waitForResponse(
      (res) =>
        new URL(res.url()).pathname === base + "demo/cleanroom-sample.png",
    );
    await button(page, "使用範例照片").click();
    assert.ok((await sampleRequest).ok());
    const sample = page.locator(".generation-photo img");
    await sample.evaluate((image) => image.decode());

    await button(nav, "任務中心").click();
    await page.waitForURL(url("tasks?lang=zh-TW"));
    await page.getByRole("button", { name: "檢視結果", exact: true }).click();
    await page.waitForURL(url("tasks/task-1?lang=zh-TW"));
    await page.getByRole("heading", { name: task.name }).waitFor();
    assert.equal(await page.evaluate(() => window.workshopHistoryIdentity), 17);
    await page.reload();
    await page.getByRole("heading", { name: task.name }).waitFor();
    await page.goBack();
    await page.waitForURL(url("tasks?lang=zh-TW"));
    await page.locator(".task-center").waitFor();
    await page.goForward();
    await page.getByRole("heading", { name: task.name }).waitFor();
    await page.goto(url("tasks/task-saved?lang=zh-TW"));
    await page.getByRole("heading", { name: task.name }).waitFor();
    await page.getByRole("status").filter({ hasText: "已儲存" }).waitFor();
    assert.equal(
      await page.getByRole("region", { name: "六向預覽" }).count(),
      0,
    );
    assert.equal(await button(page, "僅儲存").count(), 0);
    assert.equal(await button(page, "廢棄結果").count(), 0);
    await page.goto(url("tasks/missing"));
    await page
      .getByRole("alert")
      .filter({ hasText: "Task not found." })
      .waitFor();

    await page.goto(url("?view=workbench&tab=assembly&lang=zh-TW"));
    await page.waitForURL(url("models/assemblies?lang=zh-TW"));
    await button(page, "編輯組裝").click();
    await page.waitForURL(url("editor/assemblies/assembly-1?lang=zh-TW"));
    const scene = page.locator(".studio");
    await scene.waitFor();
    await scene.locator(".studio-scene-item").first().click();
    await button(scene, "複製").click();
    assert.equal(await scene.locator(".studio-scene-item").count(), 2);
    const dismiss = page.waitForEvent("dialog");
    await page.evaluate(() => history.back());
    await (await dismiss).dismiss();
    await page.waitForURL(url("editor/assemblies/assembly-1?lang=zh-TW"));
    assert.equal(page.url(), url("editor/assemblies/assembly-1?lang=zh-TW"));
    assert.equal(await scene.locator(".studio-scene-item").count(), 2);
    const accept = page.waitForEvent("dialog");
    await page.evaluate(() => history.back());
    await (await accept).accept();
    await page.waitForURL(url("models/assemblies?lang=zh-TW"));
    await page
      .getByRole("heading", { name: "我的模型", exact: true })
      .waitFor();
    await page.goForward();
    await scene.waitFor();
    assert.equal(await scene.locator(".studio-scene-item").count(), 1);
    await page.reload();
    await scene.waitFor();
    assert.equal(await scene.locator(".studio-scene-item").count(), 1);
    await page.goto(url("editor/new?model=asset-1"));
    await scene.waitFor();
    await scene.getByText(model.name, { exact: true }).first().waitFor();

    await page.goto(url("library/upload"));
    await page
      .getByRole("alert")
      .filter({ hasText: "無法確認官網上傳權限" })
      .waitFor();
    assert.equal(await page.locator(".library-admin-form").count(), 0);
    await page.goto(
      url("registration?assemblyId=assembly-1&assemblyVersion=1"),
    );
    await page.getByRole("heading", { name: assembly.name }).waitFor();
    await page.getByRole("link", { name: "返回組裝模型", exact: true }).click();
    await page.waitForURL(url("models/assemblies"));
    await page.goto(url("missing-page"));
    await page.getByRole("heading", { name: "404", exact: true }).waitFor();
    await page.getByRole("link", { name: "返回工作臺", exact: true }).click();
    await page.waitForURL(url());
    console.log(
      "PASS routed Workbench: " +
        base +
        "; canonical/legacy links, assets, deep links, reload, back/forward, dirty block, admin denial and 404",
    );
  } finally {
    await context.close();
    await server.close();
  }
}
await browser.close();
