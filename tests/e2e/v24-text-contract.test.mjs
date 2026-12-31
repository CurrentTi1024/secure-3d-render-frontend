import {
  fixtureRuntimeLimits,
  fixtureEditorLimits,
} from "./fixtures/media-policy.mjs";
import { inspectImage } from "./fixtures/media-enlarge.mjs";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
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
const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAAAAABX3VL4AAAADElEQVR4nGP4zwAEAAUBAQC7GRCuAAAAAElFTkSuQmCC",
  "base64",
);
const views = ["front", "back", "left", "right", "top", "bottom", "iso"];
const submitCalls = [];
const createCalls = [];
const previews = [];
let phase = "queued";
let releaseQuality;
const holdQuality = new Promise((resolve) => (releaseQuality = resolve));
let releaseCancelled;
const holdCancelled = new Promise((resolve) => {
  releaseCancelled = resolve;
});
let accepted = false;
let modelName = "";
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  await page.route("**/api/**", async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    const ok = (data) =>
      route.fulfill({ json: { code: 0, message: "Success", data } });
    assert.equal(req.method(), "POST");
    if (path.endsWith("access/context"))
      return ok({
        runtimeLimits: fixtureRuntimeLimits,
        editorLimits: fixtureEditorLimits,
        actorNt: "NT001",
        isAdmin: false,
        workspaces: [
          {
            teamId: "team-1",
            teamName: "Test",
            role: { canRead: true, canEdit: true },
          },
        ],
        activeTeamId: "team-1",
        permissions: { canRead: true, canEdit: true },
        libraryAdmin: false,
      });
    if (
      path.endsWith("job/text-create") &&
      typeof req.postDataJSON().prompt === "string"
    ) {
      const body = req.postDataJSON();
      createCalls.push(body);
      assert.deepEqual(Object.keys(body).sort(), [
        "name",
        "options",
        "prompt",
        "requestId",
      ]);
      if (body.name === "Existing")
        return route.fulfill({
          json: {
            code: 409,
            message: "This model name is already in use in the workspace.",
            data: null,
          },
        });
      if (createCalls.length === 1)
        return route.fulfill({ status: 503, body: "Lost create receipt" });
      if (createCalls.length === 2) {
        assert.deepEqual(createCalls[0], body);
        assert.equal(body.name, "晶圓 é");
        assert.equal(body.prompt, submitCalls[8].messages.at(-2).content);
        assert.notEqual(body.requestId, submitCalls[8].requestId);
        assert.deepEqual(body.options, { format: "urdf" });
        modelName = "SINGLE-" + body.name;
        accepted = true;
        phase = "queued";
      }
      return ok({
        jobId: createCalls.length <= 2 ? "job-1" : "job-2",
        attemptNo: 1,
        phase: "queued",
      });
    }
    if (path.endsWith("job/text-create")) {
      assert.equal((await req.allHeaders()).authorization, undefined);
      assert.equal((await req.allHeaders())["x-team-id"], "team-1");
      const body = req.postDataJSON();
      submitCalls.push(body);
      assert.deepEqual(Object.keys(body).sort(), [
        "conversationId",
        "locale",
        "messages",
        "name",
        "requestId",
      ]);
      assert.match(body.requestId, /^[0-9a-f-]{36}$/);
      assert.equal(body.locale, "zh-TW");
      const round = submitCalls.length;
      if (round === 1)
        return route.fulfill({
          status: 503,
          body: "Synthetic upstream unavailable",
        });
      if (round === 2)
        return route.fulfill({
          json: {
            code: 409,
            message: "Text generation is temporarily unavailable.",
            data: null,
          },
        });
      if (round === 3) {
        await holdQuality;
        return ok({
          stage: "question",
          passed: false,
          feedback:
            "### 請問晶圓尺寸？\n\n```single\nA. 300 mm\nB. 200 mm\nC. 150 mm\n```\n\n可自行補充。\n\n<img src=x onerror=alert(1)> [危險](javascript:alert(1))",
        });
      }
      if (round === 4)
        return ok({
          stage: "passed",
          passed: true,
          feedback: "",
        });
      if (round === 5)
        return ok({
          stage: "question",
          passed: false,
          feedback:
            "### 需要哪些功能？\n\n```multi\nA. 防滑\nB. 柔性接觸面\nC. 可調行程\n```",
        });
      if (round === 6)
        return ok({
          stage: "question",
          passed: false,
          feedback:
            "### 請提供尺寸\n\n| 部位 | 說明 |\n|---|---|\n| 法蘭 | 孔距 |\n\n```single\nA. wrong\nA. duplicate\n```",
        });
      if (round === 7)
        return ok({
          stage: "confirm",
          passed: false,
          feedback: "## 最終建模規格\n\n- 300 mm 晶圓\n- 柔性接觸面\n- URDF",
        });
      if (round === 8)
        return ok({
          stage: "confirm",
          passed: false,
          feedback:
            "## 最終建模規格\n\n- 300 mm 晶圓\n- 柔性接觸面\n- URDF\n- 防滑墊",
        });
      if (round === 9) {
        assert.equal(body.messages.at(-1).content, "y");
        return ok({
          stage: "passed",
          passed: true,
          feedback: "",
        });
      }
      if (round === 10) {
        return ok({
          stage: "confirm",
          passed: false,
          feedback: "## Second workflow",
        });
      }
      if (round === 11) {
        return ok({
          stage: "passed",
          passed: true,
          feedback: "",
        });
      }
      if (round === 12) {
        await holdCancelled;
        try {
          return await ok({
            stage: "question",
            passed: false,
            feedback: "STALE QUESTION",
          });
        } catch {
          return;
        }
      }
      if (round === 13)
        return ok({
          stage: "confirm",
          passed: false,
          feedback: "## Name conflict approved specification",
        });
      if (round === 14)
        return ok({ stage: "passed", passed: true, feedback: "" });
      throw Error("unexpected round");
    }
    const job = {
      jobId: "job-1",
      name: modelName,
      sourceType: "text",
      phase,
      attemptNo: 1,
      createdBy: "NT001",
      createdAt: "2026-12-24T00:00:00Z",
      updatedAt: "2026-12-24T00:00:00Z",
      canRetry: false,
      availableViews: phase === "pending_review" ? views : [],
    };
    if (path.endsWith("job/list"))
      return ok({
        items: accepted ? [job] : [],
        total: accepted ? 1 : 0,
        summary: {
          uploading: 0,
          upload_failed: 0,
          queued: Number(accepted && phase === "queued"),
          running: Number(accepted && phase === "running"),
          pending_review: Number(accepted && phase === "pending_review"),
          failed: 0,
          saved: 0,
          discarded: 0,
        },
      });
    if (path.endsWith("job/detail")) return ok(job);
    if (path.endsWith("job/preview")) {
      assert.equal(phase, "pending_review");
      const body = req.postDataJSON();
      previews.push(body.view);
      assert.equal(body.jobId, "job-1");
      assert.equal(body.attemptNo, 1);
      return route.fulfill({ contentType: "image/png", body: png });
    }
    if (path.endsWith("asset/list")) return ok({ items: [], total: 0 });
    return route.fulfill({ status: 404 });
  });
  const origin = server.resolvedUrls.local[0];
  const openText = async () =>
    page.goto(origin + "generate/text?teamId=team-1");
  await openText();
  const name = page.locator(".model-name-control input");
  const prompt = page.locator(".generation-panel textarea");
  const submit = page.locator(".generation-panel button.generation-submit");
  const answer = page.getByTestId("prompt-answer"),
    send = page.getByTestId("prompt-send");
  const confirm = page.getByTestId("prompt-confirm"),
    adjust = page.getByTestId("prompt-adjust");
  const retry = page.getByTestId("prompt-retry");
  await name.waitFor();
  await prompt.fill("Fixture prompt");
  await submit.click();
  await page.getByText("請填寫模型名稱。", { exact: true }).waitFor();
  assert.equal(submitCalls.length, 0);
  assert(await name.evaluate((el) => el === document.activeElement));
  await name.fill("晶圓 e\u0301");
  assert.equal(await page.getByRole("radio").count(), 0);
  await prompt.fill("😀".repeat(32001));
  assert.equal(await submit.isEnabled(), false);
  await page.getByText("描述最多 32,000 個字元。", { exact: true }).waitFor();
  await prompt.fill("😀".repeat(32000));
  assert.equal(await submit.isEnabled(), true);
  const unicode = "設計夾爪 😀 e\u0301\n晶圓\tX";
  await prompt.fill("  " + unicode + " ");
  await submit.click();
  await page.locator(".workshop-api-toast.error").waitFor();
  await retry.click();
  await page.locator(".workshop-api-toast.warning").waitFor();
  assert.equal(
    await page.locator(".workshop-api-toast.warning span").innerText(),
    "Text generation is temporarily unavailable.",
  );
  await page.locator(".workshop-api-toast button").click();
  await retry.click();
  await page.locator("[data-phase=checking]").waitFor();
  await page.getByTestId("prompt-check-no-refresh").waitFor();
  assert.equal(await prompt.count(), 0);
  assert.equal(
    await page.evaluate(
      () =>
        !window.dispatchEvent(new Event("beforeunload", { cancelable: true })),
    ),
    true,
  );
  const bot = page.locator(".prompt-check-bot");
  assert.notEqual(
    await bot.evaluate((el) => getComputedStyle(el).animationName),
    "none",
  );
  const runner = page.locator("[data-phase=checking] .robot-runner-live");
  assert.equal(await runner.getAttribute("aria-hidden"), "true");
  assert.equal(await runner.locator('[fill="#F96D64"]').count(), 1);
  assert.equal(await runner.locator('[fill="#FFCF56"]').count(), 2);
  const initialTransform = await bot.evaluate(
    (el) => getComputedStyle(el).transform,
  );
  await page.waitForTimeout(320);
  assert.notEqual(
    await bot.evaluate((el) => getComputedStyle(el).transform),
    initialTransform,
  );
  // Deterministic poses across a full run cycle, including the chase apex.
  // Prevent a regression in which the aerial or head is clipped by the SVG.
  const poses = [0, 320, 960, 1600, 2000, 2560, 3120];
  for (const pose of poses) {
    const geometry = await runner.evaluate(async (el, time) => {
      const animations = el.getAnimations({ subtree: true });
      animations.forEach((animation) => {
        animation.pause();
        animation.currentTime = time;
      });
      await new Promise(requestAnimationFrame);
      const bounds = el.getBoundingClientRect();
      const head = el
        .querySelector(".robot-runner-head")
        .getBoundingClientRect();
      const body = el
        .querySelector(".robot-runner-body")
        .getBoundingClientRect();
      return {
        fits:
          body.left >= bounds.left &&
          body.right <= bounds.right &&
          head.top >= bounds.top &&
          body.bottom <= bounds.bottom,
        legA: getComputedStyle(el.querySelector(".robot-runner-leg-a"))
          .transform,
        legB: getComputedStyle(el.querySelector(".robot-runner-leg-b"))
          .transform,
      };
    }, pose);
    assert(
      geometry.fits,
      `Robot pose ${pose} ms clips within its canvas: ${JSON.stringify(geometry)}`,
    );
    if (process.env.WORKSHOP_CAPTURE_ROBOT === "1") {
      mkdirSync(".local", { recursive: true });
      await runner.screenshot({ path: `.local/robot-pose-${pose}.png` });
    }
  }
  await runner.evaluate((el) => {
    el.getAnimations({ subtree: true }).forEach((animation) =>
      animation.play(),
    );
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  assert.equal(
    await bot.evaluate((el) => getComputedStyle(el).animationName),
    "none",
  );
  await page.emulateMedia({ reducedMotion: "no-preference" });
  mkdirSync(".local", { recursive: true });
  await page.screenshot({ path: ".local/prompt-checking-desktop.png" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator(".rail-brand button[aria-expanded=true]").click();
  await page.getByTestId("prompt-interview").scrollIntoViewIfNeeded();
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    true,
  );
  await page.screenshot({ path: ".local/prompt-checking-mobile.png" });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.locator(".rail-brand button[aria-expanded=false]").click();
  releaseQuality();
  await answer.waitFor();
  assert.equal(await page.getByTestId("prompt-check-no-refresh").count(), 0);
  assert.equal(
    await page.evaluate(() =>
      window.dispatchEvent(new Event("beforeunload", { cancelable: true })),
    ),
    true,
  );
  assert.equal(await page.locator(".prompt-option.single").count(), 3);
  assert.equal(
    await page
      .locator(
        ".prompt-markdown img, .prompt-markdown a, .prompt-markdown script",
      )
      .count(),
    0,
  );
  assert.equal(await page.getByTestId("prompt-reference").count(), 1);
  assert.equal(
    await page.locator(".prompt-history, .prompt-original").count(),
    0,
  );
  assert.equal(
    await page.getByTestId("prompt-reference").locator("img").count(),
    1,
  );
  assert.equal(
    await page
      .getByTestId("prompt-reference")
      .locator(".prompt-markdown, .prompt-option")
      .count(),
    0,
  );
  await inspectImage(
    page,
    page.getByTestId("prompt-reference").locator(".media-enlarge-trigger"),
    {
      shot: () =>
        page.screenshot({ path: ".local/text-reference-enlarged.png" }),
    },
  );
  assert.equal(await page.locator(".prompt-option.single").count(), 3);
  await page.locator(".prompt-option.single").first().click();
  await page.locator(".prompt-option.single").nth(1).click();
  assert.equal(
    await page.locator(".prompt-option.single[aria-pressed=true]").count(),
    1,
  );
  await page.locator(".prompt-option.single").first().click();
  await answer.fill("邊緣夾持");
  await page.evaluate(() => document.querySelector(".content").scrollTo(0, 0));
  await page.screenshot({ path: ".local/prompt-interview-single.png" });
  await send.click(); // forged pass before confirm must never navigate
  await retry.waitFor();
  assert.match(page.url(), /generate\/text/);
  await retry.click();
  await page.locator(".prompt-option.multi").first().waitFor();
  await page.locator(".prompt-option.multi").nth(1).click();
  await page.locator(".prompt-option.multi").first().click();
  await page.locator(".prompt-option.multi").nth(1).click();
  await page.locator(".prompt-option.multi").nth(2).click();
  assert.equal(
    await page.locator(".prompt-option.multi[aria-pressed=true]").count(),
    2,
  );
  await answer.fill("補充尺寸");
  await page.screenshot({ path: ".local/prompt-interview-multi.png" });
  await send.click();
  await page.locator(".prompt-markdown table").waitFor();
  assert.equal(await page.locator(".prompt-option").count(), 0); // invalid marker remains ordinary code
  await answer.fill("安裝孔距 40 mm");
  await page.screenshot({ path: ".local/prompt-interview-free.png" });
  await send.click();
  await confirm.waitFor();
  assert.equal(await answer.count(), 0);
  assert.equal(
    await page
      .locator(".prompt-interview-main")
      .getByText("最終建模規格")
      .count(),
    1,
  );
  assert.equal(await page.getByTestId("prompt-reference").count(), 1);
  assert.equal(
    await page.locator(".prompt-history, .prompt-original").count(),
    0,
  );
  assert.equal(
    await page.getByTestId("prompt-reference").locator("img").count(),
    1,
  );
  assert.equal(
    await page
      .getByTestId("prompt-reference")
      .locator(".prompt-markdown, .prompt-option")
      .count(),
    0,
  );
  await page.evaluate(() => document.querySelector(".content").scrollTo(0, 0));
  assert(
    await page.getByTestId("prompt-reference").evaluate((ref) => {
      const main = ref.parentElement;
      const grid = getComputedStyle(main)
        .gridTemplateColumns.split(" ")
        .map(parseFloat);
      return Math.abs(ref.getBoundingClientRect().width - grid[1]) <= 2;
    }),
    "reference panel fills its grid track",
  );
  await page.screenshot({ path: ".local/prompt-interview-confirm.png" });
  await adjust.click();
  await answer.fill("增加防滑墊");
  await page.screenshot({ path: ".local/prompt-interview-revise.png" });
  await send.click();
  await confirm.waitFor();
  await page
    .locator(".prompt-interview-main")
    .getByText("防滑墊", { exact: true })
    .waitFor();
  await confirm.click();
  await retry.waitFor();
  assert.equal(createCalls.length, 1);
  await retry.click();
  await page.waitForURL(/\/tasks\?teamId=team-1$/);
  assert.equal(createCalls.length, 2);
  assert.equal(submitCalls.length, 9);
  assert.deepEqual(submitCalls[0], submitCalls[1]);
  assert.deepEqual(submitCalls[0], submitCalls[2]);
  assert.deepEqual(submitCalls[3], submitCalls[4]);
  assert.deepEqual(submitCalls[0].messages, [
    { role: "user", content: unicode },
  ]);
  assert.equal(submitCalls[3].messages.at(-1).content, "A. 300 mm\n邊緣夾持");
  assert.equal(
    submitCalls[5].messages.at(-1).content,
    "A. 防滑\nC. 可調行程\n補充尺寸",
  );
  assert.equal(submitCalls[7].messages.at(-1).content, "n\n增加防滑墊");
  assert.equal(submitCalls[8].messages.at(-1).content, "y");
  assert.equal(new Set(submitCalls.map((c) => c.requestId)).size, 6);
  await page.locator(".task-center-review").click();
  await page.waitForURL(/\/tasks\/job-1\?teamId=team-1/);
  await page.locator("dialog.queue-status-modal").waitFor();
  // The empty loading shell is intentionally shorter than the settled status.
  await page.locator("dialog").getByText("排隊中", { exact: true }).waitFor();
  const compact = await page.locator("dialog.queue-status-modal").boundingBox();
  assert(
    compact && compact.width <= 481 && compact.height >= 150,
    JSON.stringify(compact),
  );
  const queueRobot = page.locator("dialog .robot-runner-live");
  await queueRobot.waitFor();
  assert.doesNotMatch(
    await queueRobot.getAttribute("class"),
    /robot-runner-compact/,
  );
  const rowRobot = page.locator(".task-center-thumb .robot-runner-live");
  assert.match(await rowRobot.getAttribute("class"), /robot-runner-compact/);
  assert.equal(
    await rowRobot
      .locator(".robot-runner-world")
      .evaluate((el) => getComputedStyle(el).display),
    "none",
  );
  assert.equal(await queueRobot.getAttribute("aria-hidden"), "true");
  if (process.env.WORKSHOP_CAPTURE_ROBOT === "1") {
    await page.screenshot({ path: ".local/robot-task-queue.png" });
  }
  assert.deepEqual(previews, []);
  phase = "running";
  await page
    .locator("dialog")
    .getByText("產生中", { exact: true })
    .waitFor({ timeout: 8000 });
  assert.deepEqual(previews, []);
  phase = "pending_review";
  await page
    .locator("dialog .six-gallery-view")
    .last()
    .waitFor({ timeout: 10000 });
  await page.locator("dialog .generation-controls .primary").waitFor();
  assert.equal(await page.locator("dialog .robot-runner-live").count(), 0);
  assert.equal(await page.locator("dialog .six-gallery-view").count(), 7);
  assert.deepEqual([...new Set(previews)].sort(), views.slice().sort());
  await openText();
  await name.fill("機械手臂");
  await prompt.fill("六軸機械手臂，各關節可旋轉");
  await submit.click();
  await confirm.waitFor();
  await confirm.click();
  await page.waitForURL(/\/tasks\?teamId=team-1$/);
  assert.equal(submitCalls.length, 11);
  assert.notEqual(submitCalls[9].requestId, submitCalls[0].requestId);
  await openText();
  await name.fill("Cancelled example");
  await prompt.fill("Preserve this draft");
  await submit.click();
  await page.locator("[data-phase=checking]").waitFor();
  await page.getByTestId("prompt-return").click();
  await prompt.waitFor();
  assert.equal(await prompt.inputValue(), "Preserve this draft");
  releaseCancelled();
  await page.waitForTimeout(250);
  assert.equal(await page.getByText("STALE QUESTION").count(), 0);
  assert.equal(await page.getByTestId("prompt-interview").count(), 0);
  await openText();
  await name.fill("Existing");
  await prompt.fill("Original name recovery prompt");
  await submit.click();
  await confirm.waitFor();
  await confirm.click();
  await page
    .getByText("此名稱已存在，請輸入其他名稱。", { exact: true })
    .waitFor();
  await page
    .locator(".prompt-interview-main")
    .getByText("Name conflict approved specification", { exact: true })
    .waitFor();
  assert.equal(submitCalls.length, 14);
  assert(await name.evaluate((el) => el === document.activeElement));
  await name.fill("Recovered");
  await retry.click();
  await page.waitForURL(/\/tasks\?teamId=team-1$/);
  assert.equal(submitCalls.length, 14);
  assert.equal(createCalls[3].prompt, createCalls[4].prompt);
  assert.notEqual(createCalls[3].requestId, createCalls[4].requestId);
  console.log(
    "PASS: native history, guided stage contract, single/multi/plain Markdown, unsafe HTML and malformed fences, final review + N/Y, stable retries, HTTP vs business error, Unicode limits, queue polling and protected seven PNG.",
  );
} finally {
  await browser.close();
  await server.close();
}
