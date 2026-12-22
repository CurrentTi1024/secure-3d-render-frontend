import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { createServer } from "vite";

const server = await createServer({
  mode: "queue-stage",
  server: { port: 0, host: "127.0.0.1" },
});
await server.listen();
const browser = await chromium.launch({
  executablePath: process.env.WORKSHOP_CHROMIUM || undefined,
  headless: true,
});
try {
  const page = await browser.newPage();
  const origin = server.resolvedUrls.local[0];
  const queueCalls = [];
  let listError;
  const subject = {
    id: "job-1",
    modelName: "SINGLE-EFEM",
    phase: "delivered",
    assetState: "pending_review",
  };
  await page.route("**/api/**", (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const ok = (data, code = 0, message = "") =>
      route.fulfill({ json: { code, message, data } });
    if (url.pathname === "/api/access") return ok({ role: "editor" });
    if (url.pathname === "/api/catalog")
      return ok({ items: [], total: 0, revision: 0 });
    const endpoint = url.pathname.split("/").at(-1);
    queueCalls.push({
      endpoint,
      method: request.method(),
      team: url.searchParams.get("teamId"),
      body: request.postDataJSON(),
    });
    if (endpoint === "list") {
      if (listError === 403)
        return route.fulfill({
          status: 403,
          json: { message: "Backend detail must not replace HTTP error" },
        });
      if (listError === 200)
        return ok(null, 40, "Not available for this team.");
      return ok({ items: [subject], nextCursor: null });
    }
    if (endpoint === "status") return ok(subject);
    if (endpoint === "summary") return ok({ pendingReview: 5, active: 0 });
    return route.fulfill({ status: 500 });
  });
  await page.goto(origin + "?teamId=team-a");
  await page.waitForFunction(() => document.body.innerText.includes("5"));
  await page.goto(origin + "tasks?teamId=team-a");
  await page.getByRole("button", { name: "SINGLE-EFEM", exact: true }).click();
  await page
    .getByText("SINGLE-EFEM: pending_review", { exact: true })
    .waitFor();
  assert.deepEqual(
    queueCalls.find((call) => call.endpoint === "status")?.body,
    { jobId: "job-1" },
  );
  await page.getByLabel("來源").selectOption("text");
  await page.getByRole("textbox").fill("Robot");
  await page.getByRole("button", { name: "搜尋", exact: true }).click();
  await page.waitForFunction(() =>
    document.body.innerText.includes("SINGLE-EFEM"),
  );
  assert(
    queueCalls.some(
      (call) =>
        call.endpoint === "list" &&
        call.body.search === "Robot" &&
        call.body.sourceType === "text",
    ),
  );
  assert(
    queueCalls.every(
      (call) =>
        call.method === "POST" &&
        call.team === "team-a" &&
        !Object.hasOwn(call.body, "teamId"),
    ),
  );
  listError = 200;
  await page.goto(origin + "tasks");
  await page
    .locator('[role="status"][data-severity="warning"]')
    .filter({ hasText: "Not available for this team." })
    .waitFor();
  assert(
    queueCalls.some((call) => call.endpoint === "list" && call.team === null),
  );
  listError = 403;
  await page.reload();
  await page
    .locator('[role="alert"][data-severity="error"]')
    .filter({ hasText: "Request failed with status code 403" })
    .waitFor();
  assert(
    !(await page
      .getByText("Backend detail must not replace HTTP error", { exact: true })
      .count()),
  );
  console.log("Queue stage browser contract passed");
} finally {
  await browser.close();
  await server.close();
}
