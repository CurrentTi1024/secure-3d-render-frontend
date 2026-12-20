import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const origin = process.env.WORKSHOP_TEST_ORIGIN;
assert.match(origin ?? "", /^http:\/\/127\.0\.0\.1:\d+$/u);
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 980 },
  });
  await page.goto(origin + "/?lang=zh-TW");
  await page.getByRole("button", { name: "開始組裝", exact: true }).click();
  await page.getByRole("button", { name: "新建場景", exact: true }).click();
  await page
    .locator('#studio-tree details[data-category="arm"] > summary')
    .click();
  await page
    .locator("#studio-tree")
    .getByRole("button", { name: /Panda/ })
    .click();
  await page
    .locator("#studio-catalog-preview")
    .getByRole("button", { name: "加入組裝", exact: true })
    .click();

  const surface = page.locator(".studio .surface");
  await surface.waitFor();
  const finalImage = surface
    .locator("[data-frame-layer=current] img:visible")
    .last();
  const transform = () =>
    finalImage.evaluate((node) => getComputedStyle(node).transform);
  async function assertSmoothTranslation() {
    await page
      .locator(
        '.surface[aria-busy="false"] [data-frame-layer=current] img:visible',
      )
      .last()
      .evaluate((img) => img.decode());
    const before = await surface.getAttribute("data-frame");
    const box = await surface.boundingBox();
    let releaseFetch;
    let requestReceived;
    const gated = new Promise((resolve) => {
      releaseFetch = resolve;
    });
    const requested = new Promise((resolve) => {
      requestReceived = resolve;
    });
    const intercept = async (route) => {
      requestReceived(route.request().postDataJSON());
      await gated;
      await route.continue();
    };
    await page.route("**/api/drafts/frame", intercept, { times: 1 });
    await page.evaluate(() => {
      const decode = HTMLImageElement.prototype.decode;
      window.translationDecodeEntered = false;
      let release;
      const gate = new Promise((resolve) => {
        release = resolve;
      });
      window.finishTranslationDecode = () => {
        HTMLImageElement.prototype.decode = decode;
        release();
      };
      HTMLImageElement.prototype.decode = async function () {
        window.translationDecodeEntered = true;
        await gate;
        return decode.apply(this);
      };
    });
    try {
      const x = Math.floor(box.x + box.width / 2),
        y = Math.floor(box.y + box.height / 2);
      await page.mouse.move(x, y);
      await page.mouse.down({ button: "right" });
      await page.mouse.move(x + 42, y + 29, { steps: 5 });
      assert.equal(await transform(), "matrix(1, 0, 0, 1, 42, 29)");
      await page.mouse.up({ button: "right" });
      const payload = await requested;
      assert.equal(await surface.getAttribute("data-frame"), before);
      assert.equal(await transform(), "matrix(1, 0, 0, 1, 42, 29)");
      releaseFetch();
      await page.waitForFunction(() => window.translationDecodeEntered);
      assert.equal(await surface.getAttribute("data-frame"), before);
      assert.equal(await transform(), "matrix(1, 0, 0, 1, 42, 29)");
      await page.evaluate(() => {
        window.stagedImage = document.querySelector(
          "[data-frame-layer=staged] [data-frame-bitmap=composite]",
        );
        window.finishTranslationDecode();
      });
      await page.waitForFunction(
        (previous) =>
          document.querySelector(".surface").dataset.frame !== previous,
        before,
      );
      const result = await finalImage.evaluate((image) => ({
        offset: getComputedStyle(image).transform,
        available: image.complete && image.naturalWidth > 0,
      }));
      assert.ok(
        ["none", "matrix(1, 0, 0, 1, 0, 0)"].includes(result.offset),
        result.offset,
      );
      assert.ok(result.available);
      assert.ok(
        await finalImage.evaluate((img) => img === window.stagedImage),
        "actual staged DOM image must be promoted",
      );
      return payload;
    } finally {
      releaseFetch();
      await page.evaluate(() => window.finishTranslationDecode?.());
      await page.unroute("**/api/drafts/frame", intercept);
    }
  }
  const move = await assertSmoothTranslation();
  assert.ok(move.selected);
  assert.ok(move.scene.instances[0].positionMm.some((value) => value !== 0));
  const selectedFrame = await surface.getAttribute("data-frame");
  await page.keyboard.press("Escape");
  await page.waitForFunction(
    (previous) => document.querySelector(".surface").dataset.frame !== previous,
    selectedFrame,
  );
  const pan = await assertSmoothTranslation();
  assert.equal(pan.selected, "");
  assert.notDeepEqual(pan.center, move.center);
  console.log(
    "PASS object and camera keep final drag preview through delayed renderer and delayed image decoding.",
  );
} finally {
  await browser.close();
}
