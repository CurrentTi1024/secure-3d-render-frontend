import assert from "node:assert/strict";
import { chromium } from "playwright-core";
const origin = process.env.WORKSHOP_TEST_ORIGIN;
assert.match(origin ?? "", /^http:\/\/127\.0\.0\.1:\d+$/u);
const browser = await chromium.launch({ channel: "chrome", headless: true });
const page = await browser.newPage();
try {
  const uploads = [];
  page.on("request", (request) => {
    if (request.method() === "POST") uploads.push(request.url());
  });
  await page.goto(origin + "/?lang=zh-TW");
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Robot Library", exact: true })
    .click();
  const entry = page.getByRole("button", { name: "上傳標準模型", exact: true });
  const enabled = process.env.EXPECT_LOCAL_ADMIN === "1";
  if (!enabled) {
    await page
      .getByRole("heading", { name: "Robot Library", exact: true })
      .waitFor();
    assert.equal(await entry.count(), 0);
  } else {
    await entry.click();
    const form = page.locator(".library-admin-form");
    await form.getByText("尚未連接官網上傳服務。", { exact: true }).waitFor();
    assert.ok(
      await form
        .getByRole("button", { name: "上傳標準模型", exact: true })
        .isDisabled(),
    );
    await form.getByRole("button", { name: "取消", exact: true }).click();
    await entry.waitFor();
  }
  assert.deepEqual(uploads, []);
  console.log("PASS local admin preview enabled =", enabled, "; no writes");
} finally {
  await browser.close();
}
