(async () => {
  const { chromium } = require("playwright-core"),
    assert = require("node:assert/strict"),
    { pathToFileURL } = require("node:url"),
    path = require("node:path"),
    fs = require("node:fs"),
    os = require("node:os");
  const url =
    pathToFileURL(path.join(__dirname, "../../prototypes/prototype-v2.html"))
      .href + "?demo=1";
  const output =
    process.env.WORKSHOP_PROTOTYPE_AUDIT_DIR ||
    fs.mkdtempSync(path.join(os.tmpdir(), "workshop-library-units-"));
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    const page = await browser.newPage({
        viewport: { width: 1440, height: 980 },
      }),
      errors = [],
      downloads = [],
      requests = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    page.on("download", (d) => downloads.push(d.suggestedFilename()));
    page.on("request", (r) => {
      if (/^https?:/i.test(r.url())) requests.push(r.url());
    });
    await page.goto(url);
    await page.evaluate(() => seekWorkshop(3));
    await page.getByRole("button", { name: "儲存並校正", exact: true }).click();
    const studio = page.frameLocator("#studio"),
      x = studio.getByRole("spinbutton", { name: "尺寸X", exact: true }),
      units = studio.getByRole("combobox", { name: "尺寸單位", exact: true });
    await units.waitFor();
    assert.deepEqual(
      await units.locator("option").evaluateAll((e) => e.map((x) => x.value)),
      ["µm", "mm", "cm", "m", "mil", "in", "ft", "yd"],
    );
    await units.selectOption("in");
    await studio.getByText("1 in = 25.4 mm", { exact: true }).waitFor();
    await x.fill("2.5");
    await x.press("Enter");
    const original = await studio.locator("#view").evaluate(() => ({
      dimensions: active().d.slice(),
      undo: historyBack.length,
    }));
    assert.equal(original.dimensions[0], 63.5);
    for (const [unit, factor] of [
      ["µm", 0.001],
      ["cm", 10],
      ["m", 1000],
      ["mil", 0.0254],
      ["ft", 304.8],
      ["yd", 914.4],
      ["in", 25.4],
      ["mm", 1],
    ]) {
      await units.selectOption(unit);
      assert.equal(Number(await x.inputValue()), 63.5 / factor);
      assert.deepEqual(
        await studio.locator("#view").evaluate(() => ({
          dimensions: active().d.slice(),
          undo: historyBack.length,
        })),
        original,
      );
    }
    await units.selectOption("in");
    await page.screenshot({
      path: path.join(output, "01-calibration-units.png"),
    });
    await studio.locator("#send").click();
    assert.equal(
      await page.evaluate(
        () => db.assets.find((a) => a[0] === fabMachine)[2][0],
      ),
      63.5,
    );
    await page.evaluate(() => seekWorkshop(11));
    await page.evaluate(() => {
      for (let i = 0; i < 17; i++) {
        db.assets.push(["載入測試單體 " + i, "box"]);
        db.files.push({
          name: "載入測試組裝 " + i,
          nodes: [["零件 " + i, "box"]],
          v: 1,
        });
        bots.push(["載入測試機械手臂 " + i, "arm"]);
        robotTypeMetadata.set("載入測試機械手臂 " + i, "arm");
      }
    });
    await studio.locator("#view").evaluate(() => {
      catalog = parent.catalog();
      library();
    });
    const lib = studio.locator("#library"),
      counts = () =>
        Promise.all(
          ["0", "1", "robot:arm"].map((i) =>
            lib.locator(`.entry[data-category-path="${i}"]`).count(),
          ),
        );
    assert.deepEqual(await counts(), [12, 12, 12]);
    assert.deepEqual(
      await lib
        .locator(".robotTypeGroup")
        .evaluateAll((xs) => xs.map((x) => x.dataset.group)),
      [
        "robot:arm",
        "robot:gripper",
        "robot:tool",
        "robot:dexterous_hand",
        "robot:quadruped",
        "robot:part",
        "robot:unclassified",
      ],
    );
    assert.equal(
      await lib.locator('.entry[data-category-path="robot:gripper"]').count(),
      1,
    );
    assert.equal(
      await lib.locator('.entry[data-category-path="robot:tool"]').count(),
      0,
    );
    const armMore = lib.getByRole("button", { name: "機械手臂：載入更多" });
    await armMore.click();
    assert.deepEqual(await counts(), [12, 12, 19]);
    assert.equal(
      await lib.locator('.entry[data-category-path="robot:gripper"]').count(),
      1,
    );
    const entry = lib.locator('.entry[data-category="1"]').nth(8);
    await entry.scrollIntoViewIfNeeded();
    const libScroll = () => lib.evaluate((x) => x.scrollTop),
      before = await libScroll(),
      name = await entry.textContent();
    assert(before > 0, "test with scrolled library");
    const nodes = await studio.locator("[data-node]").count();
    await entry.click();
    const detail = studio.getByRole("region", { name, exact: true });
    await detail.waitFor();
    const measure = () =>
      detail.evaluate((e) => {
        const p = e.getBoundingClientRect(),
          a = libraryAnchor().getBoundingClientRect();
        const l = document.querySelector("#left").getBoundingClientRect(),
          s = document.querySelector("#stage").getBoundingClientRect();
        return {
          gap: p.left - l.right,
          delta: p.top - a.top,
          top: p.top,
          height: p.height,
          bottom: s.bottom,
          anchor: a.top,
          stageTop: s.top,
        };
      });
    const first = await measure();
    assert.equal(first.gap, 8);
    assert.equal(
      first.top,
      Math.max(
        first.stageTop + 8,
        Math.min(first.anchor, first.bottom - first.height - 8),
      ),
    );
    assert.equal(
      await studio.locator("#rightHeading").textContent(),
      "模型屬性",
    );
    await entry.press("Tab");
    assert.equal(
      await detail
        .getByRole("button", { name: "關閉模型預覽" })
        .evaluate((e) => e === document.activeElement),
      true,
    );
    await entry.focus();
    await lib.evaluate((e) => (e.scrollTop += 14));
    await studio
      .locator("#view")
      .evaluate(() => new Promise(requestAnimationFrame));
    const moved = await measure();
    assert.equal(
      moved.top,
      Math.max(
        moved.stageTop + 8,
        Math.min(moved.anchor, moved.bottom - moved.height - 8),
      ),
    );
    await lib.evaluate((e, y) => (e.scrollTop = y), before);
    await studio
      .locator("#view")
      .evaluate(() => new Promise(requestAnimationFrame));
    assert.equal(await detail.locator("img").count(), 1);
    assert.equal(await libScroll(), before);
    assert.equal(await studio.locator("[data-node]").count(), nodes);
    await page.screenshot({
      path: path.join(output, "02-anchored-library-preview.png"),
    });
    const more = lib.getByRole("button", {
      name: "單體模型：載入更多",
      exact: true,
    });
    await more.scrollIntoViewIfNeeded();
    const moreScroll = await libScroll();
    await more.click();
    assert.deepEqual(await counts(), [19, 12, 19]);
    assert.equal(await libScroll(), moreScroll);
    assert(
      await detail.isHidden(),
      "scrolling its anchor out dismisses the preview",
    );
    const moreAssembly = lib.getByRole("button", {
      name: "組裝模型：載入更多",
      exact: true,
    });
    await moreAssembly.click();
    assert.deepEqual(await counts(), [19, 17, 19]);
    await entry.scrollIntoViewIfNeeded();
    await entry.click();
    await detail.getByRole("button", { name: "關閉模型預覽" }).click();
    assert(await detail.isHidden());
    assert.equal(
      await entry.evaluate((e) => e === document.activeElement),
      true,
    );
    await entry.click();
    await detail.getByRole("button", { name: "加入組裝", exact: true }).click();
    assert.equal(await studio.locator("[data-node]").count(), nodes + 1);
    assert(await detail.isHidden());
    assert.deepEqual(errors, []);
    assert.deepEqual(downloads, []);
    assert.deepEqual(requests, []);
    const phone = await browser.newPage({
      viewport: { width: 390, height: 844 },
    });
    await phone.goto(url);
    assert.deepEqual(
      await phone
        .locator(".sequenceIndex")
        .evaluateAll((xs) => xs.map((e) => e.getBoundingClientRect().width)),
      [52, 52, 52, 52],
    );
    assert.deepEqual(
      await phone
        .locator(".stepGlyph")
        .evaluateAll((xs) => xs.map((e) => e.getBoundingClientRect().width)),
      [20, 20, 20, 20],
    );
    await phone.screenshot({
      path: path.join(output, "04-phone-workbench.png"),
      fullPage: true,
    });
    await phone.evaluate(() => seekWorkshop(3));
    await phone
      .getByRole("button", { name: "儲存並校正", exact: true })
      .click();
    await phone
      .frameLocator("#studio")
      .getByRole("combobox", { name: "尺寸單位" })
      .waitFor();
    const mobileUnit = phone
      .frameLocator("#studio")
      .getByRole("combobox", { name: "尺寸單位" });
    const r = await mobileUnit.boundingBox(),
      frame = await phone.locator("#studio").boundingBox(),
      demo = await phone.locator("#workshopDemo").boundingBox();
    assert(
      r.x >= frame.x && r.x + r.width <= 390 && r.y >= frame.y,
      "the whole units control fits the mobile viewport",
    );
    assert(
      demo.y + demo.height <= frame.y + 1,
      "mobile timeline does not overlap editor",
    );
    await mobileUnit.selectOption("ft");
    assert.equal(await mobileUnit.inputValue(), "ft");
    await phone.screenshot({
      path: path.join(output, "03-phone-calibration.png"),
      fullPage: true,
    });
    console.log(
      output +
        " | PASS mm persistence, eight unit choices, independent categories, anchored preview and stable library scroll",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
