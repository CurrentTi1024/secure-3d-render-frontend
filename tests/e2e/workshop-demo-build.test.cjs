// Verify the deployed, isolated walkthrough, not only its source HTML.
const origin = (process.argv[2] || process.env.WORKSHOP_TEST_URL || "").replace(
  /\/$/,
  "",
);
if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin))
  throw Error("Pass the running loopback preview.");
const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    const p = await browser.newPage({ viewport: { width: 1440, height: 980 } });
    p.setDefaultTimeout(9000);
    const leaks = [];
    p.on("download", (f) => leaks.push(f.suggestedFilename()));
    p.on("request", (r) => {
      if (
        /^https?:/.test(r.url()) &&
        !r.url().startsWith(`${origin}/workshop-demo.html`)
      )
        leaks.push(r.url());
    });
    const button = (name) => p.getByRole("button", { name, exact: true });
    const demo = `${origin}/workshop-demo.html?demo=1`;
    await p.addInitScript(() => {
      const real = window.setTimeout;
      window.setTimeout = (f, ms, ...args) =>
        real(f, ms === 80 ? 11 : ms, ...args);
    });
    await p.goto(demo);
    assert.equal(await p.evaluate(() => playback.active), false);
    await button("播放").click();
    await p.waitForFunction(
      () =>
        playback.active &&
        getComputedStyle(document.querySelector("#demoCursor")).display !==
          "none",
    );
    await button("暂停").click();
    await p.waitForFunction(() => playback.paused);
    await p
      .getByRole("navigation", { name: "主菜单" })
      .getByRole("button", { name: "Text to CAD", exact: true })
      .click();
    await p
      .getByRole("heading", { name: "用文字做模型", exact: true })
      .waitFor();
    assert.equal(await p.evaluate(() => playback.active), false);
    await p.goto(demo);
    await button("播放").click();
    await p.waitForFunction(() => playback.done || playback.error, null, {
      timeout: 75000,
    });
    assert.equal(await p.evaluate(() => playback.done), true);
    await p.getByRole("heading", { name: "我的模型", exact: true }).waitFor();
    await p
      .locator(".modelCard")
      .getByRole("heading", { name: "12 吋晶圆自动上料工位", exact: true })
      .waitFor();
    assert.deepEqual(leaks, []);
    console.log(
      "Deployed offline demo: cursor, manual click after pause, entire assembly saved to My Models, no outgoing requests/downloads.",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
