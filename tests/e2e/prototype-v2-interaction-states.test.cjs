const assert = require("node:assert/strict");
const { chromium } = require("playwright-core");
const { pathToFileURL } = require("node:url");
const { resolve } = require("node:path");
(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 980 },
      reducedMotion: "reduce",
    });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(
      pathToFileURL(resolve(__dirname, "../../prototypes/prototype-v2.html"))
        .href + "?demo=1",
    );
    const rgb = (loc) =>
      loc.evaluate((e) => getComputedStyle(e).backgroundColor);
    const row = page.locator(".stepRow").nth(1),
      tool = row.locator(".stepTool").first();
    const initial = await rgb(row),
      bounds = await row.boundingBox(),
      toolInitial = await rgb(tool);
    await tool.hover();
    assert.notEqual(await rgb(row), initial);
    assert.equal(await rgb(tool), "rgb(37, 102, 97)");
    assert.notEqual(await rgb(tool), toolInitial);
    assert.deepEqual(await row.boundingBox(), bounds);
    assert.equal(
      await row.evaluate((e) => getComputedStyle(e).transitionDuration),
      "0s",
    );
    await page.evaluate(() => go(4));
    const robot = page.getByRole("group", { name: "標準庫分類" });
    const arm = robot.getByRole("button", { name: "機械手臂", exact: true });
    await arm.focus();
    await page.keyboard.press("Enter");
    assert.equal(await arm.getAttribute("aria-pressed"), "true");
    assert.equal(await arm.evaluate((e) => e === document.activeElement), true);
    assert.equal(await rgb(arm), "rgb(255, 255, 255)");
    assert.equal(await robot.locator('[aria-pressed="true"]').count(), 1);
    const trackColor = await rgb(robot);
    await page.evaluate(() => seekWorkshop(17));
    await page.evaluate(() => {
      history.replaceState(null, "", location.pathname + location.search);
      models(1);
    });
    const card = page.locator(".modelCard").first(),
      cardBase = await rgb(card);
    await card.hover();
    assert.notEqual(await rgb(card), cardBase);
    const model = page.getByRole("group", { name: "模型分類" });
    assert.equal(await rgb(model), trackColor);
    const single = model.getByRole("button", { name: /單體模型/ });
    await single.click();
    assert.equal(await single.getAttribute("aria-pressed"), "true");
    await page.evaluate(() => go(3));
    const job = page.locator(".taskTable tr:has(td)").first(),
      cell = job.locator("td").first();
    const cellBase = await rgb(cell);
    await cell.hover();
    assert.notEqual(await rgb(cell), cellBase);
    await page.evaluate(() => seekWorkshop(11));
    const frame = page.frameLocator("#studio"),
      selected = frame.locator("#list .item.on"),
      other = frame.locator("#list .item:not(.on)").first();
    assert.equal(await rgb(selected), "rgb(220, 236, 255)");
    const otherBase = await rgb(other);
    await other.hover();
    assert.notEqual(await rgb(other), otherBase);
    assert.equal(await rgb(selected), "rgb(220, 236, 255)");
    const mobile = await browser.newPage({
      viewport: { width: 390, height: 844 },
      reducedMotion: "reduce",
    });
    await mobile.goto(
      pathToFileURL(resolve(__dirname, "../../prototypes/prototype-v2.html"))
        .href,
    );
    const entry = mobile.getByRole("button", {
      name: "前往複賽報名",
      exact: true,
    });
    await entry.waitFor();
    const entryBounds = await entry.boundingBox();
    assert(entryBounds.x >= 0 && entryBounds.x + entryBounds.width <= 390);
    const contrast = ([r, g, b], [x, y, z]) => {
      const lum = (vals) =>
        vals
          .map((n) => n / 255)
          .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
          .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
      const values = [lum([r, g, b]), lum([x, y, z])].sort((a, b) => b - a);
      return (values[0] + 0.05) / (values[1] + 0.05);
    };
    const colors = () =>
      entry.evaluate((e) => {
        const style = getComputedStyle(e);
        return [style.backgroundColor, style.color].map((s) =>
          s.match(/[0-9]+/g).map(Number),
        );
      });
    const rest = await colors();
    assert.deepEqual(rest, [
      [255, 242, 216],
      [138, 76, 10],
    ]);
    assert(contrast(...rest) >= 4.5);
    await entry.focus();
    const focus = await colors();
    assert.deepEqual(focus, [
      [146, 80, 15],
      [255, 255, 255],
    ]);
    assert(contrast(...focus) >= 4.5);
    await mobile.keyboard.press("Enter");
    await mobile
      .getByRole("heading", { name: "Robotic Workshop 複賽報名" })
      .waitFor();
    assert.deepEqual(errors, []);
    console.log(
      "PASS shared segmented selectors and persistent hover/focus colors with no layout shift",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
