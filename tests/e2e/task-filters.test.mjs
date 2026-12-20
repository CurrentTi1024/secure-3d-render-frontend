import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright-core";
import { createServer } from "vite";

const server = await createServer({ server: { host: "127.0.0.1", port: 0 } });
await server.listen();
const origin = server.resolvedUrls.local[0];
const browser = await chromium.launch({ channel: "chrome", headless: true });
const shots = fs.mkdtempSync(path.join(os.tmpdir(), "workshop-task-filters-"));
const reports = [
  ...Array.from({ length: 10 }, (_, i) => ({
    id: "text-" + i,
    name: "文字零件 " + (i + 1),
    kind: "text",
    status: "saved",
  })),
  {
    id: "image-1",
    name: "影像原始稿",
    modelName: "晶圓工站模型",
    kind: "image",
    status: "saved",
  },
  {
    id: "image-2",
    name: "影片原始稿",
    modelName: "量測工作站",
    kind: "image",
    status: "ready",
  },
  {
    id: "text-rename",
    name: "文字原始稿",
    modelName: "精密晶圓治具",
    kind: "text",
    status: "saved",
  },
  { id: "text-error", name: "文字零件異常", kind: "text", status: "failed" },
].map((report) => ({ ...report, stage: report.status }));

const queries = [];
let releaseOld;
const holdOld = new Promise((done) => {
  releaseOld = done;
});
async function setFixture(context) {
  await context.route("**/api/**", async (route) => {
    const request = new URL(route.request().url());
    const reply = (data) =>
      route.fulfill({ json: { code: 0, message: "", data } });
    if (request.pathname === "/api/access") return reply({ role: "owner" });
    if (request.pathname === "/api/tasks") {
      const params = request.searchParams;
      const source = params.get("source"),
        query = (params.get("query") ?? "").toLowerCase();
      const status = params.get("status"),
        page = Number(params.get("page") || 1);
      queries.push({ source, query, status, page });
      if (source === "image" && query === "精密") await holdOld;
      const scoped = reports.filter(
        (job) =>
          (!source || job.kind === source) &&
          (!query ||
            [job.name, job.modelName].some((name) =>
              name?.toLowerCase().includes(query),
            )),
      );
      const counts = { "": scoped.length, saved: 0, ready: 0, failed: 0 };
      for (const job of scoped) counts[job.status]++;
      const matches = scoped.filter((job) => !status || job.status === status);
      return reply({
        items: matches.slice((page - 1) * 9, page * 9),
        total: matches.length,
        counts,
        activeTotal: 0,
        revision: 1,
      });
    }
    return reply({ items: [], total: 0, revision: 1 });
  });
}
const btn = (scope, name) => scope.getByRole("button", { name, exact: true });
async function enter(page, mobile = false, language = "zh-TW") {
  page.setDefaultTimeout(6500);
  await page.goto(origin + "?lang=" + language);
  if (mobile) await page.locator(".rail-brand button").first().click();
  await btn(
    page.getByRole("navigation"),
    language === "ar-SA" ? "قائمة المهام" : "任務中心",
  ).click();
}

try {
  const desktop = await browser.newContext({
    viewport: { width: 1440, height: 900 },
  });
  await setFixture(desktop);
  const page = await desktop.newPage();
  await enter(page);
  const table = page.locator(".task-center");
  const rows = table.locator("tbody tr");
  await table.getByText("文字零件 1", { exact: true }).waitFor();
  assert.equal(await rows.count(), 9);
  const statuses = table.getByRole("group", { name: "任務狀態", exact: true });
  const source = table.getByRole("radiogroup", { name: "來源", exact: true });
  const search = table.getByRole("searchbox");
  const image = source.getByRole("radio", { name: "圖片 / 影片", exact: true });
  const sourceBoxes = await Promise.all([
    statuses.boundingBox(),
    search.boundingBox(),
    source.boundingBox(),
  ]);
  assert.ok(
    sourceBoxes[0].x < sourceBoxes[1].x && sourceBoxes[1].x < sourceBoxes[2].x,
  );
  assert.ok(
    Math.abs(sourceBoxes[0].y - sourceBoxes[1].y) < 5,
    "desktop layout stays on one row",
  );
  await btn(table, "下一頁").click();
  await table.getByText("精密晶圓治具", { exact: true }).waitFor();
  await image.click();
  await table.getByText("晶圓工站模型", { exact: true }).waitFor();
  assert.deepEqual(queries.at(-1), {
    source: "image",
    query: "",
    status: "",
    page: 1,
  });
  assert.deepEqual(await rows.locator(".task-center-name").allTextContents(), [
    "晶圓工站模型",
    "量測工作站",
  ]);
  await statuses.getByRole("button", { name: /已儲存/ }).click();
  await table
    .getByText("量測工作站", { exact: true })
    .waitFor({ state: "hidden" });
  await table.getByText("晶圓工站模型", { exact: true }).waitFor();
  assert.match(
    await statuses.getByRole("button", { name: /待儲存/ }).textContent(),
    /1$/,
  );

  await search.dispatchEvent("compositionstart");
  await search.fill("jing");
  const beforeComposition = queries.length;
  await page.waitForTimeout(220);
  assert.equal(queries.length, beforeComposition);
  await search.fill(" 晶圓 ");
  await search.dispatchEvent("compositionend");
  await page.waitForResponse(
    (r) => new URL(r.url()).searchParams.get("query") === "晶圓",
  );
  await table.getByText("晶圓工站模型", { exact: true }).waitFor();
  assert.deepEqual(queries.at(-1), {
    source: "image",
    query: "晶圓",
    status: "saved",
    page: 1,
  });
  await page.screenshot({ path: path.join(shots, "task-filters-desktop.png") });
  await image.focus();
  await page.keyboard.press("ArrowRight");
  await table.getByText("精密晶圓治具", { exact: true }).waitFor();
  assert.deepEqual(queries.at(-1), {
    source: "text",
    query: "晶圓",
    status: "saved",
    page: 1,
  });
  await source.getByRole("radio", { name: "全部", exact: true }).click();
  await table.getByText("精密晶圓治具", { exact: true }).waitFor();
  await table.getByText("晶圓工站模型", { exact: true }).waitFor();
  assert.equal(queries.at(-1).source, null);
  await search.fill("影像原始稿");
  await table.getByText("晶圓工站模型", { exact: true }).waitFor();
  await table
    .getByText("精密晶圓治具", { exact: true })
    .waitFor({ state: "hidden" });
  await search.fill("找不到");
  await table.getByText("沒有匹配的模型", { exact: true }).waitFor();
  assert.equal(await rows.count(), 0);

  await image.click();
  const old = page.waitForRequest((r) => {
    const params = new URL(r.url()).searchParams;
    return params.get("source") === "image" && params.get("query") === "精密";
  });
  await search.fill("精密");
  await old;
  await table
    .getByRole("status")
    .filter({ hasText: "正在讀取任務…" })
    .waitFor();
  const text = source.getByRole("radio", { name: "文字", exact: true });
  await text.click();
  await table.getByText("精密晶圓治具", { exact: true }).waitFor();
  const staleResponse = page.waitForResponse((r) => {
    const params = new URL(r.url()).searchParams;
    return params.get("source") === "image" && params.get("query") === "精密";
  });
  releaseOld();
  await staleResponse;
  assert.equal(
    await source.getByRole("radio", { checked: true }).innerText(),
    "文字",
  );
  await table.getByText("精密晶圓治具", { exact: true }).waitFor();
  assert.equal(await rows.count(), 1);

  const mobileContext = await browser.newContext({
    viewport: { width: 360, height: 800 },
    isMobile: true,
    hasTouch: true,
  });
  await setFixture(mobileContext);
  const mobile = await mobileContext.newPage();
  await enter(mobile, true);
  const mobileSource = mobile.getByRole("radiogroup", {
    name: "來源",
    exact: true,
  });
  await mobileSource
    .getByRole("radio", { name: "圖片 / 影片", exact: true })
    .click();
  await mobile.getByText("晶圓工站模型", { exact: true }).waitFor();
  assert.ok(
    await mobile.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  assert.ok(
    (await mobileSource.getByRole("radio").last().boundingBox()).height >= 44,
  );
  await mobile.screenshot({
    path: path.join(shots, "task-filters-mobile.png"),
  });

  const rtl = await mobileContext.newPage();
  await enter(rtl, true, "ar-SA");
  const rtlSources = rtl.getByRole("radiogroup", {
    name: "المصدر",
    exact: true,
  });
  const all = rtlSources.getByRole("radio", { name: "الكل", exact: true });
  const rtlImage = rtlSources.getByRole("radio", {
    name: "صورة / فيديو",
    exact: true,
  });
  assert.equal(await rtl.locator("html").getAttribute("dir"), "rtl");
  await all.focus();
  await rtl.keyboard.press("ArrowLeft");
  assert.equal(await rtlImage.getAttribute("aria-checked"), "true");
  await rtl.getByText("晶圓工站模型", { exact: true }).waitFor();
  assert.ok(
    await rtl.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await rtl.screenshot({
    path: path.join(shots, "task-filters-mobile-rtl.png"),
  });

  console.log(
    JSON.stringify({
      shots,
      composition: true,
      pagingReset: true,
      allSources: true,
      combinedQuery: true,
      scopedCounts: true,
      renamedModels: true,
      mobileNoOverflow: true,
    }),
  );
} finally {
  releaseOld();
  await browser.close();
  await server.close();
}
