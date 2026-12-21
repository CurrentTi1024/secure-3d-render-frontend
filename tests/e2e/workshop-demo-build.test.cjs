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
      holds: [1, 5, 8, 17].map(demoStageHold),
      times: Object.values(window.demoStageTiming),
    }));
    assert.equal(pacing.times.length, 17);
    assert.deepEqual(pacing.holds, [400, 1000, 1800, 1800]);
    assert.ok(pacing.times[16] > pacing.times[15]);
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
      rejectedInLibrary: db.assets.some((a) => a[0].includes("初稿")),
      viewed: Object.values(window.demoViewed).map((views) => [...views]),
      stages: playback.completed,
      ready: db.files.some(
        (f) =>
          f.name === "ASSEMBLY-12 吋晶圓自動上料工作站" && f.nodes.length === 3,
      ),
    }));
    assert.deepEqual(saved, {
      jobs: 2,
      rejected: 1,
      rejectedInLibrary: false,
      viewed: Array.from({ length: 3 }, () => [
        "正面",
        "背面",
        "左側",
        "右側",
        "頂部",
        "底部",
      ]),
      stages: 17,
      ready: true,
    });

    assert.match(
      await page.locator(".registration-preview").textContent(),
      /不會送出報名/,
    );
    assert.equal(await page.locator("a[download]").count(), 0);
    checkIsolation();
    console.log(
      `D1 ${channel}: visible cursor, 17 stages, three complete six-view reviews, 1 rejected and 2 saved jobs, 3-part assembly on registration preview, isolated.`,
    );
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
    for (let n = 1; n <= 17; n++) {
      await step("ArrowRight", n);
      if (n === 3 || n === 7) {
        assert.equal(await page.locator(".resultView").count(), 6);
        assert.equal(await page.evaluate(() => db.jobs[job][2]), "待入庫");
      }
      if (n === 6) {
        assert.equal(await page.evaluate(() => db.jobs[0][2]), "已捨棄");
      }
      if (n === 9 || n === 10 || n === 11)
        assert.equal(await modelCount(), { 9: 0, 10: 2, 11: 3 }[n]);
    }
    await heading(page, "Robotic Workshop 複賽報名").waitFor();
    assert.equal(
      await page.evaluate(() =>
        document.activeElement.getAttribute("aria-label"),
      ),
      "上一步",
    );
    await step("ArrowLeft", 16);
    await page.frameLocator("#studio").locator("canvas").waitFor();
    await step("ArrowRight", 17);
    await heading(page, "Robotic Workshop 複賽報名").waitFor();
    assert.equal(await page.locator("#frameViewer").count(), 0);
    await step("ArrowLeft", 16);
    await button(page, "播放").click();
    await page.waitForFunction(() => playback.done || playback.error);
    assert.equal(await page.evaluate(() => playback.done), true);
    await heading(page, "Robotic Workshop 複賽報名").waitFor();
    await page.goto(demo);
    await button(page, "播放").click();
    await page.waitForFunction(
      () => playback.active && playback.completed >= 1,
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
      `D2 ${channel}: manual playback, keyboard scrubbing through all live screens, studio restored at 16, page click while paused, isolated.`,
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
    } finally {
      await browser.close();
    }
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
