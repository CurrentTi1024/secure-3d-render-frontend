import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const origin = (process.argv[2] || "").replace(/\/$/u, "");
if (!/^http:\/\/127\.0\.0\.1:\d+(?:\/[\w/-]+)?$/u.test(origin))
  throw Error("Supply an isolated loopback frontend preview.");
const url = origin + "/workshop-live-demo.html?lang=zh-TW";
const browser = await chromium.launch({
  ...(process.env.WORKSHOP_CHROMIUM
    ? { executablePath: process.env.WORKSHOP_CHROMIUM }
    : { channel: "chrome" }),
  headless: true,
});
const context = await browser.newContext({
  viewport: { width: 1440, height: 980 },
});
try {
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  await page.route("**/api/robotic-3d-workbench/v1/access/context", (r) =>
    r.fulfill({
      json: {
        code: 0,
        message: "OK",
        data: {
          actorNt: "fixture",
          isAdmin: false,
          workspaces: [
            {
              id: "team",
              teamName: "Team",
              role: {
                canRead: true,
                canEdit: true,
                canSubmitRegistration: true,
              },
            },
          ],
          activeWorkspaceId: "team",
          permissions: {
            canRead: true,
            canEdit: true,
            canSubmitRegistration: true,
          },
          libraryAdmin: false,
        },
      },
    }),
  );
  const leaks = [];
  const errors = [];
  page.on("download", (item) => leaks.push(item.suggestedFilename()));
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("request", (request) => {
    const target = new URL(request.url());
    if (
      /^https?:$/u.test(target.protocol) &&
      (target.origin !== new URL(origin).origin ||
        (target.pathname.startsWith("/api/") &&
          target.pathname !== "/api/robotic-3d-workbench/v1/access/context") ||
        /\.(?:glb|urdf|zip|7z)$/iu.test(target.pathname))
    )
      leaks.push(target.href);
  });
  const response = await page.goto(url);
  assert.equal(response?.status(), 200);
  assert.match(
    await page
      .locator('meta[http-equiv="Content-Security-Policy"]')
      .getAttribute("content"),
    /connect-src 'self'/u,
  );
  const demo = page.locator(".demo-player");
  const workspace = page.locator(".demo-player-workspace");
  const next = () =>
    page.getByRole("button", { name: "下一步", exact: true }).last();
  const previous = () =>
    page.getByRole("button", { name: "上一步", exact: true }).last();
  const at = (step) =>
    page.locator(`.demo-player[data-demo-step="${step}"]`).waitFor();
  await at(0);
  await workspace.locator(".workbench-steps").waitFor();
  await page.waitForTimeout(400);
  assert.equal(await demo.getAttribute("data-demo-step"), "0");

  for (let step = 1; step <= 18; step++) {
    await next().click();
    await at(step);
    if (step === 1) {
      await workspace.getByText("還沒選照片或影片", { exact: true }).waitFor();
      assert.equal(await workspace.locator(".photo-stage img").count(), 0);
    }
    if (step === 3 || step === 7) {
      await workspace
        .locator(".task-result-grid .six-gallery-view")
        .first()
        .waitFor();
      assert.equal(
        await workspace.locator(".task-result-grid .six-gallery-view").count(),
        7,
      );
      assert.equal(
        await demo
          .locator(".demo-player-progress")
          .getByText(/不符合就廢棄/)
          .count(),
        0,
      );
    }
    if (step === 4 || step === 8) {
      await demo
        .locator(".demo-player-progress")
        .getByText(/不符合就廢棄/)
        .waitFor();
      const controls = workspace.locator(
        ".result-decision .dialog-actions button",
      );
      await controls.first().waitFor();
      assert.deepEqual(await controls.allTextContents(), [
        "儲存並校正",
        "廢棄結果",
      ]);
      assert.equal(await workspace.getByText(/不符合就廢棄/).count(), 0);
    }
    if (step === 5 || step === 9) {
      await workspace.getByText("尺寸校正", { exact: true }).first().waitFor();
      await workspace
        .locator(".properties .axes input[type=number]")
        .first()
        .waitFor();
      const values = await workspace
        .locator(".properties .axes input[type=number]")
        .evaluateAll((nodes) => nodes.map((node) => node.value));
      assert.ok(
        values.includes(step === 5 ? "1200" : "325"),
        JSON.stringify(values),
      );
    }
    if (step === 6)
      await workspace
        .getByRole("button", { name: "填入範例", exact: true })
        .waitFor();
    if (step === 10) await workspace.locator(".studio-empty").waitFor();
    if (step === 11 || step === 12) {
      await workspace.locator(".studio-scene-item").first().waitFor();
      assert.equal(
        await workspace.locator(".studio-scene-item").count(),
        step === 11 ? 2 : 3,
      );
    }
  }
  await workspace
    .getByRole("heading", { name: "參賽提交", exact: true })
    .waitFor();
  await workspace
    .locator(".registration-preview .selection-summary img")
    .waitFor();
  await previous().click();
  await at(17);
  await workspace.locator(".viewport").waitFor();
  await next().click();
  await at(18);
  assert.equal(page.url(), url);
  assert.deepEqual(leaks, []);
  assert.deepEqual(errors, []);

  await page.goto(url);
  await page.getByRole("button", { name: "播放", exact: true }).click();
  await page.locator('.demo-player[data-demo-status="playing"]').waitFor();
  await page.getByRole("button", { name: "暫停", exact: true }).last().click();
  await page.locator('.demo-player[data-demo-status="paused"]').waitFor();
  await page
    .getByRole("button", { name: "繼續播放", exact: true })
    .last()
    .click();
  await page.locator('.demo-player[data-demo-status="playing"]').waitFor();
  assert.deepEqual(leaks, []);
  assert.deepEqual(errors, []);
  await page.addInitScript(() => {
    const timer = setTimeout;
    window.setTimeout = (fn, ms, ...args) =>
      timer(fn, Math.max(5, Number(ms) / 3), ...args);
    window.workshopDemoClicks = [];
    document.addEventListener(
      "click",
      (event) => {
        const el = event.target.closest("button, a, [role='button']");
        if (el)
          window.workshopDemoClicks.push({
            step: Number(
              document.querySelector(".demo-player")?.dataset.demoStep,
            ),
            label: el.getAttribute("aria-label") || el.textContent.trim(),
          });
      },
      true,
    );
  });
  await page.goto(url);
  await page.getByRole("button", { name: "播放", exact: true }).click();
  await page
    .locator('.demo-player[data-demo-status="complete"][data-demo-step="18"]')
    .waitFor({ timeout: 120_000 });
  const clicks = await page.evaluate(() => window.workshopDemoClicks);
  const count = (step, label) =>
    clicks.filter((click) => click.step === step && click.label === label)
      .length;
  assert.equal(count(2, "確認目標並送出"), 1);
  assert.equal(count(6, "提交生成"), 1);
  for (const step of [3, 7]) {
    assert.equal(count(step, "放大正面"), 1);
    assert.equal(count(step, "檢視左側"), 1);
  }
  assert.equal(count(11, "加入組裝"), 2);
  assert.equal(count(12, "加入組裝"), 1);
  assert.equal(count(14, "確認安裝"), 1);
  assert.deepEqual(leaks, []);
  assert.deepEqual(errors, []);
  await page.getByRole("button", { name: "結束示範" }).click();
  await page.waitForURL(origin + "/");
  console.log(
    "PASS live React demo: 18 real-UI checkpoints, isolated playback/navigation, two narration-only decisions and no network or model downloads",
  );
} finally {
  await context.close();
  await browser.close();
}
