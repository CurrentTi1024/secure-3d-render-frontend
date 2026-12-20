import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright-core";

const origin = process.env.WORKSHOP_TEST_ORIGIN;
assert.match(origin ?? "", /^http:\/\/127\.0\.0\.1:\d+$/u);
const browser = await chromium.launch({ channel: "chrome", headless: true });
const output = fs.mkdtempSync(path.join(os.tmpdir(), "workshop-grid-parity-"));
try {
  const web = await browser.newPage({ viewport: { width: 1440, height: 980 } });
  await web.goto(origin);
  await web.getByRole("button", { name: "開始組裝", exact: true }).click();
  await web.getByRole("button", { name: "新建場景", exact: true }).click();
  const webStage = web.locator(".studio .viewport");
  await webStage.waitFor();
  const grid = await webStage.evaluate((node) => {
    const style = getComputedStyle(node, "::before");
    return {
      minor: style.getPropertyValue("--grid-minor").trim(),
      major: style.getPropertyValue("--grid-major").trim(),
      mask: style.maskImage,
      layers: style.backgroundImage.match(/repeating-linear-gradient/g)?.length,
      emptyColor: style.getPropertyValue("--grid-empty").trim(),
      pointerEvents: style.pointerEvents,
    };
  });
  assert.deepEqual([grid.minor, grid.major], ["#889eb31f", "#90a7c03b"]);
  assert.equal(grid.layers, 2);
  assert.equal(grid.emptyColor, "#889eb328");
  assert.equal(grid.pointerEvents, "none");
  assert.match(grid.mask, /45%/);
  const prototype = await browser.newPage({
    viewport: { width: 1440, height: 980 },
  });
  await prototype.goto(origin + "/workshop-demo.html");
  await prototype
    .getByRole("button", { name: "開始組裝", exact: true })
    .click();
  await prototype
    .getByRole("button", { name: "新增場景", exact: true })
    .click();
  const stage = prototype.frameLocator("#studio").locator("#stage");
  const canvas = stage.locator("#view");
  await canvas.waitFor();
  await canvas.evaluate(
    (node) =>
      new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)),
      ),
  );
  const nonzero = await canvas.evaluate((node) => {
    const pixels = node
      .getContext("2d")
      .getImageData(0, 0, node.width, node.height).data;
    let count = 0;
    for (let i = 3; i < pixels.length; i += 4) if (pixels[i] > 10) count++;
    return count;
  });
  assert.ok(nonzero > 1000);
  await webStage.screenshot({ path: path.join(output, "web-canvas.png") });
  await stage.screenshot({ path: path.join(output, "prototype-canvas.png") });
  console.log(
    JSON.stringify({ output, grid, prototypeNonzeroGridPixels: nonzero }),
  );
} finally {
  await browser.close();
}
