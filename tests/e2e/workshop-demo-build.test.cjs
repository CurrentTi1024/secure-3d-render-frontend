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

async function fullPlayback(browser, channel) {
  const { context, page, checkIsolation } = await open(browser);
  try {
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
      stages: playback.completed,
      ready: db.files.some(
        (f) =>
          f.name === "ASSEMBLY-12 吋晶圓自動上料工作站" && f.nodes.length === 3,
      ),
    }));
    assert.deepEqual(saved, { jobs: 2, stages: 15, ready: true });

    assert.match(
      await page.locator(".registration-preview").textContent(),
      /不會送出報名/,
    );
    assert.equal(await page.locator("a[download]").count(), 0);
    checkIsolation();
    console.log(
      `D1 ${channel}: visible cursor, 15 live stages, 2 saved jobs, 3-part assembly on registration preview, isolated.`,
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
    for (let n = 1; n <= 15; n++) await step("ArrowRight", n);
    await heading(page, "Robotic Workshop 複賽報名").waitFor();
    assert.equal(
      await page.evaluate(() =>
        document.activeElement.getAttribute("aria-label"),
      ),
      "上一步",
    );
    await step("ArrowLeft", 14);
    await page.frameLocator("#studio").locator("canvas").waitFor();
    await step("ArrowRight", 15);
    await heading(page, "Robotic Workshop 複賽報名").waitFor();
    assert.equal(await page.locator("#frameViewer").count(), 0);
    await step("ArrowLeft", 14);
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
      `D2 ${channel}: manual playback, keyboard scrubbing through all live screens, studio restored at 14, page click while paused, isolated.`,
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
    const browser = await chromium.launch({ channel, headless: true });
    try {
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
