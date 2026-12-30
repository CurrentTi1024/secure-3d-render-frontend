import assert from "node:assert/strict";

/** Real Chromium mouse movement, not an artificial dispatched dragstart event.
 *  Records capture-phase native drag start before React handlers run. */
export async function assertNoNativeDrag(page, locator) {
  await locator.scrollIntoViewIfNeeded();
  const rect = await locator.boundingBox();
  assert(rect && rect.width > 0 && rect.height > 0, "visible media required");
  const x = rect.x + rect.width * 0.35,
    y = rect.y + rect.height * 0.5;
  await page.evaluate(() => {
    window.__nativeMediaDragCount = 0;
    window.__nativeMediaDragListener = () => window.__nativeMediaDragCount++;
    document.addEventListener(
      "dragstart",
      window.__nativeMediaDragListener,
      true,
    );
  });
  try {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(
      x + Math.min(rect.width * 0.3, 36),
      y + Math.min(rect.height * 0.15, 12),
      { steps: 6 },
    );
    await page.mouse.up();
    assert.equal(
      await page.evaluate(() => window.__nativeMediaDragCount),
      0,
      "preview/marker surface started a native drag",
    );
  } finally {
    await page.evaluate(() => {
      document.removeEventListener(
        "dragstart",
        window.__nativeMediaDragListener,
        true,
      );
      delete window.__nativeMediaDragListener;
      delete window.__nativeMediaDragCount;
    });
  }
}
