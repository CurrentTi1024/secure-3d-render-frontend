const assert = require("node:assert/strict");
const { chromium } = require("playwright-core");
const { pathToFileURL } = require("node:url");
const { resolve } = require("node:path");
(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    const p = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    await p.goto(
      pathToFileURL(resolve(__dirname, "../../prototypes/prototype-v2.html"))
        .href,
    );
    await p.evaluate(() => go(4));
    const categories = p.getByRole("group", { name: "標準庫分類" });
    assert.deepEqual(await categories.getByRole("button").allTextContents(), [
      "全部",
      "機械手臂",
      "夾爪",
      "末端工具",
      "靈巧手",
      "四足機器人",
      "零件",
      "未分類",
    ]);
    for (const button of await categories.getByRole("button").all()) {
      const r = await button.boundingBox();
      assert(r.x >= 0 && r.x + r.width <= 390, "all mobile segments fit");
      assert(
        await button.evaluate((e) => e.scrollWidth <= e.clientWidth),
        "category label does not clip",
      );
    }
    const emptyCategory = categories.getByRole("button", { name: "末端工具" });
    await emptyCategory.press("Enter");
    assert.equal(await emptyCategory.getAttribute("aria-pressed"), "true");
    assert.equal(await p.getByText("沒有匹配的機器人").count(), 1);
    await categories
      .getByRole("button", { name: "全部", exact: true })
      .press("Enter");
    const trigger = p.getByRole("button", { name: /^供應商/ }),
      panel = p.getByRole("group", { name: "選擇供應商" });
    const search = p.getByRole("searchbox", { name: "搜尋機器人名稱" });
    await trigger.click();
    assert.deepEqual(
      await panel
        .getByRole("checkbox")
        .evaluateAll((xs) => xs.map((e) => e.value)),
      ["內部示範"],
    );
    const bounds = await panel.boundingBox();
    assert(bounds.x >= 0 && bounds.x + bounds.width <= 390);
    await p.evaluate(() => {
      bots.push(
        ["交叉樣例 A", "arm"],
        ["交叉樣例 B", "gripper"],
        ["其他樣例 B", "arm"],
      );
      robotVendorMetadata.set("交叉樣例 A", "測試商 A");
      robotVendorMetadata.set("交叉樣例 B", "測試商 B");
      robotVendorMetadata.set("其他樣例 B", "測試商 B");
      robotTypeMetadata.set("交叉樣例 A", "arm");
      robotTypeMetadata.set("交叉樣例 B", "gripper");
      robotTypeMetadata.set("其他樣例 B", "arm");
      for (let i = 0; i < 9; i++) {
        const name = "分頁測試 " + i;
        bots.push([name, "arm"]);
        robotVendorMetadata.set(name, "測試商 C");
      }
      draw();
    });
    const names = () => p.locator("#robotRows h3").allTextContents();
    await trigger.press("Enter");
    await panel.getByRole("checkbox", { name: "測試商 A" }).press("Space");
    assert.deepEqual(await names(), ["交叉樣例 A"]);
    await panel.getByRole("checkbox", { name: "測試商 B" }).check();
    assert.deepEqual(await names(), ["交叉樣例 A", "交叉樣例 B", "其他樣例 B"]);
    await p.keyboard.press("Escape");
    assert.equal(await trigger.getAttribute("aria-expanded"), "false");
    assert.equal(
      await trigger.evaluate((e) => e === document.activeElement),
      true,
    );
    await p.getByRole("button", { name: "機械手臂", exact: true }).click();
    assert.deepEqual(await names(), ["交叉樣例 A", "其他樣例 B"]);
    await search.fill("交叉");
    assert.deepEqual(await names(), ["交叉樣例 A"]);
    await trigger.click();
    await panel.getByRole("button", { name: "清除選擇" }).click();
    assert.equal(await panel.locator("input:checked").count(), 0);
    await search.click();
    assert.equal(await trigger.getAttribute("aria-expanded"), "false");
    await search.fill("");
    await p.getByRole("button", { name: "全部", exact: true }).click();
    await p.getByRole("button", { name: "下一頁" }).click();
    assert.equal(await p.evaluate(() => rp), 9);
    await trigger.click();
    await panel.getByRole("checkbox", { name: "測試商 C" }).check();
    assert.equal(await p.evaluate(() => rp), 0);
    assert.equal((await names()).length, 9);
    assert.deepEqual(errors, []);
    console.log(
      "PASS real prototype vendors labeled internal, multi-select OR + category and search AND, paging reset, escape/outside/clear, narrow layout",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
