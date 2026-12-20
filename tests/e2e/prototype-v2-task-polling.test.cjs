(async () => {
  const { chromium } = require("playwright-core");
  const assert = require("node:assert/strict");
  const { pathToFileURL } = require("node:url");
  const path = require("node:path");
  const url = pathToFileURL(
    path.join(__dirname, "../../prototypes/prototype-v2.html"),
  ).href;
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    const page = await browser.newPage();
    const errors = [],
      requests = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    page.on("request", (request) => {
      if (/^https?:/i.test(request.url())) requests.push(request.url());
    });
    await page.clock.install({ time: new Date("2026-12-21T00:00:00.000Z") });
    await page.clock.pauseAt(new Date("2026-12-21T00:00:01.000Z"));
    await page.addInitScript(() =>
      Object.defineProperty(document, "hidden", {
        get: () => !!window.mockHidden,
      }),
    );
    await page.goto(url);
    const read = () =>
      page.evaluate(() => ({
        status: db.jobs[0][2],
        polling: mockJobTimer !== null,
        jobId: db.jobs[0][9],
      }));
    const expected = (status, polling, jobId = "job-1") => ({
      status,
      polling,
      jobId,
    });
    await page.evaluate(() => {
      db.jobs = [
        [
          "測試模型",
          "文字",
          "排隊中",
          "box",
          "",
          Date.now(),
          null,
          null,
          false,
          "job-1",
        ],
      ];
      go(3);
    });
    assert.deepEqual(await read(), expected("排隊中", true));
    assert.equal(
      await page
        .getByRole("button", { name: /重新整理|更新進度|隊列推進/ })
        .count(),
      0,
    );
    await page.clock.fastForward(59_999);
    assert.deepEqual(await read(), expected("排隊中", true));
    await page.clock.fastForward(1);
    assert.deepEqual(await read(), expected("生成中", true));
    await page.evaluate(() => {
      window.mockHidden = true;
      document.dispatchEvent(new Event("visibilitychange"));
    });
    assert.deepEqual(await read(), expected("生成中", false));
    await page.clock.fastForward(120_000);
    assert.deepEqual(await read(), expected("生成中", false));
    await page.evaluate(() => {
      window.mockHidden = false;
      document.dispatchEvent(new Event("visibilitychange"));
    });
    assert.deepEqual(await read(), expected("待入庫", false));
    assert.equal(
      await page.getByRole("button", { name: "檢視結果", exact: true }).count(),
      1,
    );
    await page.evaluate(() => {
      db.jobs[0][2] = "失敗";
      draw();
      detail(0);
    });
    assert.deepEqual(await read(), expected("排隊中", true));
    await page.evaluate(() => go(0));
    await page.clock.fastForward(120_000);
    assert.deepEqual(await read(), expected("排隊中", false));
    await page.evaluate(() => go(3));
    assert.deepEqual(await read(), expected("待入庫", false));
    assert.deepEqual(errors, []);
    assert.deepEqual(requests, []);
    const demo = await browser.newPage();
    await demo.goto(url + "?demo=1");
    await demo.evaluate(() => {
      db.jobs = [
        ["範例模型", "文字", "排隊中", "box", "", Date.now() - 500_000],
      ];
      go(3);
    });
    assert.deepEqual(await demo.evaluate(() => [db.jobs[0][2], mockJobTimer]), [
      "排隊中",
      null,
    ]);
    console.log(
      "PASS task polling: 60s, hidden pause/catch-up, page leave/return, retry ID, terminal stop, demo isolation",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
