// Exercise the same isolated walkthrough artifact that the production build serves.
const origin = (process.argv[2] || process.env.WORKSHOP_TEST_URL || "").replace(
  /\/$/,
  "",
);
if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin))
  throw Error("Pass the running loopback preview.");
const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");

const demo = `${origin}/workshop-demo.html?demo=1`;
const reference = resolve(__dirname, "../../prototypes/prototype-v2.html");
const heading = (page, name) =>
  page.getByRole("heading", { name, exact: true });
const button = (page, name) => page.getByRole("button", { name, exact: true });

async function open(browser) {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 980 },
  });
  const page = await context.newPage();
  page.setDefaultTimeout(9000);
  const leaks = [];
  const errors = [];
  page.on("download", (f) => leaks.push("download: " + f.suggestedFilename()));
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => {
    const url = new URL(r.url());
    if (
      /^https?:$/.test(url.protocol) &&
      (r.url() !== demo || !r.isNavigationRequest())
    )
      leaks.push(r.url());
  });
  await page.addInitScript(() => {
    const real = window.setTimeout;
    window.setTimeout = (f, ms, ...args) =>
      real(f, ms === 80 ? 11 : ms, ...args);
  });
  await page.goto(demo);
  await heading(page, "建立你的 3D 工作站").waitFor();
  const checkIsolation = () => {
    assert.deepEqual(leaks, []);
    assert.deepEqual(errors, []);
  };
  return { context, page, checkIsolation };
}

async function stageAlignment(browser) {
  for (const viewport of [
    { width: 1440, height: 980 },
    { width: 390, height: 844 },
  ]) {
    const context = await browser.newContext({ viewport });
    try {
      const page = await context.newPage();
      await page.goto(demo);
      await heading(page, "建立你的 3D 工作站").waitFor();
      const alignment = await page
        .locator(".stepSequence .stepRow")
        .evaluateAll(
          (rows, wide) =>
            rows.map((row) => {
              const center = (el) => {
                const bounds = el.getBoundingClientRect();
                return bounds.top + bounds.height / 2;
              };
              const badge = row.querySelector(".sequenceIndex");
              const anchor = wide ? row : row.querySelector(".stepCopy");
              return Math.abs(center(badge) - center(anchor));
            }),
          viewport.width > 1000,
        );
      assert.equal(alignment.length, 4);
      for (const offset of alignment)
        assert.ok(
          offset <= 1,
          "Off-center step at " + viewport.width + "px: " + offset + "px",
        );
      await button(page, "開始組裝").click();
      const editor = page.frameLocator("#studio");
      await editor.locator("#emptyImport").click();
      const dialog = page.getByRole("dialog");
      const hint = dialog.locator("#importFileLabel");
      assert.match(await hint.textContent(), /最大 32 MiB（7z 請用正式網頁）/);
      assert.ok(
        await hint.evaluate((el) => {
          const drop = el.closest(".importDrop").getBoundingClientRect();
          const hint = el.getBoundingClientRect();
          return (
            el.scrollWidth <= el.clientWidth + 1 &&
            el.scrollHeight <= el.clientHeight + 1 &&
            hint.bottom <= drop.bottom - 5
          );
        }),
        "entire drop zone helper should remain visible",
      );
      assert.match(
        await dialog.locator(".fixedName > span").textContent(),
        /SINGLE-/,
      );
    } finally {
      await context.close();
    }
  }
}

async function fullPlayback(browser, channel) {
  const { context, page, checkIsolation } = await open(browser);
  try {
    await page.evaluate(() => {
      window.demoStageTiming = {};
      window.demoViewed = {};
      window.demoDecision = {};
      new MutationObserver(() => {
        const label = document.querySelector(".viewHero img")?.alt;
        const result = db.jobs[job]?.[0];
        if (label && result)
          (window.demoViewed[result] ??= new Set()).add(label);
      }).observe(document.querySelector("dialog"), {
        childList: true,
        subtree: true,
      });
      window.captureWorkshopState = (index) => {
        window.demoStageTiming[index] = performance.now();
        if ([3, 4, 7, 8].includes(index)) {
          window.demoDecision[index] =
            document
              .querySelector("#workshopDemo .demoSub")
              ?.textContent.includes("不滿意") ?? false;
        }
      };
    });
    await button(page, "播放").click();
    await page.waitForFunction(() => {
      const style = getComputedStyle(document.querySelector("#demoCursor"));
      const bounds = document
        .querySelector("#demoCursor")
        .getBoundingClientRect();
      return (
        playback.active &&
        style.display !== "none" &&
        style.visibility !== "hidden" &&
        Number(style.opacity) > 0 &&
        bounds.width > 0 &&
        bounds.height > 0
      );
    });
    await page.waitForFunction(() => playback.done || playback.error, null, {
      timeout: 110000,
    });
    assert.equal(
      await page.evaluate(() => playback.done),
      true,
      await page.evaluate(() => playback.caption),
    );
    const pacing = await page.evaluate(() => ({
      holds: [1, 4, 5, 8, 18].map(demoStageHold),
      times: Object.values(window.demoStageTiming),
    }));
    assert.equal(pacing.times.length, 18);
    assert.deepEqual(pacing.holds, [400, 2200, 1000, 2200, 1800]);
    assert.ok(pacing.times[17] > pacing.times[16]);
    await heading(page, "Robotic Workshop 複賽報名").waitFor();
    assert.equal(await page.locator("#studio").count(), 0);
    await page
      .locator(".registrationSelection")
      .getByRole("heading", {
        name: "ASSEMBLY-12 吋晶圓自動上料工作站",
        exact: true,
      })
      .waitFor();

    const saved = await page.evaluate(() => ({
      jobs: db.jobs.filter((j) => j[2] === "已儲存").length,
      rejected: db.jobs.filter((j) => j[2] === "已捨棄").length,
      textJobs: db.jobs.filter((j) => j[1] === "文字").length,
      viewed: Object.values(window.demoViewed).map((views) => [...views]),
      decision: window.demoDecision,
      stages: playback.completed,
      ready: db.files.some(
        (f) =>
          f.name === "ASSEMBLY-12 吋晶圓自動上料工作站" && f.nodes.length === 3,
      ),
    }));
    assert.deepEqual(saved, {
      jobs: 2,
      rejected: 0,
      textJobs: 1,
      viewed: Array.from({ length: 2 }, () => ["正面", "左側"]),
      decision: { 3: false, 4: true, 7: false, 8: true },
      stages: 18,
      ready: true,
    });

    assert.match(
      await page.locator(".registration-preview").textContent(),
      /不會送出報名/,
    );
    assert.equal(await page.locator("a[download]").count(), 0);
    checkIsolation();
    console.log(
      `D1 ${channel}: visible cursor, 18 stages, one enlarged view and one switch per review, separate decisions, one text generation and 2 saved jobs, 3-part assembly on registration preview, isolated.`,
    );
  } finally {
    await context.close();
  }
}

async function rejectWithoutRedo(browser) {
  const { context, page, checkIsolation } = await open(browser);
  try {
    for (let n = 1; n <= 4; n++) {
      await button(page, "下一步").click();
      await page.waitForFunction(
        (i) => !playback.seeking && playback.completed === i,
        n,
      );
    }
    await page
      .locator("#workshopDemo .demoSub")
      .filter({ hasText: /不滿意/ })
      .waitFor();
    await button(page, "廢棄結果").click();
    await button(page, "保留結果").click();
    assert.equal(await page.evaluate(() => db.jobs[job][2]), "待入庫");
    await button(page, "廢棄結果").click();
    await button(page, "確認廢棄").click();
    assert.equal(await page.evaluate(() => db.jobs[job][2]), "已捨棄");
    assert.equal(await page.evaluate(() => db.assets.length), 0);
    assert.equal(await page.evaluate(() => db.jobs.length), 1);
    checkIsolation();
  } finally {
    await context.close();
  }
}

async function controls(browser, channel) {
  const { context, page, checkIsolation } = await open(browser);
  try {
    // The initial play delay has fully passed without implicitly starting playback.
    await page.waitForTimeout(850);
    assert.ok(
      await page.evaluate(
        () => !playback.active && playback.completed === 0 && !db.jobs.length,
      ),
    );
    await button(page, "下一步").focus();
    const step = async (key, n) => {
      await page.keyboard.press(key);
      await page.waitForFunction(
        (i) => !playback.seeking && playback.completed === i,
        n,
      );
    };
    await step("ArrowRight", 1);
    await heading(page, "用照片或影片做模型").waitFor();
    assert.equal(await page.locator("#frameViewer").count(), 0);
    assert.equal(await page.locator("#src img, #src video").count(), 0);
    await page.getByText("還沒選照片或影片", { exact: true }).waitFor();
    assert.equal(
      await page.evaluate(() =>
        document.activeElement.getAttribute("aria-label"),
      ),
      "下一步",
    );
    await step("ArrowLeft", 0);
    await heading(page, "建立你的 3D 工作站").waitFor();
    assert.equal(await page.evaluate(() => db.jobs.length), 0);
    const modelCount = () =>
      page
        .frameLocator("#studio")
        .locator("#view")
        .evaluate(() => window.demoRead().nodes.length);
    for (let n = 1; n <= 18; n++) {
      if ([4, 5, 8, 9].includes(n)) {
        await button(page, "下一步").click();
        await page.waitForFunction(
          (i) => !playback.seeking && playback.completed === i,
          n,
        );
      } else {
        await step("ArrowRight", n);
      }
      if (n === 3 || n === 7) {
        assert.equal(await page.locator(".resultView").count(), 6);
        assert.equal(await page.locator("dialog[open]").count(), 0);
        assert.equal(
          await page
            .locator("#workshopDemo")
            .getByText(/不滿意/)
            .count(),
          0,
        );
      }
      if (n === 4 || n === 8) {
        assert.equal(await page.evaluate(() => db.jobs[job][2]), "待入庫");
        assert.equal(await page.locator("#studio").count(), 0);
        await page
          .locator("#workshopDemo .demoSub")
          .filter({ hasText: /不滿意/ })
          .waitFor();
        assert.equal(await page.locator(".resultDecision").count(), 0);
        assert.equal(
          await page
            .locator(".resultActions")
            .getByText(/不滿意/)
            .count(),
          0,
        );
        assert.deepEqual(
          await page.locator(".resultActions button").allTextContents(),
          ["儲存並校正尺寸", "廢棄結果"],
        );
      }
      if (n === 5 || n === 9) {
        const studio = page.frameLocator("#studio");
        assert.equal(await modelCount(), 1);
        assert.equal(
          await studio.getByLabel("尺寸X", { exact: true }).inputValue(),
          n === 5 ? "1200" : "325",
        );
        await studio.getByRole("button", { name: "儲存校正並繼續" }).waitFor();
      }
      if (n === 10 || n === 11 || n === 12)
        assert.equal(await modelCount(), { 10: 0, 11: 2, 12: 3 }[n]);
    }
    await heading(page, "Robotic Workshop 複賽報名").waitFor();
    assert.equal(
      await page.evaluate(() =>
        document.activeElement.getAttribute("aria-label"),
      ),
      "上一步",
    );
    await step("ArrowLeft", 17);
    await page.frameLocator("#studio").locator("canvas").waitFor();
    await step("ArrowRight", 18);
    await heading(page, "Robotic Workshop 複賽報名").waitFor();
    assert.equal(await page.locator("#frameViewer").count(), 0);
    await step("ArrowLeft", 17);
    await button(page, "播放").click();
    await page.waitForFunction(() => playback.done || playback.error);
    assert.equal(await page.evaluate(() => playback.done), true);
    await heading(page, "Robotic Workshop 複賽報名").waitFor();
    await page.goto(demo);
    for (let n = 1; n <= 5; n++) {
      await button(page, "下一步").click();
      await page.waitForFunction(
        (i) => !playback.seeking && playback.completed === i,
        n,
      );
    }
    await button(page, "播放").click();
    await page.waitForFunction(
      () => playback.active && playback.completed >= 6,
    );
    await button(page, "暫停").click();
    await page.waitForFunction(() => playback.paused);
    await page
      .getByRole("navigation", { name: "主選單" })
      .getByRole("button", { name: "Text to CAD", exact: true })
      .click();
    await heading(page, "用文字做模型").waitFor();
    await page.waitForTimeout(450);
    assert.equal(await page.evaluate(() => playback.active), false);
    await heading(page, "用文字做模型").waitFor();
    assert.equal(await page.locator("a[download]").count(), 0);
    checkIsolation();
    console.log(
      `D2 ${channel}: manual playback, keyboard scrubbing through all live screens, studio restored at 17, page click while paused, isolated.`,
    );
  } finally {
    await context.close();
  }
}

(async () => {
  const response = await fetch(demo);
  assert.equal(response.status, 200);
  assert.deepEqual(
    Buffer.from(await response.arrayBuffer()),
    readFileSync(reference),
    "deployed walkthrough must match the approved HTML byte-for-byte",
  );
  const channels = String(
    process.env.WORKSHOP_DEMO_CHANNELS || "chrome,msedge",
  ).split(",");
  for (const channel of channels) {
    const executablePath = process.env.WORKSHOP_DEMO_EXECUTABLE;
    const browser = await chromium.launch({
      ...(executablePath ? { executablePath } : { channel }),
      headless: true,
    });
    try {
      await stageAlignment(browser);
      await fullPlayback(browser, channel);
      await controls(browser, channel);
      await rejectWithoutRedo(browser);
    } finally {
      await browser.close();
    }
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
