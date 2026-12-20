import assert from "node:assert/strict";
import path from "node:path";
import { chromium } from "playwright-core";

const origin = process.env.WORKSHOP_GENERATION_ORIGIN;
assert.match(
  origin ?? "",
  /^http:\/\/127\.0\.0\.1:\d+$/,
  "Use the isolated preview server",
);

const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
  });
  await page.goto(origin + "/?lang=zh-TW");
  await page
    .getByRole("navigation", { name: "主選單" })
    .getByRole("button", { name: "Image/Video to CAD", exact: true })
    .click();
  await page.getByRole("button", { name: "使用範例照片" }).click();

  const photo = page.locator(".generation-photo");
  await photo.waitFor();
  async function mark(x, y) {
    const box = await photo.boundingBox();
    await photo.click({ position: { x: box.width * x, y: box.height * y } });
  }

  const submit = page.getByRole("button", { name: "確認目標並送出" });
  await mark(0.16, 0.56);
  await page.locator('[data-segmentation-fixture="empty"]').waitFor();
  assert.ok(
    await submit.isDisabled(),
    "Background alone must not produce a sample object",
  );
  await page.getByRole("button", { name: "清空標記" }).click();

  await mark(0.5, 0.46);
  await page.locator('[data-segmentation-fixture="annotation"]').waitFor();
  assert.ok(await submit.isEnabled());
  const overlay = page.locator(".generation-mask img").last();
  const alpha = await overlay.evaluate(async (img) => {
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(img, 0, 0);
    return [
      [710, 320],
      [740, 320],
      [480, 447],
      [480, 251],
    ].map(([x, y]) => ctx.getImageData(x, y, 1, 1).data[3]);
  });
  assert.deepEqual(
    alpha,
    [112, 0, 0, 112],
    "Rendered overlay follows the annotated device contour",
  );

  if (process.env.WORKSHOP_SEGMENTATION_CAPTURE) {
    await page.screenshot({
      path: path.resolve(process.env.WORKSHOP_SEGMENTATION_CAPTURE),
      animations: "disabled",
    });
  }

  await page.getByRole("button", { name: "− 排除" }).click();
  await mark(0.62, 0.46);
  await page.locator('[data-segmentation-fixture="empty"]').waitFor();
  assert.ok(
    await submit.isDisabled(),
    "Excluding the annotated object removes the sample mask",
  );
  console.log(
    "PASS: local annotated EFEM mask, transparent background, keep/exclude and honest fixture label",
  );
} finally {
  await browser.close();
}
