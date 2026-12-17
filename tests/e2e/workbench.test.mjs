import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { createServer } from "vite";

const server = await createServer({ server: { host: "127.0.0.1", port: 0 } });
await server.listen();
const browser = await chromium.launch({
  channel: "chrome",
  headless: true,
  args: ["--disable-webgl"],
});
let revision = 1;
const previewed = [],
  requested = [],
  pageErrors = [],
  decisions = [];
const asset = {
  id: "a",
  name: "Demo arm",
  category: "arm",
  dimensions: [30, 20, 10],
  source: "library",
  version: 1,
  locked: true,
  editable: false,
};
const job = {
  id: "job",
  name: "Fab gripper",
  kind: "text",
  status: "ready",
  stage: "ready",
};
const png =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aCd0AAAAASUVORK5CYII=";
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const button = (name, parent = page) =>
  parent.getByRole("button", { name, exact: true });
page.setDefaultTimeout(5500);
page.on("pageerror", (e) => pageErrors.push(e.message));
await page.route("**/api/**", async (route) => {
  const url = new URL(route.request().url());
  const path = url.pathname.slice(5);
  requested.push(path);
  const ok = (data) => route.fulfill({ json: { code: 0, message: "", data } });
  if (path === "access") return ok({ role: "owner" });
  if (path === "tasks") return ok({ items: [job], total: 1, revision });
  if (path === "catalog")
    return ok({
      items: url.searchParams.get("scope") === "library" ? [asset] : [],
      total: url.searchParams.get("scope") === "library" ? 1 : 0,
      revision,
    });
  if (path === "drafts/a")
    return ok({
      asset,
      revision,
      sources: [asset],
      scene: {
        schemaVersion: 1,
        instances: [
          {
            id: "n",
            assetId: "a",
            assetVersion: 1,
            name: "Demo arm",
            positionMm: [0, 0, 0],
            rotationDeg: [0, 0, 0],
            joints: {},
            linkId: "",
            parentId: "",
          },
        ],
      },
    });
  if (path === "drafts/frame")
    return ok({
      frameSeq: route.request().postDataJSON().frameSeq,
      image: png,
      view: "iso",
      right: [1, 0, 0],
      up: [0, 0, 1],
      center: [0, 0, 0],
      span: 1,
      elevation: 0,
      azimuth: 0,
      selected: "",
      calibrated: false,
    });
  if (path.startsWith("jobs/job/preview/"))
    previewed.push(path.split("/").at(-1));
  if (path.startsWith("jobs/job/preview/") || path.startsWith("thumb/"))
    return route.fulfill({
      contentType: "image/png",
      body: Buffer.from(png, "base64"),
    });
  if (path === "jobs/job/decide") {
    decisions.push(route.request().postDataJSON());
    return ok({ status: "saved", assetId: "" });
  }
  return route.fulfill({
    status: 404,
    json: { code: 404, message: "Unexpected test endpoint: " + path },
  });
});
try {
  await page.goto(server.resolvedUrls.local[0]);
  const nav = page.getByRole("navigation", { name: "主菜单" });
  assert.deepEqual(await page.locator(".workbench-step h2").allTextContents(), [
    "先建立现场",
    "再配机器人和工具",
    "放进同一个场景",
  ]);
  await button("收起菜单", nav).click();
  assert.equal(
    await button("展开菜单", nav).getAttribute("aria-expanded"),
    "false",
  );
  await button(
    "Robot Library",
    page.getByRole("group", { name: "机械臂工具" }),
  ).click();
  await button("加到清单").click();
  await button("加到清单").click();
  await button("工作台", nav).click();
  assert.match(
    await page.locator(".prepared-summary summary").innerText(),
    /2 项/,
  );
  await button("3D 编辑器", nav).click();
  await page.locator(".surface img").first().waitFor();
  assert.equal(requested.filter((path) => path === "drafts/a").length, 1);
  await button("场景与模型库").click();
  assert.equal(await page.locator("#studio-tree").isVisible(), false);
  assert.equal(await page.locator("#studio-properties").isVisible(), true);
  await button("预览").click();
  assert.equal(await page.locator("#studio-properties").isVisible(), false);
  await button("退出预览").click();
  assert.equal(await page.locator("#studio-tree").isVisible(), false);
  assert.equal(await page.locator("#studio-properties").isVisible(), true);
  page.once("dialog", (dialog) => dialog.accept());
  await button("返回").click();
  await button("任务中心", nav).click();
  await button("查看结果").click();
  const result = page.getByRole("dialog", { name: "Fab gripper" });
  for (const [view, label] of [
    ["front", "正面"],
    ["back", "背面"],
    ["left", "左侧"],
    ["right", "右侧"],
    ["top", "顶部"],
    ["bottom", "底部"],
  ]) {
    await button(label, result).click();
    await result
      .locator("img")
      .and(page.locator('[src$="/' + view + '"]'))
      .waitFor();
  }
  await button("仅保存", result).click();
  await page.getByRole("heading", { name: "我的模型" }).waitFor();
  assert.deepEqual(previewed, [
    "front",
    "back",
    "left",
    "right",
    "top",
    "bottom",
  ]);
  assert.equal(decisions.length, 1);
  assert.equal(decisions[0].name, "Fab gripper");
  assert.equal(decisions[0].expectedRevision, revision);
  assert.deepEqual(pageErrors, []);
  await page.setViewportSize({ width: 390, height: 780 });
  await button("工作台", nav).click();
  await page.locator(".workbench-step").last().waitFor();
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  console.log(
    "PASS: React workflow (fixture contract): repeat assets, folding, image-only six views, save and mobile",
  );
} catch (error) {
  console.log(
    await page.evaluate(() =>
      Object.fromEntries(
        [
          "body",
          "#root",
          ".workshop",
          ".rail",
          ".workspace-pane",
          ".content",
          ".workbench-step",
        ].map((sel) => {
          const e = document.querySelector(sel);
          const style = e && getComputedStyle(e);
          return [
            sel,
            e && [
              e.getBoundingClientRect().toJSON(),
              style.display,
              style.gridTemplateColumns,
              style.gridColumn,
              style.width,
            ],
          ];
        }),
      ),
    ),
  );
  throw error;
} finally {
  await browser.close();
  await server.close();
}
