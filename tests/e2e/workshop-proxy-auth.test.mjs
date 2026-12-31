import {
  fixtureRuntimeLimits,
  fixtureEditorLimits,
  fixtureMediaTypes,
} from "./fixtures/media-policy.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { createServer } from "vite";
import { createServer as createHttpServer } from "node:http";
const echo = createHttpServer((request, response) => {
  request.resume();
  response.setHeader("Content-Type", "application/json");
  response.end(JSON.stringify(request.headers));
});
await new Promise((resolve) => echo.listen(0, "127.0.0.1", resolve));
process.env.WORKSHOP_IMAGE_ORIGIN = `http://127.0.0.1:${echo.address().port}`;
process.env.WORKSHOP_FIXTURE_MODE = "1";

const server = await createServer({ server: { host: "127.0.0.1", port: 0 } });
await server.listen();
const browser = await chromium.launch(
  process.env.WORKSHOP_CHROMIUM
    ? { executablePath: process.env.WORKSHOP_CHROMIUM, headless: true }
    : { channel: "chrome", headless: true },
);
const port = server.httpServer.address().port;
const origin = "http://127.0.0.1:" + port;
try {
  const context = await browser.newContext();
  await context.addCookies([
    {
      name: "fixture_session",
      value: "opaque",
      url: origin,
      httpOnly: true,
      sameSite: "Lax",
    },
  ]);
  const page = await context.newPage();
  await page.route("**/runtime-config.js", (route) =>
    route.fulfill({
      contentType: "application/javascript",
      body: 'window.workshopDeployment = { fixtureMode:true, development:true, imageCadBrowserApiKey:"test-browser" };',
    }),
  );
  const calls = [];
  let deny = false;
  await page.route("**/api/**", async (route) => {
    const headers = await route.request().allHeaders();
    const path = new URL(route.request().url()).pathname;
    calls.push({ path, headers });
    if (deny)
      return route.fulfill({
        status: 401,
        json: { code: 401, message: "Unauthorized", data: null },
      });
    return route.fulfill({
      json: {
        code: 0,
        message: "Success",
        data: {
          runtimeLimits: fixtureRuntimeLimits,
          editorLimits: fixtureEditorLimits,
          mediaLimits: {
            ...fixtureMediaTypes,
            imageMaxBytes: 10000000,
            videoMaxBytes: 200000000,
            videoMaxSeconds: 180,
            interactiveRetryBaseSeconds: 10,
          },
          actorNt: "NT001",
          isAdmin: false,
          workspaces: [],
          activeTeamId: null,
          permissions: {
            canRead: false,
            canEdit: false,
            canSubmitRegistration: false,
          },
          libraryAdmin: false,
        },
      },
    });
  });
  await page.goto(origin);
  await page.waitForFunction(
    () => document.querySelector("#root")?.children.length > 0,
  );
  assert.equal(
    await page.locator('[data-testid="fixture-identity-gate"]').count(),
    0,
  );
  assert.equal(await page.evaluate(() => window.workshopIdentity), undefined);
  await page.evaluate(async () => {
    const { postWorkshop } = await import("/src/shared/stage-http.ts");
    await postWorkshop("access/context", {});
    await postWorkshop("asset/list", {}, { teamId: "team-1" });
    await postWorkshop("asset/list", {}, { expectedTeamId: "team-2" });
    await postWorkshop("image/segment", {});
  });
  const asset = calls.filter((call) => call.path.endsWith("/asset/list"));
  assert.equal(asset.length, 2);
  assert.equal(asset[0].headers["x-team-id"], "team-1");
  assert.equal(asset[1].headers["x-expected-team-id"], "team-2");
  for (const call of asset) {
    assert.equal(call.headers.authorization, undefined);
    assert.equal(call.headers["x-api-key"], undefined);
    assert.match(call.headers.cookie, /fixture_session=opaque/);
  }
  const image = calls.find((call) => call.path.endsWith("/image/segment"));
  assert.equal(image.headers["x-api-key"], "test-browser");
  assert.equal(image.headers.authorization, undefined);
  assert.equal(image.headers["x-team-id"], undefined);
  deny = true;
  const error = await page.evaluate(async () => {
    const { postWorkshop } = await import("/src/shared/stage-http.ts");
    try {
      await postWorkshop("access/context", {});
      return null;
    } catch (error) {
      return [error.origin, error.code];
    }
  });
  assert.deepEqual(error, ["http", 401]);
  await context.close();
  // Exercise the actual Vite relay, not intercepted browser requests: team
  // scope and credentials must not cross to independent A media service.
  const propagated = await fetch(origin + "/api/image2cad/v1/image/segment", {
    method: "POST",
    body: "{}",
    headers: {
      "Content-Type": "application/json",
      "X-API-Key": "test-browser",
      "X-Team-Id": "team-1",
      "X-Expected-Team-Id": "team-2",
      "X-Workspace-Id": "legacy",
      "X-Expected-Workspace-Id": "legacy",
      Authorization: "Bearer synthetic",
      Cookie: "synthetic=opaque",
      Origin: origin,
    },
  });
  assert.equal(propagated.status, 200);
  const upstream = await propagated.json();
  assert.equal(upstream["x-api-key"], "test-browser");
  for (const key of [
    "x-team-id",
    "x-expected-team-id",
    "x-workspace-id",
    "x-expected-workspace-id",
    "authorization",
    "cookie",
    "origin",
  ])
    assert.equal(upstream[key], undefined, key);
  console.log(
    "PASS proxy authentication browser requests: same-origin session cookie, no browser bearer, workspace scope, A-only key, HTTP 401",
  );
} finally {
  await browser.close();
  await server.close();
  await new Promise((resolve) => echo.close(resolve));
}
