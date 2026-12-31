import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright-core";
import { createServer } from "vite";
import {
  fixtureMediaTypes,
  fixtureRuntimeLimits,
  fixtureEditorLimits,
} from "./fixtures/media-policy.mjs";
import { framePngFor } from "./fixtures/render-frame.mjs";
const server = await createServer({
  server: { host: "127.0.0.1", port: 0, hmr: false },
});
await server.listen();
const browser = await chromium.launch(
  process.env.WORKSHOP_CHROMIUM
    ? { executablePath: process.env.WORKSHOP_CHROMIUM, headless: true }
    : { channel: "chrome", headless: true },
);
const base = {
  sourceType: "image",
  attemptNo: 1,
  createdBy: "NT001",
  createdAt: "2026-12-31T00:00:00Z",
  updatedAt: "2026-12-31T00:00:00Z",
  canRetry: false,
  canDelete: false,
  canCancel: false,
};
let jobs = [
  {
    ...base,
    jobId: "queued",
    name: "SINGLE-Queued",
    phase: "queued",
    canCancel: true,
  },
  {
    ...base,
    jobId: "failed",
    name: "SINGLE-Failed",
    phase: "failed",
    canDelete: true,
    canRetry: true,
  },
  {
    ...base,
    jobId: "saved",
    name: "SINGLE-Saved",
    phase: "saved",
    canDelete: true,
  },
  { ...base, jobId: "registered", name: "SINGLE-Registered", phase: "saved" },
  { ...base, jobId: "running", name: "SINGLE-Running", phase: "running" },
  {
    ...base,
    jobId: "pending",
    name: "SINGLE-Pending",
    phase: "pending_review",
    canDelete: true,
  },
  {
    ...base,
    jobId: "upload-failed",
    name: "SINGLE-Upload-Failed",
    phase: "upload_failed",
    attemptNo: 0,
    canDelete: true,
  },
];
const phases = [
  "uploading",
  "upload_failed",
  "queued",
  "running",
  "pending_review",
  "failed",
  "saved",
  "discarded",
];
let readOnly = false,
  calls = [],
  failOnce = true,
  abortDelay;
const evidence = process.env.WORKSHOP_TASK_ACTION_EVIDENCE;
if (evidence) mkdirSync(evidence, { recursive: true });
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    const body = route.request().postDataJSON();
    const ok = (data) =>
      route.fulfill({ json: { code: 0, message: "Success", data } });
    if (path.endsWith("access/context"))
      return ok({
        runtimeLimits: fixtureRuntimeLimits,
        editorLimits: fixtureEditorLimits,
        actorNt: "NT001",
        actorName: "Test",
        activeTeamId: "team-1",
        isAdmin: false,
        workspaces: [
          {
            teamId: "team-1",
            teamName: "Test",
            role: { canRead: true, canEdit: !readOnly },
          },
        ],
        permissions: { canRead: true, canEdit: !readOnly },
        libraryAdmin: false,
        features: {},
        mediaLimits: {
          ...fixtureMediaTypes,
          interactiveRetryBaseSeconds: 10,
          imageMaxBytes: 10000000,
          videoMaxBytes: 200000000,
          videoMaxSeconds: 180,
        },
      });
    if (path.endsWith("job/list"))
      return ok({
        items: jobs,
        total: jobs.length,
        summary: Object.fromEntries(
          phases.map((p) => [p, jobs.filter((j) => j.phase === p).length]),
        ),
      });
    if (path.endsWith("job/detail"))
      return ok(jobs.find((j) => j.jobId === body.jobId));
    if (path.endsWith("asset/list")) return ok({ items: [], total: 0 });
    if (path.endsWith("job/preview"))
      return route.fulfill({
        contentType: "image/png",
        body: Buffer.from(framePngFor([64, 64]), "base64"),
      });
    if (path.endsWith("job/delete") || path.endsWith("job/cancel")) {
      const action = path.endsWith("job/cancel") ? "cancel" : "delete";
      calls.push({ action, body });
      if (
        jobs.find((j) => j.jobId === body.jobId)?.phase !== body.expectedPhase
      ) {
        return route.fulfill({
          json: { code: 409, message: "Task phase changed.", data: null },
        });
      }
      if (action === "delete" && body.jobId === "failed" && failOnce) {
        failOnce = false;
        return route.fulfill({
          json: { code: 409, message: "Task state changed.", data: null },
        });
      }
      if (abortDelay) await abortDelay;
      if (action === "cancel") {
        jobs = jobs.map((j) =>
          j.jobId === body.jobId
            ? {
                ...j,
                phase: "failed",
                canRetry: false,
                canCancel: false,
                canDelete: true,
                errorCode: "QUEUE_CANCELLED",
              }
            : j,
        );
        return ok({
          jobId: body.jobId,
          attemptNo: body.expectedAttemptNo,
          cancelled: true,
        });
      }
      jobs = jobs.filter((j) => j.jobId !== body.jobId);
      return ok({ jobId: body.jobId, deleted: true });
    }
    return route.fulfill({ status: 404 });
  });
  await page.goto(
    server.resolvedUrls.local[0] + "tasks?teamId=team-1&lang=zh-TW",
  );
  const row = (name) =>
    page
      .getByRole("row")
      .filter({ has: page.getByText("SINGLE-" + name, { exact: true }) });
  const danger = (name) => row(name).locator(".task-center-danger-icon");
  const modal = page.locator(".queue-task-action-modal");
  const confirm = page.getByTestId("queue-task-action-confirm");
  await danger("Queued").waitFor();
  assert.equal(await danger("Running").count(), 0);
  assert.equal(await danger("Registered").count(), 0);
  assert.equal(await danger("Pending").count(), 1);
  assert.equal(await danger("Upload-Failed").count(), 1);
  assert.equal(await danger("Saved").count(), 1);
  if (evidence) await page.screenshot({ path: evidence + "/desktop.png" });
  await danger("Failed").hover();
  const hover = await danger("Failed").evaluate((e) => {
    const style = getComputedStyle(e);
    return [style.color, style.backgroundColor];
  });
  assert.notEqual(hover[0], hover[1]);
  await danger("Failed").focus();
  assert(await danger("Failed").evaluate((e) => e === document.activeElement));
  await danger("Failed").click();
  await modal
    .getByText("刪除後無法從任務中心復原。生成的中間及最終檔案將清理。")
    .waitFor();
  assert(
    await modal
      .locator("[data-modal-cancel]")
      .evaluate((e) => e === document.activeElement),
  );
  if (evidence)
    await page.screenshot({ path: evidence + "/delete-warning.png" });
  await modal.locator("[data-modal-cancel]").click();
  assert.equal(calls.length, 0);
  await danger("Failed").click();
  await confirm.click();
  await modal.locator("[data-severity=warning]").waitFor();
  assert(await modal.isVisible());
  assert.equal(calls.length, 1);
  assert(await confirm.isDisabled(), "conflict requires fresh confirmation");
  await modal.locator("[data-modal-cancel]").click();
  await danger("Failed").click();
  await confirm.click();
  await modal.waitFor({ state: "detached" });
  await row("Failed").waitFor({ state: "detached" });
  assert.deepEqual(calls[1], calls[0]);
  await danger("Saved").click();
  await modal
    .getByText("刪除後任務及已儲存的模型將隱藏，模型檔案會保留，不會實體刪除。")
    .waitFor();
  if (evidence)
    await page.screenshot({ path: evidence + "/saved-warning.png" });
  await modal.locator("[data-modal-cancel]").click();
  await danger("Queued").click();
  await modal
    .getByText("取消尚未開始的排隊任務；已進入產生階段的任務不受影響。")
    .waitFor();
  let release;
  abortDelay = new Promise((r) => (release = r));
  await confirm.click();
  await page.locator(".queue-task-action-modal .robot-runner-live").waitFor();
  assert(await confirm.isDisabled());
  assert(await modal.locator("[data-modal-cancel]").isDisabled());
  release();
  abortDelay = undefined;
  await modal.waitFor({ state: "detached" });
  await row("Queued").getByText("已取消", { exact: true }).waitFor();
  assert.equal(calls.at(-1).action, "cancel");
  assert.deepEqual(calls.at(-1).body, {
    jobId: "queued",
    expectedAttemptNo: 1,
    expectedPhase: "queued",
  });
  await danger("Upload-Failed").click();
  await confirm.click();
  await row("Upload-Failed").waitFor({ state: "detached" });
  assert.deepEqual(calls.at(-1).body, {
    jobId: "upload-failed",
    expectedAttemptNo: 0,
    expectedPhase: "upload_failed",
  });
  await page.setViewportSize({ width: 390, height: 844 });
  const collapse = page.getByRole("button", { name: "收起選單", exact: true });
  if (await collapse.isVisible()) await collapse.click();
  await danger("Pending").waitFor();
  const overflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth >
      document.documentElement.clientWidth,
  );
  assert.equal(overflow, false);
  if (evidence) await page.screenshot({ path: evidence + "/mobile.png" });
  await danger("Pending").click();
  assert(await confirm.isVisible());
  if (evidence) await page.screenshot({ path: evidence + "/mobile-modal.png" });
  // A concurrently saved model keeps its new phase and never receives the
  // unsaved deletion confirmation semantics.
  jobs = jobs.map((j) =>
    j.jobId === "pending" ? { ...j, phase: "saved" } : j,
  );
  await confirm.click();
  await modal.locator("[data-severity=warning]").waitFor();
  assert.equal(calls.at(-1).body.expectedPhase, "pending_review");
  assert(await confirm.isDisabled(), "stale confirmation must be reopened");
  await modal.locator("[data-modal-cancel]").click();
  await danger("Pending").click();
  await modal
    .getByText("刪除後任務及已儲存的模型將隱藏，模型檔案會保留，不會實體刪除。")
    .waitFor();
  await modal.locator("[data-modal-cancel]").click();
  readOnly = true;
  await page.reload();
  await row("Pending").waitFor();
  assert.equal(await page.locator(".task-center-danger-icon").count(), 0);
  assert.deepEqual(errors, []);
  console.log(
    "PASS task action safeguards, failure/retry, cancellation, saved warning, attempt 0, mobile and readonly",
  );
} finally {
  await browser.close();
  await server.close();
}
