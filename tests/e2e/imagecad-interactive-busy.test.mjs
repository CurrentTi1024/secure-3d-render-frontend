import {
  fixtureMediaTypes,
  fixtureRuntimeLimits,
  fixtureEditorLimits,
} from "./fixtures/media-policy.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { readFileSync } from "node:fs";
const maskedMp4 = readFileSync(
  new URL("./fixtures/masked-preview.mp4", import.meta.url),
);
import { createServer } from "vite";

// Real Chromium + mounted Workbench. Provider responses are synthetic and do
// not establish an actual distributed Image2CAD deployment or GPU capacity.
// Accelerated browser fixture; production default is independently asserted in unit tests.

const server = await createServer({ server: { host: "127.0.0.1", port: 0 } });
await server.listen();
const browser = await chromium.launch(
  process.env.WORKSHOP_CHROMIUM
    ? { executablePath: process.env.WORKSHOP_CHROMIUM, headless: true }
    : { channel: "chrome", headless: true },
);
const mask =
  "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAAAAABX3VL4AAAADElEQVR4nGP4zwAEAAUBAQC7GRCuAAAAAElFTkSuQmCC";
const fixture = Buffer.from(mask, "base64");
const origin = server.resolvedUrls.local[0];
const busy = { code: 429, message: "Image2CAD busy.", data: null };
const good = {
  code: 0,
  message: "Success",
  data: { width: 2, height: 2, maskBase64: mask },
};
const perms = { canRead: true, canEdit: true, canSubmitRegistration: true };
let plan = [];
let calls = [];
let jobCreates = 0;
let watchedRoute = "image/segment";
const asBody = (q) => {
  const raw = q.postDataBuffer();
  const content = q.headers()["content-type"] ?? "";
  const boundary = /boundary=([^;]+)/u.exec(content)?.[1];
  return boundary
    ? raw.toString("latin1").replaceAll(boundary, "boundary")
    : raw?.toString("utf8");
};
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  await page.addInitScript(() => {
    window.busyIssues = [];
    window.addEventListener("workshop-api-issue", (e) => {
      window.busyIssues.push({
        message: e.detail.message,
        severity: e.detail.severity,
        origin: e.detail.origin,
      });
    });
  });
  await page.route("**/api/**", async (r) => {
    const q = r.request(),
      route = new URL(q.url()).pathname.replace(
        /^\/api\/(?:workbench|image2cad)\/v1\//u,
        "",
      );
    assert.equal(q.method(), "POST");
    if (route === "access/context")
      return r.fulfill({
        json: {
          code: 0,
          message: "Success",
          data: {
            runtimeLimits: fixtureRuntimeLimits,
            editorLimits: fixtureEditorLimits,
            actorNt: "member",
            mediaLimits: {
              ...fixtureMediaTypes,
              interactiveRetryBaseSeconds: 1,
              imageMaxBytes: 10000000,
              videoMaxBytes: 200000000,
              videoMaxSeconds: 180,
            },
            isAdmin: false,
            workspaces: [{ teamId: "team-a", teamName: "Team", role: perms }],
            activeTeamId: "team-a",
            permissions: perms,
            libraryAdmin: false,
          },
        },
      });
    if (route === "asset/list" || route === "job/list")
      return r.fulfill({
        json: { code: 0, message: "Success", data: { items: [], total: 0 } },
      });
    if (route === "job/create") jobCreates++;
    if (route !== watchedRoute) return r.fulfill({ status: 404 });
    calls.push({ at: Date.now(), body: asBody(q), route });
    const next = plan.shift() ?? { json: busy };
    if (next.abort) return r.abort("failed");
    return r.fulfill(next);
  });
  await page.goto(origin + "generate/image");
  const input = page.locator(".generation-page input[type=file]");
  const photo = page.locator(".generation-photo");
  const preview = page.getByRole("button", { name: "分割預覽", exact: true });
  const submit = page.locator(".generation-submit");
  const toast = page.locator(".workshop-api-toast");
  const issueEvents = () => page.evaluate(() => window.busyIssues);
  const reset = async (responses, route = "image/segment") => {
    plan = responses;
    calls = [];
    watchedRoute = route;
    await page.evaluate(() => {
      window.busyIssues = [];
    });
    const close = toast.getByRole("button");
    if (await close.isVisible()) await close.click();
  };
  const choose = async (filename = "fixture.png") => {
    await input.setInputFiles({
      name: filename,
      mimeType: "image/png",
      buffer: fixture,
    });
    await photo.waitFor();
    await photo.click();
  };
  const idle = async () =>
    page
      .locator(".generation-page fieldset:enabled")
      .waitFor({ timeout: 30_000 });
  // Through the actual image page: retry twice, loading remains active, and no interim toast/job.
  await choose();
  await reset([{ json: busy }, { json: busy }, { json: good }]);
  await preview.click();
  await page.waitForFunction(() =>
    document.querySelector(".generation-page fieldset:disabled"),
  );
  await page.waitForTimeout(100);
  assert.equal(await submit.isEnabled(), false);
  assert.equal((await issueEvents()).length, 0);
  await idle();
  assert.equal(calls.length, 3);
  assert.equal(calls[0].body, calls[1].body);
  assert.equal(calls[1].body, calls[2].body);
  assert(calls[1].at - calls[0].at >= 900 && calls[1].at - calls[0].at < 1600);
  assert(calls[2].at - calls[1].at >= 1900 && calls[2].at - calls[1].at < 2600);
  assert.equal(await submit.isEnabled(), true);
  assert.equal((await issueEvents()).length, 0);
  // Exhaustion is one localized warning after 4 calls; no duplicate toasts.
  await photo.click({ position: { x: 10, y: 10 } });
  await reset(Array.from({ length: 4 }, () => ({ json: busy })));
  await preview.click();
  await idle();
  assert.equal(calls.length, 4);
  assert(calls[3].at - calls[2].at >= 2900 && calls[3].at - calls[2].at < 3600);
  assert(calls.every((item) => item.body === calls[0].body));
  assert.deepEqual(await issueEvents(), [
    {
      message: "IMAGE2CAD_BUSY_EXHAUSTED",
      severity: "warning",
      origin: "client",
    },
  ]);
  assert.equal(
    (await toast.innerText()).includes("服務忙碌中，請稍後再試。"),
    true,
  );
  assert.equal(await submit.isEnabled(), false);
  // A provider processing timeout is not pre-admission BUSY. The current
  // marked source remains available for a deliberate manual retry.
  const timedOut = {
    code: 504,
    message: "Image2CAD processing timed out.",
    data: null,
  };
  await reset([{ json: timedOut }, { json: good }]);
  await preview.click();
  await idle();
  assert.equal(calls.length, 1);
  assert.equal(await submit.isEnabled(), false);
  assert.equal(await preview.isEnabled(), true);
  assert.deepEqual(await issueEvents(), [
    { message: timedOut.message, severity: "warning", origin: "business" },
  ]);
  await preview.click();
  await idle();
  assert.equal(calls.length, 2);
  assert.equal(await submit.isEnabled(), true);
  await photo.click({ position: { x: 12, y: 12 } });
  // Different source arrives while the browser is waiting on BUSY. Simulate
  // a late native picker event; the visible controls remain disabled while busy.
  await reset([{ json: busy }, { json: good }]);
  await preview.click();
  while (!calls.length) await page.waitForTimeout(20);
  await page.waitForTimeout(150);
  await page.evaluate((bytes) => {
    const picker = document.querySelector(".generation-page input[type=file]");
    const dt = new DataTransfer();
    dt.items.add(
      new File([new Uint8Array(bytes)], "replacement.png", {
        type: "image/png",
      }),
    );
    picker.files = dt.files;
    picker.dispatchEvent(new Event("change", { bubbles: true }));
  }, Array.from(fixture));
  await idle();
  await page.waitForTimeout(1400);
  assert.equal(calls.length, 1);
  assert.equal(await submit.isEnabled(), false);
  assert.equal((await issueEvents()).length, 0);
  // Verify all other transport routes/HTTP conditions through the actual Axios
  // client in Chromium, without mounting a fake provider state machine.
  const direct = (route, body, mode) =>
    page.evaluate(
      async ({ route, body, mode }) => {
        const { postWorkshop } = await import("/src/shared/stage-http.ts");
        const controller = new AbortController();
        const pending = postWorkshop(route, body, {
          signal: controller.signal,
          timeout: 10000,
          ...(route === "video/preview" ? { responseType: "blob" } : {}),
        });
        if (mode === "abort") setTimeout(() => controller.abort(), 100);
        if (mode === "mutate")
          setTimeout(() => {
            body.prompts[0].frameIndex = 99;
          }, 100);
        try {
          const result = await pending;
          return {
            data:
              result instanceof Blob
                ? { type: result.type, size: result.size }
                : result,
          };
        } catch (error) {
          return { message: error.message, code: error.code };
        }
      },
      { route, body, mode },
    );
  for (const route of ["video/segment", "video/propagate", "video/preview"]) {
    const body = {
      requestId: "same",
      videoId: "some-source",
      prompts: [{ frameIndex: 1 }],
    };
    await reset(
      [
        { json: busy },
        route === "video/preview"
          ? { contentType: "video/mp4", body: maskedMp4 }
          : { json: { code: 0, message: "Success", data: { done: true } } },
      ],
      route,
    );
    assert.deepEqual(await direct(route, body, "mutate"), {
      data:
        route === "video/preview"
          ? { type: "video/mp4", size: maskedMp4.length }
          : { done: true },
    });
    assert.equal(calls.length, 2);
    assert.equal(calls[0].body, calls[1].body);
    assert.equal((await issueEvents()).length, 0);
  }
  for (const route of ["video/segment", "video/propagate"]) {
    await reset([{ json: timedOut }], route);
    assert.deepEqual(await direct(route, {}), {
      code: 504,
      message: timedOut.message,
    });
    assert.equal(calls.length, 1);
    assert.deepEqual(await issueEvents(), [
      { message: timedOut.message, severity: "warning", origin: "business" },
    ]);
  }
  await reset([{ json: busy }, { json: busy }], "video/propagate");
  await direct("video/propagate", {}, "abort");
  await page.waitForTimeout(1400);
  assert.equal(calls.length, 1);
  assert.equal((await issueEvents()).length, 0);
  // 3 valid BUSYs followed by a different business error must preserve it.
  await reset(
    [
      { json: busy },
      { json: busy },
      { json: busy },
      { json: { code: 422, message: "Invalid target.", data: null } },
    ],
    "video/segment",
  );
  assert.deepEqual(await direct("video/segment", {}), {
    code: 422,
    message: "Invalid target.",
  });
  assert.equal(calls.length, 4);
  assert.deepEqual(await issueEvents(), [
    { message: "Invalid target.", severity: "warning", origin: "business" },
  ]);
  for (const response of [
    { status: 429, json: busy },
    { status: 503, json: busy },
    { json: { ...busy, message: "Too many requests." } },
    { json: { ...busy, data: {} } },
    { json: { ...busy, extra: true } },
    { abort: true },
  ]) {
    await reset([response], "video/preview");
    await direct("video/preview", {});
    assert.equal(calls.length, 1);
    assert.equal((await issueEvents()).length, 1);
  }
  for (const route of ["video/upload"]) {
    await reset([{ json: busy }], route);
    assert.deepEqual(await direct(route, {}), {
      message: "Image2CAD busy.",
      code: 429,
    });
    assert.equal(calls.length, 1);
    assert.deepEqual(await issueEvents(), [
      { message: "Image2CAD busy.", severity: "warning", origin: "business" },
    ]);
  }
  assert.equal(jobCreates, 0);
  console.log(
    "PASS: exact BUSY retry scope/timing, stable multipart and JSON snapshots, loading and one localized exhaustion toast, cancellation and source replacement, ordinary/HTTP/network errors, no automatic job creation.",
  );
} finally {
  await browser.close();
  await server.close();
}
