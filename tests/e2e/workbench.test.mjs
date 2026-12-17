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
let removed = false;
let retried = false;
const calibrationWrites = [];
const mutations = [];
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
const owned = {
  ...asset,
  id: "owned",
  name: "Imported base",
  source: "upload",
  locked: false,
};
const articulated = {
  ...owned,
  id: "calibration",
  name: "Generated URDF",
  source: "text",
  links: ["base", "tool"],
  controls: [{ name: "J2", type: "revolute", lower: -1, upper: 1, default: 0 }],
};
const failure = { id: "same-failed-job", name: "Failed fixture", kind: "text" };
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
  if (path === "tasks") {
    const items = [
      job,
      {
        ...failure,
        status: retried ? "pending" : "failed",
        stage: retried ? "queued" : "failed",
      },
    ].filter(
      (j) =>
        !url.searchParams.get("status") ||
        j.status === url.searchParams.get("status") ||
        j.stage === url.searchParams.get("status"),
    );
    return ok({ items, total: items.length, revision });
  }
  if (path === "jobs/same-failed-job/retry") {
    retried = true;
    mutations.push(path);
    return ok({ id: failure.id, status: "pending" });
  }
  if (path === "catalog/owned/delete") {
    removed = true;
    mutations.push(route.request().postDataJSON());
    revision++;
    return ok({ id: owned.id, revision });
  }
  if (path === "catalog") {
    const items =
      url.searchParams.get("scope") === "library"
        ? [asset]
        : url.searchParams.get("scope") === "single" && !removed
          ? [owned, articulated]
          : url.searchParams.get("scope") === "single"
            ? [articulated]
            : [];
    return ok({ items, total: items.length, revision });
  }
  if (path === "drafts/calibration")
    return ok({
      asset: articulated,
      revision,
      sources: [articulated],
      scene: {
        schemaVersion: 1,
        instances: [
          {
            id: "cal",
            assetId: articulated.id,
            assetVersion: 1,
            name: articulated.name,
            positionMm: [0, 0, 0],
            rotationDeg: [0, 0, 0],
            dimensionsMm: [30, 20, 10],
            parentId: "",
            linkId: "",
            joints: {
              J2: calibrationWrites.at(-1)?.scene.instances[0].joints.J2 ?? 0.4,
            },
          },
        ],
      },
    });
  if (path === "drafts/save") {
    const save = route.request().postDataJSON();
    calibrationWrites.push(save);
    return ok({ id: articulated.id, revision: ++revision });
  }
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
  if (
    path.startsWith("jobs/job/preview/") ||
    path.startsWith("thumb/") ||
    path === "preview/a/iso"
  )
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
  for (let i = 0; i < 2; i++) {
    await button("查看 Demo arm 规格").click();
    await button(
      "加入本次组装",
      page.getByRole("dialog", { name: "Demo arm" }),
    ).click();
  }
  await button("工作台", nav).click();
  assert.match(
    await page.locator(".prepared-summary summary").innerText(),
    /2 项/,
  );
  await button("3D 编辑器", nav).click();
  await page.locator(".surface img").first().waitFor();
  const toolbar = page.getByRole("toolbar", { name: "画布工具" });
  await toolbar.getByRole("button", { name: "移动", exact: true }).click();
  assert.equal(
    await toolbar
      .getByRole("button", { name: "移动", exact: true })
      .getAttribute("aria-pressed"),
    "true",
  );
  await page.keyboard.press("r");
  assert.equal(
    await toolbar
      .getByRole("button", { name: "旋转", exact: true })
      .getAttribute("aria-pressed"),
    "true",
  );
  await page.keyboard.press("m");
  await page.locator(".reading").waitFor();
  assert.match(await page.locator(".reading").innerText(), /选择第一点/);
  await page.keyboard.press("v");
  assert.equal(
    await toolbar
      .getByRole("button", { name: "选择 / 环视", exact: true })
      .getAttribute("aria-pressed"),
    "true",
  );
  await page.getByRole("button", { name: "立方体 · 俯视" }).focus();
  await page.keyboard.press("Enter");
  await page
    .getByRole("group", { name: "画布缩放" })
    .getByRole("button", { name: "放大", exact: true })
    .click();
  assert.equal(requested.filter((path) => path === "drafts/a").length, 1);
  await button("收起场景与模型库").click();
  assert.equal(await page.locator("#studio-tree").isVisible(), false);
  assert.equal(await page.locator("#studio-properties").isVisible(), true);
  await button("预览").click();
  assert.equal(await page.locator("#studio-properties").isVisible(), false);
  await button("退出预览").click();
  assert.equal(await page.locator("#studio-tree").isVisible(), false);
  assert.equal(await page.locator("#studio-properties").isVisible(), true);
  await button("展开场景与模型库").click();
  await page
    .locator("#studio-tree")
    .getByRole("button", { name: "Demo arm", exact: true })
    .first()
    .click();
  await button("复制").click();
  const editorNav = page.getByRole("navigation", { name: "编辑器主菜单" });
  assert.equal(await editorNav.getByRole("button").count(), 6);
  page.once("dialog", (dialog) => dialog.dismiss());
  await button("任务中心", editorNav).click();
  assert.equal(await page.locator(".studio").count(), 1);
  page.once("dialog", (dialog) => dialog.accept());
  await button("任务中心", editorNav).click();
  await button("重试").click();
  await page
    .getByRole("row")
    .filter({ hasText: "Failed fixture" })
    .getByText("排队中", { exact: true })
    .waitFor();
  assert.deepEqual(mutations, ["jobs/same-failed-job/retry"]);
  await button("查看结果").click();
  const result = page.getByRole("region", { name: "六向预览" });
  await page
    .locator(".workspace-crumb")
    .getByText("生成结果", { exact: true })
    .waitFor();
  const details = page.locator(".task-result-details");
  assert.equal(await details.getAttribute("open"), null);
  await details.getByText("任务详情", { exact: true }).click();
  assert.equal(await details.locator("dd").first().innerText(), job.id);
  await details.getByText("任务详情", { exact: true }).click();
  const leftPanel = await result.boundingBox();
  const rightPanel = await page.locator(".result-decision").boundingBox();
  assert.ok(
    Math.abs(leftPanel.height - rightPanel.height) <= 1 &&
      leftPanel.width > rightPanel.width,
  );
  const tile = await result
    .locator(".task-preview-media")
    .first()
    .boundingBox();
  assert.ok(
    Math.abs(tile.width - tile.height) <= 1,
    "result tile remains square before and after images load",
  );
  for (const [view, label] of [
    ["front", "正面"],
    ["back", "背面"],
    ["left", "左侧"],
    ["right", "右侧"],
    ["top", "顶部"],
    ["bottom", "底部"],
  ]) {
    await button("放大" + label, result).click();
    await page
      .getByRole("dialog", { name: label + "预览" })
      .locator("img")
      .and(page.locator('[src$="/' + view + '"]'))
      .waitFor();
    await button("返回六向预览").click();
  }
  await button("仅保存").click();
  await page.getByRole("heading", { name: "我的模型" }).waitFor();
  assert.deepEqual(
    [...new Set(previewed)],
    ["front", "back", "left", "right", "top", "bottom"],
  );
  assert.equal(decisions.length, 1);
  assert.equal(decisions[0].name, "Fab gripper");
  assert.equal(decisions[0].expectedRevision, revision);
  const card = page.locator("article.card").filter({
    has: page.getByRole("heading", { name: owned.name, exact: true }),
  });
  await button("删除 " + owned.name, card).click();
  const confirm = page.getByRole("dialog", { name: "删除", exact: true });
  await button("取消", confirm).click();
  assert.equal(mutations.length, 1, "cancelling must not write");
  await button("删除 " + owned.name, card).click();
  await button("确认删除", confirm).click();
  await card.waitFor({ state: "detached" });
  assert.equal(mutations[1].expectedRevision, 1);
  assert.ok(mutations[1].requestId);
  const native = page.locator("article.card").filter({
    has: page.getByRole("heading", { name: articulated.name, exact: true }),
  });
  await button("尺寸校准", native).click();
  const joint = page.getByRole("slider", { name: "J2" });
  assert.equal(
    Number(await joint.inputValue()),
    0.4,
    "stored pose seeds single calibration",
  );
  await joint.focus();
  await page.keyboard.press("End");
  await button("保存").click();
  await native.waitFor();
  assert.equal(calibrationWrites.length, 1);
  assert.equal(calibrationWrites[0].kind, "single");
  assert.equal(calibrationWrites[0].scene.instances[0].joints.J2, 1);
  assert.equal(
    "dimensionsMm" in calibrationWrites[0].scene.instances[0],
    false,
    "joint-only save does not mutate calibration",
  );
  await button("尺寸校准", native).click();
  assert.equal(
    Number(await joint.inputValue()),
    1,
    "reopening uses the new pose",
  );
  await button("返回").click();
  assert.deepEqual(pageErrors, []);
  await page.setViewportSize({ width: 390, height: 780 });
  await button("工作台", nav).click();
  await page.locator(".workbench-step").last().waitFor();
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  const demoLink = page.getByRole("link", { name: "播放操作演示" });
  await demoLink.waitFor();
  assert.equal(
    await page.getByRole("link", { name: "播放操作演示" }).count(),
    1,
  );
  assert.ok(
    (await demoLink.boundingBox()).y < 200,
    "demo entry above workbench cards",
  );
  const popupWait = page.waitForEvent("popup");
  await demoLink.focus();
  await page.keyboard.press("Enter");
  const demo = await popupWait;
  await demo.getByRole("region", { name: "完整流程演示" }).waitFor();
  assert.equal(
    await demo.locator("body").getAttribute("data-demo-playing"),
    null,
  );
  await demo.close();
  await button("3D 编辑器", nav).click();
  const viewport = page.locator(".viewport");
  await viewport.locator(".surface").waitFor();
  assert.equal(await page.locator("#studio-tree").isVisible(), false);
  assert.equal(await page.locator("#studio-properties").isVisible(), false);
  const phoneBefore = await viewport.boundingBox();
  assert.ok(phoneBefore.width >= 300 && phoneBefore.height >= 600);
  await button("展开场景与模型库").click();
  assert.equal(await page.locator("#studio-tree").isVisible(), true);
  assert.deepEqual(
    await viewport.boundingBox(),
    phoneBefore,
    "phone side panel must not shrink canvas",
  );
  await button("展开属性栏").click();
  assert.equal(await page.locator("#studio-properties").isVisible(), true);
  assert.deepEqual(await viewport.boundingBox(), phoneBefore);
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
