import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const current = process.env.WORKSHOP_TEST_ORIGIN;
const old = process.env.WORKSHOP_LEGACY_ORIGIN;
for (const origin of [current, old])
  assert.match(origin ?? "", /^http:\/\/127\.0\.0\.1:\d+$/u);
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  for (const [origin, legacy] of [
    [old, true],
    [current, false],
  ]) {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 980 },
    });
    await page.goto(origin + "/?lang=zh-TW");
    await page.getByRole("button", { name: "開始組裝", exact: true }).click();
    await page.getByRole("button", { name: "新建場景", exact: true }).click();
    for (const category of [
      "tool",
      "dexterous_hand",
      "quadruped",
      "unclassified",
    ]) {
      const group = page.locator(
        `#studio-tree details[data-category="${category}"]`,
      );
      await group.locator("summary").click();
      if (legacy) {
        await group
          .getByRole("alert")
          .filter({ hasText: "此預覽的後端版本較舊" })
          .waitFor();
        assert.equal(
          await group
            .getByRole("button", { name: "重試", exact: true })
            .count(),
          0,
        );
      } else {
        await group.getByText("暫無已儲存模型", { exact: true }).waitFor();
        assert.equal(await group.getByRole("alert").count(), 0);
      }
      await group.locator("summary").click();
    }
    const arm = page.locator('#studio-tree details[data-category="arm"]');
    await arm.locator("summary").click();
    await arm.getByRole("button", { name: /Panda/ }).waitFor();
    await page.close();
  }
  console.log(
    "PASS: four new categories distinguish stale API vs empty modern catalog; existing category remains usable.",
  );
} finally {
  await browser.close();
}
