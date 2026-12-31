import {
  fixtureMediaTypes,
  fixtureRuntimeLimits,
  fixtureEditorLimits,
} from "./fixtures/media-policy.mjs";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright-core";
const origin = (process.argv[2] || "").replace(/\/$/u, "");
if (!/^http:\/\/127\.0\.0\.1:\d+(?:\/[\w/-]+)?$/u.test(origin))
  throw Error("Supply an isolated loopback frontend preview.");
const url =
  origin +
  "/workshop-live-demo.html?lang=zh-TW&demo=1&from=workbench&teamId=team";
const browser = await chromium.launch({
  ...(process.env.WORKSHOP_CHROMIUM
    ? { executablePath: process.env.WORKSHOP_CHROMIUM }
    : { channel: "chrome" }),
  headless: true,
});
const page = await browser.newPage({ viewport: { width: 1440, height: 950 } });
const evidence = process.env.WORKSHOP_DEMO_EVIDENCE_DIR;
if (evidence) mkdirSync(evidence, { recursive: true });
const shot = async (name) => {
  if (evidence) await page.screenshot({ path: evidence + "/" + name + ".png" });
};
page.setDefaultTimeout(30000);
page.on("console", (msg) => {
  if (msg.type() === "error") console.error(msg.text());
});
const errors = [],
  network = [];
try {
  await page.route("**/api/**", (r) => {
    if (!r.request().url().endsWith("access/context"))
      throw Error("Demo business request escaped fixture");
    return r.fulfill({
      json: {
        code: 0,
        message: "OK",
        data: {
          runtimeLimits: fixtureRuntimeLimits,
          editorLimits: fixtureEditorLimits,
          actorNt: "MEMBER",
          isAdmin: false,
          workspaces: [
            {
              teamId: "team",
              teamName: "Team",
              role: {
                canRead: true,
                canEdit: true,
                canSubmitRegistration: true,
              },
            },
          ],
          activeTeamId: "team",
          permissions: {
            canRead: true,
            canEdit: true,
            canSubmitRegistration: true,
          },
          libraryAdmin: false,
          features: {
            multiImageGeneration: true,
            multiImageMaxImages: 16,
            multiImageMaxBytes: 104857600,
            surfaceCut: true,
          },
          mediaLimits: {
            ...fixtureMediaTypes,
            interactiveRetryBaseSeconds: 10,
            imageMaxBytes: 10000000,
            videoMaxBytes: 200000000,
            videoMaxSeconds: 180,
          },
        },
      },
    });
  });
  page.on("request", (request) => {
    const u = new URL(request.url());
    if (
      /^https?:$/u.test(u.protocol) &&
      (u.origin !== new URL(origin).origin ||
        (u.pathname.startsWith("/api/") &&
          !u.pathname.endsWith("access/context")) ||
        /\.(glb|urdf|zip)$/iu.test(u.pathname))
    )
      network.push(u.href);
  });
  page.on("download", (item) => network.push(item.suggestedFilename()));
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() => {
    const timer = window.setTimeout.bind(window);
    window.setTimeout = (fn, ms, ...args) =>
      timer(fn, Math.max(5, Number(ms) / 3), ...args);
    window.demoClicks = [];
    window.demoPageDwells = [];
    let previousStep = -1,
      settledAt = null;
    const trackDwell = () => {
      const player = document.querySelector(".demo-player");
      if (!player) return;
      const step = Number(player.dataset.demoStep);
      if (step !== previousStep) {
        if (previousStep > 0 && step === previousStep + 1 && settledAt !== null)
          window.demoPageDwells.push(performance.now() - settledAt);
        previousStep = step;
        settledAt = null;
      }
      if (player.dataset.demoSettled === "true" && settledAt === null)
        settledAt = performance.now();
    };
    new MutationObserver(trackDwell).observe(document, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["data-demo-step", "data-demo-settled"],
    });
    window.demoPauseSelector = "";
    window.demoMaybePause = () => {
      const selector = window.demoPauseSelector;
      const el = selector && document.querySelector(selector);
      const playing = document.querySelector(
        '.demo-player[data-demo-status="playing"]',
      );
      if (!el || !playing || !el.getBoundingClientRect().width) return;
      window.demoPauseSelector = "";
      const buttons = [
        ...document.querySelectorAll(".demo-player-bar button"),
      ].filter((b) => b.textContent.trim() === "暫停");
      buttons.at(-1)?.click();
    };
    const observer = new MutationObserver(window.demoMaybePause);
    observer.observe(document, {
      subtree: true,
      childList: true,
      attributes: true,
    });

    document.addEventListener(
      "click",
      (event) => {
        const target = event.target.closest("button, a, [role=button]");
        if (!target) return;
        const record = {
          step: Number(
            document.querySelector(".demo-player")?.dataset.demoStep,
          ),
          label: target.getAttribute("aria-label") || target.textContent.trim(),
          testid: target.getAttribute("data-testid"),
          at: performance.now(),
          operation: !event.isTrusted && !target.closest(".demo-player-bar"),
        };
        if (record.testid === "multi-confirm-mask")
          record.file = document.querySelector(
            ".multi-photo-order strong",
          )?.textContent;
        window.demoClicks.push(record);
      },
      true,
    );
  });
  await page.goto(url);
  const player = page.locator(".demo-player"),
    workspace = page.locator(".demo-player-workspace");
  await workspace.locator(".workbench-steps").waitFor();
  assert.equal(await player.getAttribute("data-demo-step"), "0");
  assert.equal(await page.locator(".current-guide-chapters").count(), 0);
  assert.equal(await page.locator(".current-guide-image").count(), 0);
  await shot("00-compete-home");
  await page.getByRole("button", { name: "播放", exact: true }).click();
  await player.locator("xpath=.").waitFor();
  await page.getByRole("button", { name: "暫停", exact: true }).last().click();
  await page.locator('.demo-player[data-demo-status="paused"]').waitFor();
  await page.waitForTimeout(650);
  const paused = await player.getAttribute("data-demo-step");
  assert.equal(await player.getAttribute("data-demo-step"), paused);
  async function capture(selector, name, check) {
    await page.evaluate((selector) => {
      window.demoPauseSelector = selector;
      window.demoMaybePause();
    }, selector);
    await page
      .getByRole("button", { name: "繼續播放", exact: true })
      .last()
      .click();
    await page
      .locator('.demo-player[data-demo-status="paused"]')
      .waitFor({ timeout: 90000 });
    await page.locator(selector).first().waitFor();
    const header = await page.evaluate(() => {
      const modal = document.querySelector("dialog[open]");
      const bar =
        modal?.querySelector(".demo-player-modal-bar") ||
        document.querySelector(".demo-player > .demo-player-bar");
      const r = bar.getBoundingClientRect();
      return {
        top: r.top,
        bottom: r.bottom,
        width: r.width,
        viewport: innerWidth,
        dialogTop: modal?.getBoundingClientRect().top,
      };
    });
    assert(
      Math.abs(header.top) <= 1 &&
        Math.abs(header.width - header.viewport) <= 2,
      JSON.stringify(header),
    );
    if (header.dialogTop !== undefined)
      assert(header.dialogTop >= header.bottom + 1, JSON.stringify(header));
    if (check) await check();
    await shot(name);
  }
  await capture(
    '[data-testid="multi-confirm-mask"]:enabled',
    "01-multiview-mask",
    async () => {
      assert.equal(
        await page.locator('[data-testid="multi-photo-select"]').count(),
        3,
      );
    },
  );
  await capture(
    ".stage-review-decision",
    "02-iso-equipment-review",
    async () => {
      assert.equal(await page.locator(".six-gallery-view").count(), 7);
    },
  );
  await capture('[data-testid="cut-after"]', "03-surface-cut-compare");
  await capture(".prompt-option.single", "04-text-prompt-question");
  await capture('[data-testid="prompt-confirm"]:enabled', "05-text-confirm");
  await capture(
    '.demo-player[data-demo-step="12"][data-demo-settled="true"]',
    "06-assembly-three-models",
    async () => {
      assert.equal(await page.locator(".stage-scene-instance").count(), 3);
    },
  );
  await capture(
    '.demo-player[data-demo-step="15"][data-demo-settled="true"]',
    "07-assembly-joints",
  );
  await page
    .getByRole("button", { name: "繼續播放", exact: true })
    .last()
    .click();
  await page
    .locator('.demo-player[data-demo-step="18"][data-demo-status="complete"]')
    .waitFor({ timeout: 120000 });
  assert.equal(
    await workspace
      .getByRole("heading", { name: "參賽提交", exact: true })
      .count(),
    1,
  );
  await workspace.locator(".selection-summary img").waitFor();
  assert.match(
    await workspace.locator(".selection-summary").innerText(),
    /尚未送出/u,
  );
  assert.match(
    await workspace.locator(".selection-summary").innerText(),
    /12 吋晶圓自動上料工作站/u,
  );
  await shot("08-registration-preview");
  const clicks = await page.evaluate(() => window.demoClicks);
  const count = (step, label) =>
    clicks.filter((click) => click.step === step && click.label === label)
      .length;
  // The test accelerates timers to one third; 1.5s and 0.5s therefore
  // require approximately 500ms and 167ms in real Chromium wall time.
  const dwells = await page.evaluate(() => window.demoPageDwells);
  assert.equal(dwells.length, 17);
  assert(
    dwells.every((ms) => ms >= 450),
    "every completed page needs its readable dwell",
  );
  const operations = clicks.filter((click) => click.operation);
  const sameStepGaps = operations
    .slice(1)
    .flatMap((event, i) =>
      event.step === operations[i].step ? [event.at - operations[i].at] : [],
    );
  assert(
    sameStepGaps.length >= 10 && sameStepGaps.every((ms) => ms >= 145),
    "individual scripted operations must not click through too quickly",
  );
  assert.equal(count(2, "分割預覽"), 3);
  assert.equal(
    clicks.filter((c) => c.step === 2 && c.testid === "multi-confirm-mask")
      .length,
    3,
  );
  assert.equal(
    new Set(
      clicks
        .filter((c) => c.testid === "multi-confirm-mask")
        .map((c) => c.file),
    ).size,
    3,
  );
  assert.equal(count(2, "確認目標並送出"), 1);
  assert.equal(
    clicks.filter((c) => c.step === 7 && c.testid === "prompt-send").length,
    2,
  );
  assert.equal(
    clicks.filter((c) => c.step === 7 && c.testid === "prompt-confirm").length,
    1,
  );
  assert.equal(count(11, "加入到場景"), 2);
  assert.equal(count(12, "加入到場景"), 1);
  assert.equal(count(17, "儲存"), 1);
  assert.equal(count(18, "挑選參賽"), 1);
  assert.deepEqual(network, []);
  assert.deepEqual(errors, []);
  assert.equal(page.url(), url);
  console.log(
    "PASS competition current React walkthrough: all four stages, three distinct photo masks, two prompt rounds plus final approval, cut preview, three-model assembly, registration preview, no business API/model traffic.",
  );
} catch (error) {
  console.error(
    await page
      .locator(".demo-player-progress")
      .first()
      .innerText()
      .catch(() => "No demo"),
  );
  if (evidence) await shot("failed-live-demo");
  throw error;
} finally {
  await browser.close();
}
