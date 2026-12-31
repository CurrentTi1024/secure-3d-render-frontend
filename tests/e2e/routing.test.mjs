import {
  fixtureMediaTypes,
  fixtureRuntimeLimits,
  fixtureEditorLimits,
} from "./fixtures/media-policy.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { createServer } from "vite";
import { framePngFor } from "./fixtures/render-frame.mjs";
import { mkdirSync } from "node:fs";
const searchShots = process.env.WORKSHOP_SEARCH_SCREENSHOTS;
if (searchShots) mkdirSync(searchShots, { recursive: true });

const permissions = {
  canRead: true,
  canEdit: true,
  canSubmitRegistration: true,
};
const job = {
  jobId: "job-1",
  name: "SINGLE-Route fixture",
  sourceType: "text",
  phase: "pending_review",
  attemptNo: 1,
  createdBy: "fixture",
  createdAt: "2026-12-24T00:00:00Z",
  updatedAt: "2026-12-24T00:00:00Z",
  canRetry: false,
  availableViews: [],
};
const summary = {
  uploading: 0,
  upload_failed: 0,
  queued: 0,
  running: 0,
  pending_review: 1,
  failed: 0,
  saved: 0,
  discarded: 0,
};
const browser = await chromium.launch(
  process.env.WORKSHOP_CHROMIUM
    ? { executablePath: process.env.WORKSHOP_CHROMIUM, headless: true }
    : { channel: "chrome", headless: true },
);
try {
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
    const page = await context.newPage();
    const mistakes = [];
    page.on("pageerror", (error) => mistakes.push(error.message));
    await page.route("**/api/**", async (route) => {
      const request = route.request();
      const path = new URL(request.url()).pathname;
      assert.equal(request.method(), "POST");
      assert(
        path.startsWith("/api/workbench/v1/") ||
          path.startsWith("/api/image2cad/v1/"),
      );
      assert.equal(request.headers().authorization, undefined);
      const body = request.postDataJSON();
      const ok = (data) =>
        route.fulfill({ json: { code: 0, message: "OK", data } });
      const error = (message) =>
        route.fulfill({ json: { code: 404, message, data: null } });
      if (path.endsWith("access/context"))
        return ok({
          runtimeLimits: fixtureRuntimeLimits,
          editorLimits: fixtureEditorLimits,
          actorNt: "route-fixture",
          mediaLimits: {
            ...fixtureMediaTypes,
            interactiveRetryBaseSeconds: 10,
            imageMaxBytes: 10000000,
            videoMaxBytes: 200000000,
            videoMaxSeconds: 180,
          },
          isAdmin: false,
          libraryAdmin: false,
          activeTeamId: "team",
          permissions,
          workspaces: [{ teamId: "team", teamName: "Team", role: permissions }],
        });
      if (path.endsWith("job/list"))
        return ok({ items: [job], total: 1, summary });
      if (path.endsWith("job/detail"))
        return body.jobId === job.jobId ? ok(job) : error("Task not found.");
      if (path.endsWith("asset/list") || path.endsWith("config/query"))
        return ok({ items: [], total: 0, vendors: [], categories: [] });
      if (path.endsWith("editor/frame"))
        return ok({
          frameSeq: body.frameSeq,
          imageBase64: framePngFor(body.viewport),
          view: body.view,
          originalTriangles: 0,
          renderedTriangles: 0,
          approximate: false,
          spanMm: 500,
          centerMm: [0, 0, 0],
          selected: "",
          azimuth: 45,
          elevation: body.elevation,
        });
      mistakes.push("Unexpected API " + path);
      return error("Unexpected fixture route.");
    });
    try {
      page.setDefaultTimeout(12000);
      await page.goto(url("?lang=zh-TW"));
      await page.locator(".workbench-step").first().waitFor();
      const nav = page.getByRole("navigation", { name: "主選單" });
      assert(
        (
          await page.locator(".workbench-demo-link").getAttribute("href")
        ).startsWith(base + "workshop-live-demo.html?"),
      );
      assert.equal(
        (await page.request.get(url("workshop-live-demo.html"))).status(),
        200,
      );
      await page.evaluate(() => {
        window.workshopHistoryIdentity = 17;
      });
      await nav
        .getByRole("button", { name: "Image/Video to CAD", exact: true })
        .click();
      await page.waitForURL(url("generate/image?lang=zh-TW"));
      await page.locator(".generation-page").waitFor();
      await nav.getByRole("button", { name: "任務中心", exact: true }).click();
      await page.waitForURL(url("tasks?lang=zh-TW"));
      await page.locator(".task-center-review").click();
      await page.waitForURL(url("tasks/job-1?lang=zh-TW"));
      await page.locator(".stage-queue-review").waitFor();
      assert.equal(
        await page.evaluate(() => window.workshopHistoryIdentity),
        17,
      );
      await page.reload();
      await page.locator(".stage-queue-review").waitFor();
      await page.goBack();
      await page.waitForURL(url("tasks?lang=zh-TW"));
      await page.locator(".task-center").waitFor();
      assert.equal(
        await page
          .locator(".task-center-search input")
          .getAttribute("placeholder"),
        "搜尋模型名稱",
      );
      if (searchShots && base === "/")
        await page.screenshot({
          path: searchShots + "/task-search.png",
          animations: "disabled",
        });
      await page.goForward();
      await page.locator(".stage-queue-review").waitFor();
      await page.goto(url("tasks/missing?lang=zh-TW"));
      await page
        .getByText("Task not found.", { exact: true })
        .first()
        .waitFor();
      await page.goto(url("?view=workbench&tab=assembly&lang=zh-TW"));
      await page.waitForURL(url("models/assemblies?lang=zh-TW"));
      await page.locator(".stage-catalog-search input").waitFor();
      assert.equal(
        await page
          .locator(".stage-catalog-search input")
          .getAttribute("placeholder"),
        "搜尋模型名稱",
      );
      if (searchShots && base === "/")
        await page.screenshot({
          path: searchShots + "/models-search.png",
          animations: "disabled",
        });
      await page.goto(url("library?lang=zh-TW"));
      await page.locator(".stage-catalog-search input").waitFor();
      assert.equal(
        await page
          .locator(".stage-catalog-search input")
          .getAttribute("placeholder"),
        "搜尋模型名稱",
      );
      await page.locator(".stage-catalog-empty").waitFor();
      await page.getByTestId("vendor-facet-trigger").click();
      assert.equal(
        await page
          .locator(".library-facet-search input")
          .getAttribute("placeholder"),
        "搜尋廠商名稱",
      );
      if (searchShots && base === "/")
        await page.screenshot({
          path: searchShots + "/library-search.png",
          animations: "disabled",
        });
      await page.goto(url("editor/new?lang=zh-TW"));
      await page.locator(".stage-assembly-editor").waitFor();
      assert.equal(
        await page
          .locator(".stage-left-tools input")
          .getAttribute("placeholder"),
        "搜尋模型名稱",
      );
      if (searchShots && base === "/")
        await page.screenshot({
          path: searchShots + "/editor-search.png",
          animations: "disabled",
        });
      await page.reload();
      await page.locator(".stage-assembly-editor").waitFor();
      await page.goto(url("library/upload?lang=zh-TW"));
      await page.locator(".workspace-pane").waitFor();
      assert.equal(await page.locator(".library-admin-form").count(), 0);
      await page.goto(url("registration?lang=zh-TW"));
      await page.locator(".registration-preview").waitFor();
      await page.goto(url("missing-page?lang=zh-TW"));
      await page.getByRole("heading", { name: "404", exact: true }).waitFor();
      await page.getByRole("link", { name: "返回工作臺", exact: true }).click();
      await page.waitForURL(url());
      assert.deepEqual(mistakes, []);
      console.log(
        "PASS canonical routed Workshop: " +
          base +
          " (deep link, SPA history, reload, legacy redirect, admin denial, editor and 404)",
      );
    } finally {
      await context.close();
      await server.close();
    }
  }
} finally {
  await browser.close();
}
