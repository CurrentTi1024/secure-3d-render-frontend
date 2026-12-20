import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright-core";
import { createServer } from "vite";

const server = await createServer({ server: { host: "127.0.0.1", port: 0 } });
await server.listen();
const browser = await chromium.launch({ channel: "chrome", headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const png = {
  ready: fs.readFileSync("public/demo/text-tool.png"),
  saved: fs.readFileSync("public/demo/text-arm.png"),
};
const reports = [
  ["queued", "pending", "queued", "晶圓手臂"],
  ["running", "pending", "running", "3D 場景"],
  ["ready", "ready", "ready", "夾具外殼"],
  ["saved", "saved", "saved", "封裝模組"],
  ["discarded", "discarded", "discarded", "測試設備"],
  ["failed", "failed", "failed", "測試工站"],
].map(([id, status, stage, name]) => ({
  id,
  status,
  stage,
  name,
  kind: id === "queued" ? "image" : "text",
  ...(id === "saved"
    ? { previewAssetId: "saved-asset", previewAssetVersion: 3 }
    : {}),
}));
const imageRequests = [];
const calls = [];
let pendingListReads = 0;
let requestedFilter = "";
await page.route("**/api/**", async (route) => {
  const url = new URL(route.request().url());
  const name = url.pathname.slice(5);
  const ok = (data) => route.fulfill({ json: { code: 0, message: "", data } });
  if (name === "access") return ok({ role: "owner" });
  if (name === "tasks") {
    requestedFilter = url.searchParams.get("status") ?? "";
    const source = url.searchParams.get("source");
    const query = url.searchParams.get("query") ?? "";
    if (requestedFilter === "pending") {
      assert.equal(source, null);
      assert.equal(query, "");
      pendingListReads++;
    }
    const filtered = reports.filter(
      (job) => (!source || source === job.kind) && job.name.includes(query),
    );
    if (requestedFilter === "queued")
      await new Promise((resolve) => setTimeout(resolve, 400));
    const items = filtered.filter(
      (job) =>
        !requestedFilter ||
        job.status === requestedFilter ||
        job.stage === requestedFilter,
    );
    const counts = {
      "": filtered.length,
      pending: 0,
      queued: 0,
      running: 0,
      ready: 0,
      saved: 0,
      failed: 0,
      discarded: 0,
    };
    for (const report of filtered) {
      counts[report.status]++;
      if (report.status === "pending") counts[report.stage]++;
    }
    const start = (Number(url.searchParams.get("page")) - 1) * 9;
    return ok({
      items: items.slice(start, start + 9),
      total: items.length,
      revision: 1,
      counts,
      activeTotal: reports.filter((job) => job.status === "pending").length,
    });
  }
  if (name === "catalog") return ok({ items: [], total: 0, revision: 1 });
  if (name.includes("/preview/") || name.startsWith("thumb/")) {
    imageRequests.push(name + url.search);
    return route.fulfill({
      contentType: "image/png",
      body: name.startsWith("thumb/") ? png.saved : png.ready,
    });
  }
  if (name.includes("/sync") || name.includes("/retry")) {
    calls.push(name);
    if (name.endsWith("/sync")) {
      const job = reports.find((report) => report.id === name.split("/")[1]);
      if (job) job.status = job.stage = "ready";
    }
    return ok({});
  }
  return route.abort();
});
const url = server.resolvedUrls.local[0];
try {
  await page.clock.install();
  await page.goto(url + "?lang=zh-TW");
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "任務中心", exact: true })
    .click();
  const table = page.locator(".task-center");
  await table.getByText("夾具外殼", { exact: true }).waitFor();
  await page.waitForFunction(
    () => document.querySelector(".task-center-thumb img")?.naturalWidth > 0,
  );
  assert.equal(await table.locator("tbody tr").count(), 6);
  assert.equal(await table.locator(".task-center-filters button").count(), 7);
  await page.waitForFunction(
    () =>
      Array.from(document.querySelectorAll(".task-center-thumb img")).length ===
        2 &&
      Array.from(document.querySelectorAll(".task-center-thumb img")).every(
        (image) => image.naturalWidth > 0,
      ),
  );
  assert.deepEqual(imageRequests.toSorted(), [
    "jobs/ready/preview/iso",
    "thumb/saved-asset?v=3",
  ]);
  assert.equal(
    await table
      .locator(".task-center-status[data-status=queued]")
      .textContent(),
    "排隊中",
  );
  const running = table.locator(
    ".task-center-thumb[data-status=running] .task-robot-body",
  );
  assert.equal(
    await running.evaluate((el) => getComputedStyle(el).animationName),
    "task-robot-bob",
  );
  await page.emulateMedia({ reducedMotion: "reduce" });
  assert.equal(
    await running.evaluate((el) => getComputedStyle(el).animationName),
    "none",
  );
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const readyModel = table.locator(".task-center-model-preview");
  await readyModel.hover();
  await page.waitForFunction(
    () =>
      getComputedStyle(
        document.querySelector(".task-center-model-preview").closest("td"),
      ).backgroundColor === "rgb(237, 245, 255)",
  );
  assert.equal(
    await readyModel.evaluate(
      (node) =>
        getComputedStyle(node.querySelector(".task-center-name"))
          .textDecorationLine,
    ),
    "underline",
  );
  await readyModel.click();
  await page.locator(".task-result-heading").waitFor();
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "任務中心", exact: true })
    .click();
  await table.locator(".task-center-model-preview").waitFor();
  if (process.env.WORKSHOP_UI_CAPTURE === "1") {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "workshop-tasks-ui-"));
    await page.screenshot({ path: path.join(dir, "task-center.png") });
    console.log("Screenshot:", dir);
  }
  await table.getByRole("button", { name: /排隊中/ }).click();
  await table
    .getByRole("status")
    .filter({ hasText: "正在讀取任務…" })
    .waitFor();
  await table.getByText("晶圓手臂", { exact: true }).waitFor();
  assert.equal(requestedFilter, "queued");
  assert.equal(await table.locator("tbody tr").count(), 1);
  assert.equal(
    await table.getByRole("button", { name: /更新進度|刷新任務列表/ }).count(),
    0,
  );
  for (let i = 0; i < 9; i++)
    reports.push({
      id: "extra-" + i,
      status: "pending",
      stage: "running",
      kind: "text",
      name: "test",
    });
  const source = table.getByRole("radiogroup", { name: "來源", exact: true });
  await source.getByRole("radio", { name: "圖片 / 影片", exact: true }).click();
  await table.getByText("晶圓手臂", { exact: true }).waitFor();
  await table.getByRole("searchbox").fill("沒有這個名稱");
  await table.getByText("沒有匹配的模型", { exact: true }).waitFor();
  await page.clock.fastForward(55_000);
  assert.deepEqual(calls, []);
  const finished = page.waitForResponse(async (r) => {
    const params = new URL(r.url()).searchParams;
    if (params.get("query") !== "沒有這個名稱") return false;
    return (await r.json()).data?.activeTotal === 0;
  });
  await page.clock.fastForward(5_001);
  await finished;
  await table.getByText("沒有匹配的模型", { exact: true }).waitFor();
  assert.equal(pendingListReads, 2);
  assert.deepEqual(
    calls.toSorted(),
    reports
      .filter(
        (j) =>
          ["queued", "running"].includes(j.id) || j.id.startsWith("extra-"),
      )
      .map((j) => "jobs/" + j.id + "/sync")
      .toSorted(),
  );
  await page.clock.fastForward(120_000);
  assert.equal(pendingListReads, 2);
  reports.find((j) => j.id === "running").status = "pending";
  reports.find((j) => j.id === "running").stage = "running";
  await page.setViewportSize({ width: 390, height: 820 });
  await page.clock.install();
  await page.goto(url + "?lang=zh-TW");
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "任務中心", exact: true })
    .click();
  await table.getByText("3D 場景", { exact: true }).waitFor();
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  );
  const pendingBeforeBackground = pendingListReads;
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", {
      configurable: true,
      value: true,
    });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await page.clock.fastForward(125_000);
  assert.equal(pendingListReads, pendingBeforeBackground);
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", {
      configurable: true,
      value: false,
    });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await table
    .locator(".task-center-status[data-status=running]")
    .waitFor({ state: "hidden" });
  assert.equal(pendingListReads, pendingBeforeBackground + 1);
  await page.clock.fastForward(65_000);
  assert.equal(pendingListReads, pendingBeforeBackground + 1);
  console.log(
    "PASS: round filters, thumbnails, 60-second polling across pages with filters, terminal stop, hidden pause and resume, mobile overflow.",
  );
} finally {
  await browser.close();
  await server.close();
}
