const assert = require("node:assert/strict");
const { chromium } = require("playwright-core");
const { resolve } = require("node:path");
const { pathToFileURL } = require("node:url");

(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 980 },
    });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(
      pathToFileURL(resolve(__dirname, "../../prototypes/prototype-v2.html"))
        .href + "?demo=1",
    );
    await page.evaluate(() => seekWorkshop(11));
    const canvas = page.frameLocator("#studio").locator("#view");
    await canvas.waitFor();
    const bounds = await canvas.boundingBox();
    const read = () =>
      canvas.evaluate(async (el) => {
        await new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(resolve)),
        );
        const pixels = el
          .getContext("2d")
          .getImageData(0, 0, el.width, el.height).data;
        let checksum = 0;
        for (let i = 0; i < pixels.length; i += 4)
          checksum =
            (Math.imul(checksum, 31) +
              pixels[i] +
              3 * pixels[i + 1] +
              7 * pixels[i + 2]) >>>
            0;
        return { pan: pan.slice(), obj: active()?.p.slice() || null, checksum };
      });
    async function dragAndHold(start, shift, button = "right") {
      await page.mouse.move(bounds.x + start[0], bounds.y + start[1]);
      await page.mouse.down({ button });
      await page.mouse.move(
        bounds.x + start[0] + shift[0],
        bounds.y + start[1] + shift[1],
        { steps: 10 },
      );
      const beforeRelease = await read();
      await page.mouse.up({ button });
      for (let i = 0; i < 4; i++)
        assert.deepEqual(
          await read(),
          beforeRelease,
          "release preserves transform and complete canvas pixels",
        );
      return beforeRelease;
    }
    await canvas.evaluate(() => choose(0));
    const sceneStart = await read();
    const afterPan = await dragAndHold(
      [bounds.width * 0.6, bounds.height * 0.5],
      [60, 43],
    );
    assert.notDeepEqual(afterPan.pan, sceneStart.pan, "camera was panned");
    await canvas.evaluate(() => choose(state.nodes[1].id));
    const objectStart = await read();
    const afterObject = await dragAndHold(
      [bounds.width * 0.56, bounds.height * 0.43],
      [-48, 33],
    );
    assert.notDeepEqual(
      afterObject.obj,
      objectStart.obj,
      "selected model was translated",
    );
    assert.deepEqual(afterObject.pan, objectStart.pan);
    await canvas.evaluate(() => setMode("move"));
    const moveStart = await canvas.evaluate(() => demoPick("RX-6"));
    assert(moveStart, "robot surface is visible");
    const afterTool = await dragAndHold(moveStart, [-30, 22], "left");
    assert.notDeepEqual(
      afterTool.obj,
      afterObject.obj,
      "move tool translates the robot",
    );
    assert.deepEqual(errors, []);
    console.log(
      "PASS offline physical right-drag camera and object: no released transform or canvas-pixel flicker",
    );
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
