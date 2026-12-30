import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright-core";
import {
  signedFixtureOrigin,
  signedFixturePage,
} from "./fixtures/signed-oauth.mjs";

const fixtureOrigin = signedFixtureOrigin();
const base = fixtureOrigin.href;
mkdirSync(".local", { recursive: true });
const browser = await chromium.launch(
  process.env.WORKSHOP_CHROMIUM
    ? { executablePath: process.env.WORKSHOP_CHROMIUM, headless: true }
    : { channel: "chrome", headless: true },
);
try {
  const { page, context } = await signedFixturePage(browser, fixtureOrigin, {
    viewport: { width: 1440, height: 900 },
  });
  const identity = await (
    await context.request.post(
      new URL("/api/workbench/v1/access/context", fixtureOrigin).href,
      { data: {} },
    )
  ).json();
  assert.equal(identity.code, 0);
  assert(identity.data.permissions.canEdit);
  const team = identity.data.activeTeamId;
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
      explicit: r.headers()["x-team-id"],
      expected: r.headers()["x-expected-team-id"],
      authenticated: r.headers().authorization === undefined,
    });
  });
  page.on("response", (r) => {
    const ct = r.headers()["content-type"] || "";
    if (/model\/|application\/(octet-stream|zip)/iu.test(ct))
      binaries.push(r.url());
  });
  // This single intentional network failure occurs AFTER the real backend has accepted.
  // The browser misses the real receipt; retry must replay the same durable request ID.
  await page.route("**/api/workbench/v1/job/text-create", async (route) => {
    if (
      dropAccepted &&
      typeof route.request().postDataJSON().prompt === "string"
    ) {
      dropAccepted = false;
      const response = await route.fetch({
        timeout: 95_000,
      });
      lostReceipt = await response.json();
      assert.equal(lostReceipt.code, 0);
      assert(lostReceipt.data.jobId);
      return route.abort("timedout");
    }
    return route.fallback();
  });
  await page.goto(base + "generate/text?lang=zh-TW");
  const name = page.locator(".model-name-control input");
  const prompt = page.locator(".generation-panel textarea");
  const submit = page.locator(".generation-panel button.primary");
  await name.waitFor({ timeout: 30_000 });
  assert.equal(await page.getByRole("radio", { name: "GLB" }).count(), 0);
  assert.equal(await page.getByRole("radio", { name: "URDF" }).count(), 0);
  await name.fill("Prompt browser " + Date.now());
  await prompt.fill("Needs detail: CAD fixture");
  const questionResponse = page.waitForResponse(
    (r) => r.url().endsWith("/job/text-create"),
    { timeout: 90_000 },
  );
  await submit.click();
  await page.locator("[data-phase=checking]").waitFor();
  await page.screenshot({ path: ".local/prompt-real-checking.png" });
  assert.equal(await prompt.count(), 0);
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
  const question = await (await questionResponse).json();
  assert.equal(question.data.stage, "question");
  assert.equal(question.data.passed, false);
  const answer = page.getByTestId("prompt-answer");
  await answer.waitFor();
  await page.screenshot({ path: ".local/prompt-real-question.png" });
  assert.equal(await page.getByTestId("prompt-reference").count(), 1);
  assert.equal(
    await page.locator(".prompt-history, .prompt-original").count(),
    0,
  );
  await page.locator(".prompt-option.single").first().click();
  await answer.fill("Arm length 100 mm.");
  await page.getByTestId("prompt-send").click();
  const confirm = page.getByTestId("prompt-confirm");
  await confirm.waitFor({ timeout: 90_000 });
  assert.equal(await answer.count(), 0);
  await page.getByTestId("prompt-adjust").click();
  await answer.fill("Add soft contact surface.");
  await page.getByTestId("prompt-send").click();
  await confirm.waitFor({ timeout: 90_000 });
  await page.screenshot({ path: ".local/prompt-real-confirm.png" });
  dropAccepted = true;
  await confirm.click();
  await page.getByTestId("prompt-retry").waitFor({ timeout: 90_000 });
  assert(lostReceipt?.data.jobId);
  const replay = page.waitForResponse(
    (r) => r.url().endsWith("/job/text-create"),
    { timeout: 90_000 },
  );
  await page.getByTestId("prompt-retry").click();
  const ok = await (await replay).json();
  assert.equal(ok.code, 0);
  assert.equal(ok.data.jobId, lostReceipt.data.jobId);
  await page.waitForURL(/\/tasks(?:\?|$)/u, { timeout: 30_000 });
  await page.screenshot({ path: ".local/prompt-real-queued.png" });
  const submissions = calls.filter((c) => c.path.endsWith("/job/text-create"));
  assert.equal(submissions.length, 6);
  for (const c of submissions.slice(0, 4)) {
    assert.deepEqual(Object.keys(c.body).sort(), [
      "conversationId",
      "locale",
      "messages",
      "name",
      "requestId",
    ]);
    assert.equal(c.body.locale, "zh-TW");
    assert.equal(c.expected, team);
    assert.equal(c.explicit, undefined);
    assert(c.authenticated);
  }
  assert.notEqual(submissions[0].body.requestId, submissions[1].body.requestId);
  assert.notEqual(submissions[1].body.requestId, submissions[2].body.requestId);
  assert.deepEqual(submissions[4].body, submissions[5].body);
  assert.notEqual(submissions[3].body.requestId, submissions[4].body.requestId);
  assert.deepEqual(Object.keys(submissions[4].body).sort(), [
    "name",
    "options",
    "prompt",
    "requestId",
  ]);
  assert.equal(
    submissions[4].body.prompt,
    submissions[3].body.messages.at(-2).content,
  );
  assert.deepEqual(submissions[4].body.options, { format: "urdf" });
  for (const c of submissions.slice(4)) {
    assert.equal(c.expected, team);
    assert.equal(c.explicit, undefined);
    assert(c.authenticated);
  }

  assert.equal(submissions[3].body.messages.at(-1).content, "y");
  assert.equal(
    submissions[2].body.messages.at(-1).content,
    "n\nAdd soft contact surface.",
  );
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
        "Actual signed OAuth API, native checker, animation/reduced motion, multi-turn feedback, revision and confirmation, lost accepted response then durable replay, implicit workspace assertion, fixed URDF schema; no raw model or direct provider access.",
    }),
  );
} finally {
  await browser.close();
}
