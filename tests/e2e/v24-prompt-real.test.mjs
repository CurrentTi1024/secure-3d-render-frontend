import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "playwright-core";
import { preview } from "vite";

const fixturePath = process.env.WORKSHOP_PROMPT_BROWSER_JSON;
assert(fixturePath, "Explicit disposable Prompt Check fixture JSON required.");
const fx = JSON.parse(readFileSync(fixturePath, "utf8"));
const apiPort = Number(fx.apiPort);
const token = fx.memberToken;
const team = fx.team;
assert(Number.isInteger(apiPort) && apiPort > 1024 && apiPort < 65536);
assert(typeof token === "string" && /^[0-9a-f-]{36}$/u.test(team));
process.env.WORKSHOP_API_PORT = String(apiPort);
const server = await preview({
  preview: { host: "127.0.0.1", port: Number(fx.webPort), strictPort: true },
});
const base = server.resolvedUrls.local[0];
const browser = await chromium.launch(
  process.env.WORKSHOP_CHROMIUM
    ? { executablePath: process.env.WORKSHOP_CHROMIUM, headless: true }
    : { channel: "chrome", headless: true },
);
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  const calls = [],
    errors = [],
    binaries = [],
    origins = new Set();
  let lostReceipt,
    dropAccepted = false;
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => {
    const url = new URL(r.url());
    if (/^https?:$/u.test(url.protocol)) origins.add(url.origin);
    if (!url.pathname.startsWith("/api/")) return;
    calls.push({
      path: url.pathname,
      body: r.postDataJSON(),
      method: r.method(),
      explicit: r.headers()["x-workspace-id"],
      expected: r.headers()["x-expected-workspace-id"],
      authenticated: r.headers().authorization === "Bearer " + token,
    });
  });
  page.on("response", (r) => {
    const ct = r.headers()["content-type"] || "";
    if (/model\/|application\/(octet-stream|zip)/iu.test(ct))
      binaries.push(r.url());
  });
  await page.addInitScript(
    (t) => (window.workshopIdentity = { getToken: () => t }),
    token,
  );
  // This single intentional network failure occurs AFTER the real backend has accepted.
  // The browser misses the real receipt; retry must replay the same durable request ID.
  await page.route("**/api/v1/job/text-create", async (route) => {
    if (dropAccepted) {
      dropAccepted = false;
      const response = await route.fetch({ timeout: 95_000 });
      lostReceipt = await response.json();
      assert.equal(lostReceipt.code, 0);
      assert(lostReceipt.data.jobId);
      return route.abort("timedout");
    }
    return route.continue();
  });
  await page.goto(base + "generate/text?lang=zh-TW");
  const name = page.locator(".model-name-control input");
  const prompt = page.locator(".generation-panel textarea");
  const submit = page.locator(".generation-panel button.primary");
  await name.waitFor({ timeout: 30_000 });
  assert.equal(await page.getByRole("radio", { name: "GLB" }).count(), 0);
  assert.equal(await page.getByRole("radio", { name: "URDF" }).count(), 0);
  await name.fill("Prompt browser " + Date.now());
  await prompt.fill("needs detail: CAD fixture");
  const rejected = page.waitForResponse(
    (r) => r.url().endsWith("/job/text-create"),
    { timeout: 90_000 },
  );
  await submit.click();
  await page.locator("[data-phase=checking]").waitFor();
  await page.screenshot({ path: ".local/prompt-real-checking.png" });
  assert.equal(await prompt.isEnabled(), false);
  const bot = page.locator(".prompt-check-bot");
  assert.notEqual(
    await bot.evaluate((el) => getComputedStyle(el).animationName),
    "none",
  );
  await page.emulateMedia({ reducedMotion: "reduce" });
  assert.equal(
    await bot.evaluate((el) => getComputedStyle(el).animationName),
    "none",
  );
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const bad = await (await rejected).json();
  assert.deepEqual(bad.data, {
    passed: false,
    feedback: ["Describe the intended joint."],
  });
  await page.locator("[data-phase=rejected]").waitFor();
  await page.screenshot({ path: ".local/prompt-real-rejected.png" });
  assert.equal(await prompt.inputValue(), "needs detail: CAD fixture");
  await page
    .getByText("Describe the intended joint.", { exact: true })
    .waitFor();
  assert.equal(await submit.isEnabled(), false);
  await prompt.fill(" needs detail: CAD fixture ");
  assert.equal(await submit.isEnabled(), false);
  await prompt.fill(
    "Build a two-axis articulated tool; joint axis X, arm length 100 mm.",
  );
  assert.equal(await submit.isEnabled(), true);
  dropAccepted = true;
  await submit.click();
  await page.locator("[data-phase=unavailable]").waitFor({ timeout: 90_000 });
  assert(lostReceipt?.data.jobId);
  const replay = page.waitForResponse(
    (r) => r.url().endsWith("/job/text-create"),
    { timeout: 90_000 },
  );
  await submit.click();
  const ok = await (await replay).json();
  assert.equal(ok.code, 0);
  assert.equal(ok.data.jobId, lostReceipt.data.jobId);
  await page.waitForURL(/\/tasks(?:\?|$)/u, { timeout: 30_000 });
  await page.screenshot({ path: ".local/prompt-real-queued.png" });
  const submissions = calls.filter((c) => c.path.endsWith("/job/text-create"));
  assert.equal(submissions.length, 3);
  for (const c of submissions) {
    assert.deepEqual(Object.keys(c.body).sort(), [
      "locale",
      "name",
      "prompt",
      "requestId",
    ]);
    assert.equal(c.body.locale, "zh-TW");
    assert.equal(c.expected, team);
    assert.equal(c.explicit, undefined);
    assert(c.authenticated);
  }
  assert.notEqual(submissions[0].body.requestId, submissions[1].body.requestId);
  assert.equal(submissions[1].body.requestId, submissions[2].body.requestId);
  assert(calls.every((c) => c.method === "POST"));
  assert.deepEqual(binaries, []);
  assert.deepEqual(errors, []);
  assert.deepEqual([...origins], [new URL(base).origin]);
  console.log(
    JSON.stringify({
      passed: true,
      jobId: ok.data.jobId,
      requests: calls.length,
      proof:
        "Actual loopback API, native 10s checker, animation/reduced motion, editable feedback, lost accepted response then durable replay, implicit workspace assertion, fixed URDF schema; no raw model or direct provider access.",
    }),
  );
} finally {
  await browser.close();
  await new Promise((r) => server.httpServer.close(r));
}
