import {
  fixtureRuntimeLimits,
  fixtureEditorLimits,
} from "./fixtures/media-policy.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { createServer } from "vite";
const server = await createServer({
  server: { host: "127.0.0.1", port: 0, hmr: false },
});
await server.listen();
const browser = await chromium.launch(
  process.env.WORKSHOP_CHROMIUM
    ? { executablePath: process.env.WORKSHOP_CHROMIUM, headless: true }
    : { channel: "chrome", headless: true },
);
const lists = [],
  retries = [];
let phase = "failed",
  attemptNo = 1,
  release;
const gate = new Promise((r) => (release = r));
const job = () => ({
  jobId: "job-1",
  name: "SINGLE-Test",
  sourceType: "image",
  phase,
  attemptNo,
  createdBy: "NT001",
  createdAt: "2026-12-29T00:00:00Z",
  updatedAt: "2026-12-29T00:00:00Z",
  canRetry: phase === "failed",
  availableViews: [],
});
const summary = () => ({
  uploading: 0,
  upload_failed: 0,
  queued: Number(phase === "queued"),
  running: 0,
  pending_review: 0,
  failed: Number(phase === "failed"),
  saved: 0,
  discarded: 0,
});
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  await page.route("**/api/**", async (route) => {
    let path = new URL(route.request().url()).pathname;
    let body = route.request().postDataJSON();
    const ok = (data) =>
      route.fulfill({ json: { code: 0, message: "Success", data } });
    if (path.endsWith("access/context"))
      return ok({
        runtimeLimits: fixtureRuntimeLimits,
        editorLimits: fixtureEditorLimits,
        actorNt: "NT001",
        isAdmin: false,
        activeTeamId: "team-1",
        workspaces: [
          {
            teamId: "team-1",
            teamName: "Test",
            role: { canRead: true, canEdit: true },
          },
        ],
        permissions: { canRead: true, canEdit: true },
        libraryAdmin: false,
      });
    if (path.endsWith("job/list")) {
      lists.push(body);
      return ok({ items: [job()], total: 18, summary: summary() });
    }
    if (path.endsWith("job/detail")) return ok(job());
    if (path.endsWith("job/retry")) {
      retries.push(body);
      if (retries.length === 1) {
        await gate;
        return route.fulfill({ status: 503, body: "Lost retry receipt" });
      }
      phase = "queued";
      attemptNo = 2;
      return ok({ jobId: "job-1", phase, attemptNo });
    }
    if (path.endsWith("asset/list")) return ok({ items: [], total: 0 });
    return route.fulfill({ status: 404 });
  });
  await page.goto(server.resolvedUrls.local[0] + "tasks?teamId=team-1");
  const waitList = async (fn) => {
    for (let i = 0; i < 40; i++) {
      if (lists.some(fn)) return;
      await page.waitForTimeout(100);
    }
    throw Error("missing expected list filter " + JSON.stringify(lists));
  };
  await page.locator(".task-center-review").waitFor();
  await page.getByRole("button", { name: "失敗 1", exact: true }).click();
  await waitList((b) => b.phase === "failed");
  await page.locator(".task-center-search input").fill("Test");
  await page.locator(".task-center-search-submit").click();
  await waitList((b) => b.keyword === "Test" && b.phase === "failed");
  const text = page.getByRole("radio", { name: "Text", exact: true });
  await text.click();
  await waitList((b) => b.sourceType === "text" && b.keyword === "Test");
  await text.press("Home");
  await waitList(
    (b) => !b.sourceType && b.keyword === "Test" && b.phase === "failed",
  );
  await page.locator(".task-center-review").click();
  const retry = page.locator(".queue-retry-button");
  await retry.waitFor();
  await retry.click();
  await page.locator(".stage-queue-review .robot-runner-live").waitFor();
  assert(await retry.isDisabled());
  release();
  await page.locator(".stage-queue-review [role=alert]").waitFor();
  assert(await retry.isEnabled());

  await retry.click();
  await page.locator(".queue-retry-button").waitFor({ state: "detached" });
  await page
    .locator(".stage-queue-review")
    .getByText("排隊中", { exact: true })
    .waitFor();
  assert.equal(retries.length, 2);
  assert.deepEqual(retries[0], retries[1]);
  assert.equal(retries[0].expectedAttemptNo, 1);
  assert.equal(retries[0].jobId, "job-1");
  assert.match(retries[0].requestId, /^[0-9a-f-]{36}$/);

  console.log(
    "PASS supplemental queue real Chromium: status/search/source filters, keyboard source Home, retry busy disabled + robot, lost receipt error + same ID, successful queue attempt 2.",
  );
} finally {
  await browser.close();
  await server.close();
}
