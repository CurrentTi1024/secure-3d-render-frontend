import {
  fixtureRuntimeLimits,
  fixtureEditorLimits,
} from "./fixtures/media-policy.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { createServer } from "vite";
const server = await createServer({ server: { host: "127.0.0.1", port: 0 } });
await server.listen();
const browser = await chromium.launch(
  process.env.WORKSHOP_CHROMIUM
    ? { headless: true, executablePath: process.env.WORKSHOP_CHROMIUM }
    : { headless: true, channel: "chrome" },
);
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
let actor = "A",
  display = "Alice",
  responseHeaders = true,
  deny = false,
  unblock;
const calls = [];
let held = false;
const own = { canRead: true, canEdit: true, canSubmitRegistration: true };
try {
  await page.route("**/runtime-config.js", (r) =>
    r.fulfill({
      contentType: "application/javascript",
      body: 'window.workshopDeployment={fixtureMode:true,identityHeaders:{nt:"X-Corp-NT",name:"X-Corp-Name",id:"X-Corp-ID",department:"X-Corp-Department"}};',
    }),
  );
  await page.route("**/api/**", async (r) => {
    const route = new URL(r.request().url()).pathname;
    const selected = r.request().headers()["x-team-id"];
    calls.push({ route, actor, selected });
    const nt = actor,
      name = display;
    const headers = responseHeaders
      ? { "x-corp-nt": nt, "x-corp-name": name, "x-corp-id": "id-" + nt }
      : {};
    if (held && route.endsWith("asset/list")) {
      held = false;
      await new Promise((resolve) => (unblock = resolve));
    }
    if (deny)
      return r.fulfill({
        status: deny === "business" ? 200 : 401,
        json: { code: 401, message: "Unauthorized", data: null },
      });
    let data = { items: [], total: 0 };
    if (route.endsWith("access/context")) {
      data = {
        runtimeLimits: fixtureRuntimeLimits,
        editorLimits: fixtureEditorLimits,
        actorNt: nt,
        actorName: "Verified name",
        isAdmin: false,
        workspaces: [
          { teamId: "team-" + nt, teamName: "Team " + nt, role: own },
        ],
        activeTeamId: "team-" + nt,
        permissions: own,
        libraryAdmin: false,
      };
    }
    if (route.endsWith("job/list"))
      data = {
        items: [],
        total: 0,
        summary: {
          uploading: 0,
          upload_failed: 0,
          queued: 0,
          running: 0,
          pending_review: 0,
          failed: 0,
          saved: 0,
          discarded: 0,
        },
      };
    return r.fulfill({ headers, json: { code: 0, message: "OK", data } });
  });
  await page.goto(
    server.resolvedUrls.local[0] + "models?teamId=team-A&lang=en-US",
  );
  await page
    .locator(".workspace-actor-name")
    .filter({ hasText: "Alice" })
    .waitFor();
  const request = () =>
    page.evaluate(async () => {
      const { postWorkshop } = await import("/src/shared/stage-http.ts");
      try {
        await postWorkshop("asset/list", {});
        return "ok";
      } catch (error) {
        return error?.origin
          ? [error.origin, error.code, error.severity, error.message]
          : "cancelled";
      }
    });
  display = "Alice Updated";
  assert.equal(await request(), "ok");
  await page
    .locator(".workspace-actor-name")
    .filter({ hasText: "Alice Updated" })
    .waitFor();
  responseHeaders = false;
  display = "Wrong missing header";
  assert.equal(await request(), "ok");
  assert.equal(
    await page.locator(".workspace-actor-name").innerText(),
    "Alice Updated",
  );
  responseHeaders = true;
  display = "Alice stale";
  held = true;
  const stale = request();
  await page.waitForFunction(() => true);
  while (!unblock) await new Promise((r) => setTimeout(r, 10));
  const before = calls.length;
  actor = "B";
  display = "Bob";
  assert.equal(await request(), "cancelled");
  await page.locator(".workspace-actor-nt").filter({ hasText: "B" }).waitFor();
  assert.equal(await page.locator(".workspace-actor-name").innerText(), "Bob");
  assert.equal(
    await page
      .getByTestId("workspace-team-static")
      .getAttribute("data-workspace-id"),
    "team-B",
  );
  assert.equal(new URL(page.url()).searchParams.has("teamId"), false);
  unblock();
  assert.equal(await stale, "cancelled");
  assert.equal(await page.locator(".workspace-actor-name").innerText(), "Bob");
  assert(
    calls
      .slice(before)
      .filter((c) => c.route.endsWith("access/context"))
      .every((c) => !c.selected),
  );
  deny = true;
  const httpFailure = await request();
  assert.deepEqual(httpFailure.slice(0, 3), ["http", 401, "error"]);
  await page.locator("main[role=alert]").waitFor();
  assert.equal(
    await page.locator("main[role=alert] .robot-runner-live").count(),
    0,
  );
  assert.equal(await page.locator(".workspace-actor-name").count(), 0);
  deny = false;
  await page.reload();
  await page
    .locator(".workspace-actor-name")
    .filter({ hasText: "Bob" })
    .waitFor();
  deny = "business";
  const businessFailure = await request();
  assert.deepEqual(businessFailure, [
    "business",
    401,
    "warning",
    "Unauthorized",
  ]);
  await page.locator("main[role=alert]").waitFor();
  assert.equal(
    await page.locator("main[role=alert] .robot-runner-live").count(),
    0,
  );
  assert.equal(await page.locator(".workspace-actor-name").count(), 0);
  console.log(
    "PASS proxy response headers: verified identity display, missing headers, identity mismatch invalidates prior scope and stale requests, 401 clears identity",
  );
} finally {
  await browser.close();
  await server.close();
}
