import assert from "node:assert/strict";

// Click actual control, inspect real decoded content, try zoom and Escape.
// The parent suite verifies the original operation's subsequent wire payload.
export async function inspectImage(
  page,
  trigger,
  { mask = false, markers, shot } = {},
) {
  await trigger.scrollIntoViewIfNeeded();
  await trigger.hover();
  await page.waitForTimeout(200);
  const style = await trigger.evaluate((element) => {
    const s = getComputedStyle(
      element.classList.contains("media-enlarge-thumbnail")
        ? element.querySelector("svg")
        : element,
    );
    const r = element.getBoundingClientRect();
    return { fg: s.color, bg: s.backgroundColor, w: r.width, h: r.height };
  });
  assert(style.w >= 40 && style.h >= 40, "large reachable target");
  const lum = (color) =>
    color
      .match(/\d+/g)
      .slice(0, 3)
      .map((x) => Number(x) / 255)
      .map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4))
      .reduce((sum, x, i) => sum + x * [0.2126, 0.7152, 0.0722][i], 0);
  const [dark, light] = [lum(style.fg), lum(style.bg)].sort((a, b) => a - b);
  assert((light + 0.05) / (dark + 0.05) >= 4.5, JSON.stringify(style));
  await trigger.click();
  const dialog = page.getByTestId("media-inspection");
  await dialog.waitFor();
  const picture = dialog.locator(".media-inspection-image[data-ready=true]");
  await picture.waitFor();
  const geometry = await picture.evaluate((el) => {
    const r = el.getBoundingClientRect(),
      viewport = el.parentElement.getBoundingClientRect();
    const img = el.querySelector("img");
    return {
      fits: r.width <= viewport.width + 1 && r.height <= viewport.height + 1,
      aspect: r.width / r.height,
      native: img.naturalWidth / img.naturalHeight,
      rendered: r.width * r.height,
      viewport: viewport.width * viewport.height,
    };
  });
  assert(geometry.fits && Math.abs(geometry.aspect - geometry.native) < 0.01);
  assert(geometry.rendered > 0);
  if (mask) {
    const overlay = picture.locator("canvas.media-inspection-overlay");
    await overlay.waitFor();
    await page.waitForFunction(() => {
      const el = document.querySelector("canvas.media-inspection-overlay");
      return el?.width > 0 && el?.height > 0;
    });
    assert(
      await overlay.evaluate((el) => {
        const bytes = el
          .getContext("2d")
          .getImageData(0, 0, el.width, el.height).data;
        let selected = false;
        for (let i = 3; i < bytes.length; i += 4) selected ||= bytes[i] === 128;
        return selected;
      }),
      "binary foreground remains visible at full resolution",
    );
  }
  if (markers !== undefined)
    assert.equal(await picture.locator("i").count(), markers);
  if (shot) await shot();
  await dialog.getByRole("button", { name: "放大", exact: true }).click();
  const enlarged = await picture.evaluate((el) => ({
    area: el.offsetWidth * el.offsetHeight,
    scroll:
      el.parentElement.scrollWidth > el.parentElement.clientWidth ||
      el.parentElement.scrollHeight > el.parentElement.clientHeight,
  }));
  assert(enlarged.area > geometry.rendered * 3 && enlarged.scroll);
  await dialog.getByRole("button", { name: "縮小", exact: true }).click();
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "detached" });
  await page.waitForFunction(
    (selector) => document.activeElement?.matches(selector),
    ".media-enlarge-trigger,.media-enlarge-thumbnail",
  );
}

export async function inspectVideo(page, trigger, original, shot) {
  const before = await original.evaluate((el) => ({
    time: el.currentTime,
    paused: el.paused,
  }));
  assert(before.paused, "fixture uses paused original");
  await trigger.click();
  const dialog = page.getByTestId("media-inspection");
  const video = dialog.locator("video");
  await video.waitFor();
  await video.evaluate(async (el) => {
    if (el.readyState < 2)
      await new Promise((resolve) =>
        el.addEventListener("loadeddata", resolve, { once: true }),
      );
    if (el.seeking)
      await new Promise((resolve) =>
        el.addEventListener("seeked", resolve, { once: true }),
      );
  });
  const actual = await video.evaluate((el) => ({
    time: el.currentTime,
    width: el.videoWidth,
    height: el.videoHeight,
    controls: el.controls,
  }));
  assert(actual.width && actual.height && actual.controls);
  assert(
    Math.abs(before.time - actual.time) < 0.08,
    JSON.stringify({ before, actual }),
  );
  if (shot) await shot();
  await video.evaluate(async (el) => {
    el.currentTime = Math.min(
      el.duration * 0.75,
      Math.max(0.1, el.duration - 0.1),
    );
    await el.play();
    await new Promise((resolve) => setTimeout(resolve, 120));
    el.pause();
  });
  await dialog.getByRole("button", { name: "退出全屏" }).click();
  await dialog.waitFor({ state: "detached" });
  const after = await original.evaluate((el) => ({
    time: el.currentTime,
    paused: el.paused,
  }));
  assert.deepEqual(
    after,
    before,
    "preview must not change annotation/playback position",
  );
}
