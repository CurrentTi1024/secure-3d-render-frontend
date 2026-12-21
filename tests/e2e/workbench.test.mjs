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
const assetPreviews = [],
  previewed = [],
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
const assembled = {
  ...owned,
  id: "assembled",
  name: "Saved station",
  editable: true,
  version: 3,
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
const wheel = (surface, deltas, options = {}) =>
  surface.evaluate(
    (el, { deltas, options }) =>
      deltas.map((deltaY) => {
        const e = new WheelEvent("wheel", {
          bubbles: true,
          cancelable: true,
          deltaY,
          ...options,
        });
        el.dispatchEvent(e);
        return e.defaultPrevented;
      }),
    { deltas, options },
  );
const activeImage = (gallery) =>
  gallery.locator(".six-gallery-focused .is-current img");
const waitView = (gallery, view) =>
  activeImage(gallery)
    .and(gallery.locator("img[src*='/" + view + "']"))
    .waitFor();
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
  if (path === "library/taxonomy") return ok({ categories: [], vendors: [] });
  if (path === "catalog") {
    const items =
      url.searchParams.get("scope") === "library"
        ? [asset]
        : url.searchParams.get("scope") === "assembly"
          ? [assembled]
          : url.searchParams.get("scope") === "single" && !removed
            ? [owned, articulated]
            : url.searchParams.get("scope") === "single"
              ? [articulated]
              : [];
    if (url.searchParams.get("scope") === "single" && !removed)
      return ok({
        items: url.searchParams.get("page") === "2" ? [articulated] : items,
        total: 10,
        revision,
      });
    return ok({ items, total: items.length, revision });
  }
  if (path === "catalog/a") return ok(asset);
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
  if (
    ["preview/owned/", "preview/assembled/"].some((prefix) =>
      path.startsWith(prefix),
    )
  ) {
    assetPreviews.push([path, url.searchParams.get("v")]);
    if (path === "preview/assembled/right" && !url.searchParams.get("retry"))
      return route.fulfill({ status: 503 });
    return route.fulfill({
      contentType: "image/png",
      body: Buffer.from(png, "base64"),
    });
  }
  if (path.startsWith("jobs/job/preview/"))
    previewed.push(path.split("/").at(-1));
  if (
    path.startsWith("jobs/job/preview/") ||
    path.startsWith("thumb/") ||
    path.startsWith("preview/a/")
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
  await page.locator(".workbench-step").first().waitFor();
  assert.equal(await page.locator("html").getAttribute("lang"), "zh-TW");
  const nav = page.getByRole("navigation", { name: "主選單" });
  assert.deepEqual(await page.locator(".workbench-step h2").allTextContents(), [
    "先建立現場場景",
    "加入機械手臂及工具",
    "放進同一個場景",
    "組裝完成，前往複賽報名",
  ]);

  const rowDecoration = await page
    .locator(".workbench-step")
    .evaluateAll((rows) =>
      rows.map((row) => ({
        surface: getComputedStyle(row).backgroundColor,
        pattern: getComputedStyle(row).backgroundImage,
        decorationHidden: row
          .querySelector(".step-art")
          ?.getAttribute("aria-hidden"),
      })),
    );
  assert.equal(rowDecoration.length, 4);
  assert.ok(
    rowDecoration.every(
      ({ surface, pattern }) =>
        surface === "rgb(255, 255, 255)" && pattern === "none",
    ),
  );
  assert.ok(
    rowDecoration.every(({ decorationHidden }) => decorationHidden === "true"),
  );
  // A new visitor can follow each numbered row without needing a preselected model.
  const step = (index) =>
    page.locator('.workbench-step[data-step="' + index + '"]');
  const home = async () => {
    await button("工作臺", nav).click();
    await step("01").waitFor();
  };
  await button("Image/Video to CAD", step("01")).click();
  await page
    .getByRole("heading", { name: "用照片或影片做模型", exact: true })
    .waitFor();
  await home();
  await button("匯入現場模型", step("01")).click();
  const existing = page.getByRole("dialog", { name: "匯入模型", exact: true });
  await existing.getByLabel("模型檔案").waitFor({ state: "attached" });
  await button("取消", existing).click();
  await button(
    "Text to CAD",
    step("02").getByRole("group", { name: "夾爪／治具工具" }),
  ).click();
  await page
    .getByRole("heading", { name: "用文字做模型", exact: true })
    .waitFor();
  assert.equal(
    await page
      .getByRole("textbox", { name: "模型名稱", exact: true })
      .inputValue(),
    "晶圓邊緣夾爪",
  );
  await home();

  await button("開始組裝", step("03")).click();
  await button("新建場景", page.getByRole("dialog")).click();
  await page.locator(".studio").waitFor();
  await page.getByText("場景為空", { exact: true }).waitFor();
  await button(
    "工作臺",
    page.getByRole("navigation", { name: "編輯器主選單" }),
  ).click();
  await step("04")
    .getByRole("link", { name: "前往複賽報名", exact: true })
    .click();
  await page.getByRole("heading", { name: "複賽報名", exact: true }).waitFor();
  assert.equal(new URL(page.url()).searchParams.get("assemblyId"), null);
  await page
    .getByRole("link", { name: "開啟 3D 建模工作臺", exact: true })
    .click();
  await step("01").waitFor();

  await button("收起選單", nav).click();
  assert.equal(
    await button("展開選單", nav).getAttribute("aria-expanded"),
    "false",
  );
  await button(
    "Robot Library",
    page.getByRole("group", { name: "機械手臂工具" }),
  ).click();

  await button("檢視 Demo arm 規格").click();
  const catalogGallery = page.getByRole("dialog", { name: "Demo arm" });
  assert.deepEqual(
    await wheel(catalogGallery.locator(".six-gallery-grid"), [100]),
    [false],
  );
  await button("放大正面", catalogGallery).click();
  await waitView(catalogGallery, "front");
  assert.deepEqual(await wheel(activeImage(catalogGallery), [-120]), [true]);
  await waitView(catalogGallery, "bottom");
  await button(
    "開始組裝",
    page.getByRole("dialog", { name: "Demo arm" }),
  ).click();
  await page.locator(".surface img").first().waitFor();
  const tree = page.locator("#studio-tree");
  const leftHeading = await tree.locator(":scope > h3").boundingBox();
  const rightHeading = await page
    .locator("#studio-properties > h3")
    .boundingBox();
  assert.equal(rightHeading.y, leftHeading.y);
  assert.equal(rightHeading.height, leftHeading.height);
  const editorArms = tree.locator('details[data-category="arm"]');
  await editorArms.locator("summary").click();
  await editorArms
    .getByRole("button", { name: "Demo arm", exact: true })
    .click();

  const editorGallery = page.locator("#studio-catalog-preview");
  await editorGallery.getByRole("heading", { name: "Demo arm" }).waitFor();
  await editorGallery
    .getByRole("button", { name: "背面", exact: true })
    .click();
  await editorGallery.locator("img[src*='/preview/a/back?v=1']").waitFor();
  assert.equal(await page.getByRole("dialog", { name: "Demo arm" }).count(), 0);
  assert.ok(await tree.isVisible());
  await button("加入組裝", editorGallery).click();
  await tree.getByRole("button", { name: "Demo arm 2", exact: true }).waitFor();
  const toolbar = page.getByRole("toolbar", { name: "畫布工具" });
  await toolbar.getByRole("button", { name: "移動", exact: true }).click();
  assert.equal(
    await toolbar
      .getByRole("button", { name: "移動", exact: true })
      .getAttribute("aria-pressed"),
    "true",
  );
  await page.keyboard.press("r");
  assert.equal(
    await toolbar
      .getByRole("button", { name: "旋轉", exact: true })
      .getAttribute("aria-pressed"),
    "true",
  );
  await page.keyboard.press("m");
  await page.locator(".reading").waitFor();
  assert.match(await page.locator(".reading").innerText(), /選擇第一點/);
  await page.keyboard.press("v");
  assert.equal(
    await toolbar
      .getByRole("button", { name: "選擇 / 環視", exact: true })
      .getAttribute("aria-pressed"),
    "true",
  );
  await page.getByRole("button", { name: "立方體 · 俯視" }).focus();
  await page.keyboard.press("Enter");
  await page
    .getByRole("group", { name: "畫布縮放" })
    .getByRole("button", { name: "放大", exact: true })
    .click();
  assert.equal(requested.filter((path) => path === "drafts/a").length, 2);
  await button("收起場景與模型庫").click();
  assert.equal(await page.locator("#studio-tree").isVisible(), false);
  assert.equal(await page.locator("#studio-properties").isVisible(), true);
  await button("預覽").click();
  assert.equal(await page.locator("#studio-properties").isVisible(), false);
  await button("退出預覽").click();
  assert.equal(await page.locator("#studio-tree").isVisible(), false);
  assert.equal(await page.locator("#studio-properties").isVisible(), true);
  await button("展開場景與模型庫").click();
  await page
    .locator("#studio-tree")
    .getByRole("button", { name: "Demo arm", exact: true })
    .first()
    .click();
  await button("複製").click();
  const editorNav = page.getByRole("navigation", { name: "編輯器主選單" });
  assert.equal(await editorNav.getByRole("button").count(), 6);
  page.once("dialog", (dialog) => dialog.dismiss());
  await button("任務中心", editorNav).click();
  assert.equal(await page.locator(".studio").count(), 1);
  page.once("dialog", (dialog) => dialog.accept());
  await button("任務中心", editorNav).click();
  await button("重試").click();
  await page
    .getByRole("row")
    .filter({ hasText: "Failed fixture" })
    .getByText("排隊中", { exact: true })
    .waitFor();
  assert.deepEqual(mutations, ["jobs/same-failed-job/retry"]);
  await button("檢視結果").click();
  const result = page.getByRole("region", { name: "六向預覽" });
  await page
    .locator(".workspace-crumb")
    .getByText("產生結果", { exact: true })
    .waitFor();
  const details = page.locator(".task-result-details");
  assert.equal(await details.getAttribute("open"), null);
  await details.getByText("任務詳情", { exact: true }).click();
  assert.equal(await details.locator("dd").first().innerText(), job.id);
  await details.getByText("任務詳情", { exact: true }).click();
  const leftPanel = await result.boundingBox();
  const rightPanel = await page.locator(".result-decision").boundingBox();
  assert.ok(
    Math.abs(leftPanel.height - rightPanel.height) <= 1 &&
      leftPanel.width > rightPanel.width,
  );
  const tile = await result.locator(".six-gallery-media").first().boundingBox();
  assert.ok(
    Math.abs(tile.width - tile.height) <= 1,
    "result tile remains square before and after images load",
  );

  await button("放大正面", result).click();
  const generated = page.getByRole("dialog", {
    name: job.name + " · 六視角預覽",
  });

  await waitView(generated, "front");
  assert.deepEqual(
    await wheel(activeImage(generated), [120], { ctrlKey: true }),
    [false],
  );
  assert.deepEqual(await wheel(activeImage(generated), [2], { deltaX: 100 }), [
    false,
  ]);
  assert.deepEqual(await wheel(generated.locator(".detail > .line"), [120]), [
    false,
  ]);
  await activeImage(generated).hover();
  const scrollBefore = await page.evaluate(() => window.scrollY);
  await page.mouse.wheel(0, 120);
  await waitView(generated, "back");
  assert.equal(await page.evaluate(() => window.scrollY), scrollBefore);
  await page.mouse.wheel(0, -120);
  await waitView(generated, "front");
  for (const [id, label] of [
    ["back", "背面"],
    ["left", "左側"],
    ["right", "右側"],
    ["top", "頂部"],
    ["bottom", "底部"],
  ]) {
    await button("檢視" + label, generated).click();
    await generated
      .getByRole("img", { name: job.name + " · " + label })
      .and(generated.locator('img[src$="/' + id + '"]'))
      .waitFor();
    assert.equal(
      await generated
        .locator(".six-gallery-focused .six-gallery-view:not(.is-current)")
        .count(),
      5,
    );
  }
  assert.equal(await button("返回六向預覽", generated).count(), 0);
  await generated.getByTitle("回到六視角總覽", { exact: true }).click();
  assert.equal(
    await generated
      .locator(".six-gallery-grid:not(.six-gallery-focused) button")
      .count(),
    6,
  );
  await page.keyboard.press("Escape");
  await button("僅儲存").click();
  await page.getByRole("heading", { name: "我的模型" }).waitFor();
  assert.deepEqual(
    [...new Set(previewed.filter((view) => view !== "iso"))],
    ["front", "back", "left", "right", "top", "bottom"],
  );
  assert.equal(decisions.length, 1);
  assert.equal(decisions[0].name, "SINGLE-Fab gripper");
  assert.equal(decisions[0].expectedRevision, revision);
  const card = page.locator("article.card").filter({
    has: page.getByRole("heading", { name: owned.name, exact: true }),
  });
  const pager = page.getByRole("navigation", { name: "分頁" });
  const bounds = await pager.boundingBox();
  assert.ok(bounds.width < 250);
  await button("下一頁", pager).click();
  await pager.getByText("2 / 2").waitFor();
  assert.ok(await button("下一頁", pager).isDisabled());
  await button("上一頁", pager).click();
  await pager.getByText("1 / 2").waitFor();
  assert.ok(await button("上一頁", pager).isDisabled());
  await button("預覽 " + owned.name, card).click();
  const views = page.getByRole("dialog", { name: owned.name });
  const modal = await views.boundingBox();
  assert.ok(Math.abs(modal.width - 1440 * 0.8) < 1);

  await button("放大底部", views).click();
  await views.getByRole("img", { name: owned.name + " · 底部" }).waitFor();
  const focused = views.locator(".six-gallery-focused");
  const largeBox = await focused.locator(".is-current").boundingBox();
  const thumbnailBox = await button("檢視正面", views).boundingBox();
  assert.ok(
    largeBox.x + largeBox.width < thumbnailBox.x &&
      largeBox.height > 4 * thumbnailBox.height,
  );

  assert.deepEqual(
    await wheel(activeImage(views), [5, 5, 6, 9, 9, 9, 9, 9, 9]),
    Array(9).fill(true),
  );
  await waitView(views, "front");
  await button("檢視背面", views).click();
  await waitView(views, "back");
  await button("檢視正面", views).click();
  await waitView(views, "front");
  assert.equal(
    await views
      .locator(".six-gallery-focused .six-gallery-view:not(.is-current)")
      .count(),
    5,
  );
  assert.equal(await button("返回六視角", views).count(), 0);
  await views.getByTitle("回到六視角總覽", { exact: true }).click();
  assert.equal(
    await button("放大正面", views).evaluate(
      (el) => el === document.activeElement,
    ),
    true,
  );
  await page.keyboard.press("Escape");
  assert.equal(await views.count(), 0);
  await page.getByRole("radio", { name: "組裝模型", exact: true }).click();
  const assemblyCard = page.locator("article.card").filter({
    has: page.getByRole("heading", { name: assembled.name, exact: true }),
  });
  await assemblyCard.waitFor();
  const assemblyBefore = await assemblyCard.boundingBox();
  const imageBefore = await assemblyCard
    .locator(".model-card-media")
    .boundingBox();
  await assemblyCard.hover();
  await page.waitForFunction(() =>
    Array.from(document.querySelectorAll("article.card")).some(
      (card) =>
        card.matches(":hover") &&
        getComputedStyle(card).backgroundColor === "rgb(244, 248, 255)",
    ),
  );
  assert.deepEqual(await assemblyCard.boundingBox(), assemblyBefore);
  assert.deepEqual(
    await assemblyCard.locator(".model-card-media").boundingBox(),
    imageBefore,
  );
  await button("挑選參賽", assemblyCard).click();
  const pick = page.getByRole("region", { name: "前往複賽報名", exact: true });
  await pick.getByRole("link", { name: "確認", exact: true }).waitFor();
  const afterPick = await assemblyCard.boundingBox();
  assert.deepEqual(
    [afterPick.width, afterPick.height],
    [assemblyBefore.width, assemblyBefore.height],
    "selecting a submission must not stretch its catalog card",
  );
  assert.equal(await page.getByRole("dialog").count(), 0);
  await button("取消", pick).click();
  await pick.waitFor({ state: "detached" });
  await button("預覽 " + assembled.name).click();
  const assemblyViews = page.getByRole("dialog", { name: assembled.name });
  await assemblyViews.getByText("此視角暫不可用 · 重試").waitFor();
  await button("重試右側", assemblyViews).click();
  await button("放大右側", assemblyViews).waitFor();
  await button("放大底部", assemblyViews).click();
  await assemblyViews
    .getByRole("img", { name: assembled.name + " · 底部" })
    .waitFor();
  await page.keyboard.press("Escape");
  const actualViews = ["front", "back", "left", "right", "top", "bottom"];
  for (const a of [owned, assembled]) {
    assert.deepEqual(
      [
        ...new Set(
          assetPreviews
            .filter(
              ([p, v]) =>
                p.startsWith("preview/" + a.id + "/") &&
                v === String(a.version),
            )
            .map(([p]) => p.split("/").at(-1)),
        ),
      ],
      actualViews,
    );
  }
  await page.getByRole("radio", { name: "單體模型", exact: true }).click();
  await button("刪除 " + owned.name, card).click();
  const confirm = page.getByRole("dialog", { name: "刪除", exact: true });
  await button("取消", confirm).click();
  assert.equal(mutations.length, 1, "cancelling must not write");
  await button("刪除 " + owned.name, card).click();
  await button("確認刪除", confirm).click();
  await card.waitFor({ state: "detached" });
  assert.equal(mutations[1].expectedRevision, 1);
  assert.ok(mutations[1].requestId);
  const native = page.locator("article.card").filter({
    has: page.getByRole("heading", { name: articulated.name, exact: true }),
  });
  await button("尺寸校正", native).click();
  const joint = page.getByRole("slider", { name: "J2" });
  assert.equal(
    Number(await joint.inputValue()),
    0.4,
    "stored pose seeds single calibration",
  );
  await joint.focus();
  await page.keyboard.press("End");
  await button("儲存").click();
  await native.waitFor();
  assert.equal(calibrationWrites.length, 1);
  assert.equal(calibrationWrites[0].kind, "single");
  assert.equal(calibrationWrites[0].scene.instances[0].joints.J2, 1);
  assert.equal(
    "dimensionsMm" in calibrationWrites[0].scene.instances[0],
    false,
    "joint-only save does not mutate calibration",
  );
  await button("尺寸校正", native).click();
  assert.equal(
    Number(await joint.inputValue()),
    1,
    "reopening uses the new pose",
  );
  await button("返回").click();
  assert.deepEqual(pageErrors, []);
  await page.setViewportSize({ width: 390, height: 780 });
  await button("工作臺", nav).click();
  await page.locator(".workbench-step").last().waitFor();
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  const demoLink = page.getByRole("link", { name: "播放操作示範" });
  await demoLink.waitFor();
  assert.equal(
    await page.getByRole("link", { name: "播放操作示範" }).count(),
    1,
  );
  assert.ok(
    (await demoLink.boundingBox()).y < 200,
    "demo entry above workbench cards",
  );

  assert.equal(await demoLink.getAttribute("target"), null);
  const demoWait = page.waitForURL(
    (url) =>
      url.pathname.endsWith("/workshop-live-demo.html") &&
      url.searchParams.get("demo") === "1" &&
      url.searchParams.get("from") === "workbench",
  );
  await demoLink.focus();
  await page.keyboard.press("Enter");
  await demoWait;
  await page.getByRole("region", { name: "完整流程示範" }).waitFor();
  assert.equal(
    await page.locator("body").getAttribute("data-demo-playing"),
    null,
  );
  const exitWait = page.waitForURL(server.resolvedUrls.local[0]);
  await button("結束示範").click();
  await exitWait;
  await nav.waitFor();
  await button("3D 編輯器", nav).click();
  await button("新建場景").click();
  const viewport = page.locator(".viewport");
  await viewport.getByText("加入第一個模型", { exact: true }).waitFor();
  assert.equal(await page.locator("#studio-tree").isVisible(), false);
  assert.equal(await page.locator("#studio-properties").isVisible(), false);
  const phoneBefore = await viewport.boundingBox();
  assert.ok(phoneBefore.width >= 300 && phoneBefore.height >= 600);
  await button("展開場景與模型庫").click();
  assert.equal(await page.locator("#studio-tree").isVisible(), true);
  assert.deepEqual(
    await viewport.boundingBox(),
    phoneBefore,
    "phone side panel must not shrink canvas",
  );
  await button("展開屬性欄").click();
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
