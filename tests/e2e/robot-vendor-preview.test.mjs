import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright-core";

// Run only against the freshly seeded local benchmark preview, never production.
const origin = process.env.WORKSHOP_TEST_ORIGIN;
assert.match(origin ?? "", /^http:\/\/127\.0\.0\.1:\d+$/u);
const browser = await chromium.launch({ channel: "chrome", headless: true });
const output = fs.mkdtempSync(
  path.join(os.tmpdir(), "workshop-vendor-preview-"),
);
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 980 },
  });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(origin + "/?lang=zh-TW");
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Robot Library", exact: true })
    .click();
  const card = (name) =>
    page.locator("article.card").getByRole("heading", { name });
  await card(/Panda/).waitFor();
  await card(/xArm/).waitFor();
  const adminEntry = page.getByRole("button", {
    name: "上傳標準模型",
    exact: true,
  });
  // Production/default has no injected adapter; opt-in loopback preview is read-only.
  if (process.env.EXPECT_LOCAL_ADMIN === "1") {
    await adminEntry.click();
    const form = page.locator(".library-admin-form");
    await form.getByText("尚未連接官網上傳服務。", { exact: true }).waitFor();
    assert.equal(
      await form
        .getByRole("button", { name: "上傳標準模型", exact: true })
        .isEnabled(),
      false,
    );
    await form.getByRole("button", { name: "取消", exact: true }).click();
  } else {
    assert.equal(await adminEntry.count(), 0);
  }
  const vendor = page.locator(".vendor-filter-trigger");
  const search = page.getByRole("searchbox");
  assert.ok((await vendor.boundingBox()).x < (await search.boundingBox()).x);
  await vendor.click();
  const choice = (name) => page.getByRole("checkbox", { name, exact: true });
  await choice("KUKA").check();
  const selectedBoth = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return (
      url.pathname === "/api/catalog" &&
      url.searchParams.getAll("vendor").length === 2
    );
  });
  await choice("Franka Robotics").check();
  const both = (await (await selectedBoth).json()).data;
  assert.deepEqual(both.items.map((x) => x.vendor).sort(), [
    "franka-robotics",
    "kuka",
  ]);
  assert.equal(both.vendors.length, 3);
  await card(/KUKA/).waitFor();
  await card(/Panda/).waitFor();
  await card(/xArm/).waitFor({ state: "hidden" });
  await page.screenshot({ path: path.join(output, "vendor-multiple.png") });
  await page.keyboard.press("Escape");
  assert.equal(await vendor.getAttribute("aria-expanded"), "false");
  assert.equal(
    await vendor.evaluate((node) => node === document.activeElement),
    true,
  );
  await search.fill("Panda");
  await card(/KUKA/).waitFor({ state: "hidden" });
  await card(/Panda/).waitFor();
  await page.getByRole("radio", { name: "夾爪", exact: true }).click();
  await card(/Panda/).waitFor({ state: "hidden" });
  await page.getByText("沒有匹配的模型", { exact: true }).waitFor();
  await vendor.click();
  assert.ok(await choice("KUKA").isChecked());
  assert.ok(await choice("Franka Robotics").isChecked());
  await page.getByRole("button", { name: /清除/ }).click();
  await search.fill("");
  await card(/xArm/).waitFor();
  await card(/Panda/).waitFor({ state: "hidden" });
  assert.deepEqual(errors, []);
  console.log(
    "PASS real API + browser vendor OR, vendor/category/name AND, clear, focus, placement",
    output,
  );
} finally {
  await browser.close();
}
