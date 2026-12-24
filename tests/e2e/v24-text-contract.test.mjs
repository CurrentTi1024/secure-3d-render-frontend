import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright-core";
import { createServer } from "vite";
const server = await createServer({ server: { host: "127.0.0.1", port: 0 } });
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
const previews = [];
let phase = "queued";
let releaseQuality;
const holdQuality = new Promise((resolve) => (releaseQuality = resolve));
let accepted = false;
let modelName = "";
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  await page.addInitScript(
    () => (window.workshopIdentity = { getToken: () => "test-token" }),
  );
  await page.route("**/api/**", async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    const ok = (data) =>
      route.fulfill({ json: { code: 0, message: "Success", data } });
    assert.equal(req.method(), "POST");
    if (path.endsWith("access/context"))
      return ok({
        actorNt: "NT001",
        isAdmin: false,
        workspaces: [
          {
            id: "team-1",
            teamName: "Test",
            role: { canRead: true, canEdit: true },
          },
        ],
        activeWorkspaceId: "team-1",
        permissions: { canRead: true, canEdit: true },
        libraryAdmin: false,
      });
    if (path.endsWith("job/text-create")) {
      assert.equal((await req.allHeaders()).authorization, "Bearer test-token");
      assert.equal((await req.allHeaders())["x-workspace-id"], "team-1");
      const body = req.postDataJSON();
      submitCalls.push(body);
      assert.deepEqual(Object.keys(body).sort(), [
        "locale",
        "name",
        "prompt",
        "requestId",
      ]);
      assert.match(body.requestId, /^[0-9a-f-]{36}$/);
      if (submitCalls.length === 1)
        return route.fulfill({
          status: 503,
          body: "Synthetic upstream unavailable",
        });
      if (submitCalls.length === 2)
        return route.fulfill({
          json: {
            code: 409,
            message: "Text generation is temporarily unavailable.",
            data: null,
          },
        });
      assert.equal(body.locale, "zh-TW");
      if (submitCalls.length === 3) {
        await holdQuality;
        return ok({
          passed: false,
          feedback: ["增加夾爪尺寸", "<b>補充安裝方式</b>"],
        });
      }
      if (submitCalls.length === 4) return ok({ passed: false, feedback: [] });
      modelName = "SINGLE-" + body.name;
      accepted = true;
      phase = "queued";
      return ok({ jobId: "job-1", attemptNo: 1, phase });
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
  const submit = page.locator(".generation-panel button.primary");
  await name.waitFor();
  await name.fill("晶圓 e\u0301");
  assert.equal(await page.getByRole("radio").count(), 0);
  await prompt.fill("🤖".repeat(32001));
  assert.equal(await submit.isEnabled(), false);
  await page.getByText("描述最多 32,000 個字元。", { exact: true }).waitFor();
  await prompt.fill("🤖".repeat(32000));
  assert.equal(await submit.isEnabled(), true);
  const unicode = "設計夾爪 🤖 e\u0301\n軸向：\tX";
  await prompt.fill("  " + unicode + " ");
  await submit.click();
  await page.locator(".workshop-api-toast.error").waitFor();
  await submit.click();
  await page.locator(".workshop-api-toast.warning").waitFor();
  assert.equal(
    await page.locator(".workshop-api-toast.warning span").innerText(),
    "Text generation is temporarily unavailable.",
  );
  await page.locator(".workshop-api-toast button").click();
  await submit.click();
  await page.locator("[data-phase=checking]").waitFor();
  await page.getByTestId("prompt-check-no-refresh").waitFor();
  assert.equal(await prompt.isEnabled(), false);
  assert.equal(
    await page.evaluate(
      () =>
        !window.dispatchEvent(new Event("beforeunload", { cancelable: true })),
    ),
    true,
  );
  mkdirSync(".local", { recursive: true });
  async function checkPendingLayout(
    maxHeight,
    screenshot,
    compactViewport = false,
  ) {
    const status = page.locator("[data-phase=checking]");
    if (compactViewport) await submit.scrollIntoViewIfNeeded();
    const layout = await status.evaluate((el) => {
      const bounds = el.getBoundingClientRect();
      const artwork = el
        .querySelector(".prompt-quality-motion")
        .getBoundingClientRect();
      const copy = el
        .querySelector(".prompt-quality-copy")
        .getBoundingClientRect();
      const button = document
        .querySelector(".generation-panel button.primary")
        .getBoundingClientRect();
      const unobstructed = (box) =>
        el.contains(
          document.elementFromPoint(
            box.left + box.width / 2,
            box.top + box.height / 2,
          ),
        );
      const inside = (box) =>
        box.width > 0 &&
        box.height > 0 &&
        box.top >= bounds.top &&
        box.bottom <= bounds.bottom &&
        box.left >= bounds.left &&
        box.right <= bounds.right;
      return {
        height: bounds.height,
        top: bounds.top,
        bottom: bounds.bottom,
        viewport: innerHeight,
        buttonTop: button.top,
        buttonBottom: button.bottom,
        artwork: inside(artwork) && unobstructed(artwork),
        copy: inside(copy) && unobstructed(copy),
        horizontal: document.documentElement.scrollWidth <= innerWidth,
      };
    });
    assert(
      layout.height >= 50 && layout.height < maxHeight,
      JSON.stringify(layout),
    );
    assert(
      layout.artwork && layout.copy && layout.horizontal,
      JSON.stringify(layout),
    );
    assert(
      layout.top >= 0 &&
        layout.bottom <= layout.viewport &&
        layout.buttonTop >= 0 &&
        layout.buttonBottom <= layout.viewport,
      JSON.stringify(layout),
    );
    await page.screenshot({ path: screenshot });
  }
  await checkPendingLayout(130, ".local/prompt-checking-desktop.png");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator(".rail-brand button[aria-expanded=true]").click();
  await checkPendingLayout(150, ".local/prompt-checking-mobile.png", true);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.locator(".rail-brand button[aria-expanded=false]").click();
  releaseQuality();
  await page.locator("[data-phase=rejected]").waitFor();
  assert.equal(await page.getByTestId("prompt-check-no-refresh").count(), 0);
  assert.equal(
    await page.evaluate(() =>
      window.dispatchEvent(new Event("beforeunload", { cancelable: true })),
    ),
    true,
  );
  await page.getByText("<b>補充安裝方式</b>", { exact: true }).waitFor();
  assert.equal(await page.locator("[data-phase=rejected] b").count(), 0);
  assert.equal(await submit.isEnabled(), false);
  await prompt.fill(unicode + "  ");
  assert.equal(await submit.isEnabled(), false);
  await prompt.fill(unicode + "\n安裝孔距 40 mm");
  assert.equal(await submit.isEnabled(), true);
  await submit.click();
  await page.locator("[data-phase=unavailable]").waitFor();
  await submit.click();
  await page.waitForURL(/\/tasks\?teamId=team-1$/);
  assert.equal(submitCalls.length, 5);
  assert(
    submitCalls
      .slice(0, 3)
      .every((call) => call.requestId === submitCalls[0].requestId),
  );
  assert.equal(submitCalls[0].name, "晶圓 é");
  assert.equal(submitCalls[0].prompt, unicode);
  assert.notEqual(submitCalls[3].requestId, submitCalls[0].requestId);
  assert.equal(submitCalls[4].requestId, submitCalls[3].requestId);
  await page.locator(".task-center-review").click();
  await page.waitForURL(/\/tasks\/job-1\?teamId=team-1/);
  await page.locator("dialog.asset-six-modal").waitFor();
  await page.locator("dialog").getByText("排隊中", { exact: true }).waitFor();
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
  assert.equal(await page.locator("dialog .six-gallery-view").count(), 7);
  assert.deepEqual([...new Set(previews)].sort(), views.slice().sort());
  await openText();
  await name.fill("機械手臂");
  await prompt.fill("六軸機械手臂，各關節可旋轉");
  await submit.click();
  await page.waitForURL(/\/tasks\?teamId=team-1$/);
  assert.equal(submitCalls.length, 6);
  assert.notEqual(submitCalls[3].requestId, submitCalls[0].requestId);
  console.log(
    "PASS: Text2CAD fixed URDF input, prompt quality rejection, schema validation and Unicode, 32000 code-point boundary, stable retry, HTTP error vs English warning, queued/running/pending_review polling, seven protected PNG.",
  );
} finally {
  await browser.close();
  await server.close();
}
