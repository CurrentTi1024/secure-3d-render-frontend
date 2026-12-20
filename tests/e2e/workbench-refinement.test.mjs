import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright-core";
const origin = process.env.WORKSHOP_TEST_ORIGIN;
assert.match(origin ?? "", /^http:\/\/127\.0\.0\.1:\d+$/u);
const shots = fs.mkdtempSync(path.join(os.tmpdir(), "workshop-refinement-"));
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  const desktop = await browser.newPage({
    viewport: { width: 1440, height: 980 },
    reducedMotion: "no-preference",
  });
  await desktop.route(/\/api\/(catalog|tasks)\?/, (route) =>
    route.fulfill({
      json: {
        code: 0,
        message: "Success",
        data: { items: [], total: 0, revision: 1 },
      },
    }),
  );
  await desktop.goto(origin);
  const rows = desktop.locator(".workbench-step"),
    first = rows.first();
  await first.waitFor();
  assert.equal(await rows.count(), 4);
  await desktop.getByText("4 個步驟", { exact: true }).waitFor();
  assert.deepEqual(await rows.locator(".step-number").allTextContents(), [
    "01",
    "02",
    "03",
    "04",
  ]);
  assert.ok(
    await rows
      .locator(".step-number")
      .evaluateAll((nodes) =>
        nodes.every(
          (node) => parseInt(getComputedStyle(node).fontSize, 10) >= 24,
        ),
      ),
  );
  const state = () =>
    rows.evaluateAll((nodes) =>
      nodes.map((n) => {
        const c = getComputedStyle(n),
          r = n.getBoundingClientRect();
        return [
          c.backgroundColor,
          c.backgroundImage,
          r.x,
          r.y,
          r.width,
          r.height,
        ];
      }),
    );
  const before = await state();
  const registration = rows.nth(3).locator(".workbench-registration-link");
  assert.equal(
    await registration.evaluate(
      (node) => getComputedStyle(node).backgroundColor,
    ),
    "rgb(255, 242, 216)",
  );
  assert.equal(
    await registration.evaluate((node) => getComputedStyle(node).color),
    "rgb(129, 71, 9)",
  );
  const defaultTone = (tone) =>
    rows
      .nth(1)
      .locator(`button[data-tool-tone="${tone}"]`)
      .first()
      .evaluate((node) => getComputedStyle(node).backgroundColor);
  assert.equal(await defaultTone("generation"), "rgb(237, 243, 255)");
  assert.equal(await defaultTone("library"), "rgb(237, 246, 243)");
  for (const row of before)
    assert.deepEqual(row.slice(0, 2), ["rgb(255, 255, 255)", "none"]);
  const glyph = first.locator(".step-art");
  assert.equal(Math.round((await glyph.boundingBox()).width), 22);
  await desktop.screenshot({
    path: path.join(shots, "workbench-desktop.png"),
    animations: "disabled",
  });
  for (let i = 0; i < 4; i++) {
    const row = rows.nth(i);
    const tool = row.locator(".step-actions :is(button, a)").first();
    await tool.hover();
    await desktop.waitForFunction(
      (index) =>
        getComputedStyle(document.querySelectorAll(".workbench-step")[index])
          .backgroundColor ===
          (index === 3 ? "rgb(255, 249, 238)" : "rgb(237, 245, 255)") &&
        getComputedStyle(
          document
            .querySelectorAll(".workbench-step")
            [index].querySelector(".step-actions :is(button, a)"),
        ).backgroundColor ===
          (index === 1
            ? "rgb(23, 93, 82)"
            : index === 3
              ? "rgb(146, 80, 15)"
              : "rgb(18, 76, 170)"),
      i,
    );
    const hover = await state();
    assert.deepEqual(
      hover.map((r) => r.slice(4).map((px) => Math.round(px * 16))),
      before.map((r) => r.slice(4).map((px) => Math.round(px * 16))),
    );
    assert.equal(
      hover.filter((r) =>
        ["rgb(237, 245, 255)", "rgb(255, 249, 238)"].includes(r[0]),
      ).length,
      1,
    );
    assert.equal(
      await tool.evaluate((node) => getComputedStyle(node).color),
      "rgb(255, 255, 255)",
    );
  }
  const generator = rows
    .nth(1)
    .locator('button[data-tool-tone="generation"]')
    .first();
  await generator.hover();
  await desktop.waitForFunction(() => {
    const node = document.querySelector(
      'button[data-tool-tone="generation"]:hover',
    );
    return (
      node && getComputedStyle(node).backgroundColor === "rgb(35, 76, 155)"
    );
  });
  await desktop.screenshot({
    path: path.join(shots, "workbench-hover.png"),
    animations: "disabled",
  });
  await registration.hover();
  await desktop.waitForFunction(
    () =>
      getComputedStyle(document.querySelector(".workbench-registration-link"))
        .backgroundColor === "rgb(146, 80, 15)",
  );
  await desktop.screenshot({
    path: path.join(shots, "workbench-registration-hover.png"),
    animations: "disabled",
  });
  await desktop.emulateMedia({ reducedMotion: "reduce" });
  assert.equal(
    await glyph.evaluate((e) => getComputedStyle(e).transform),
    "none",
  );
  assert.equal(
    await glyph.evaluate((e) => getComputedStyle(e).transitionDuration),
    "0s",
  );
  const mobile = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  await mobile.goto(origin);
  await mobile.locator(".workbench-step").last().waitFor();
  assert.ok(
    await mobile.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  );
  await mobile.screenshot({
    path: path.join(shots, "workbench-mobile.png"),
    fullPage: true,
    animations: "disabled",
  });
  console.log(
    JSON.stringify({
      shots,
      rows: 4,
      fourRowHoverAndSolidTool: true,
      reducedMotion: true,
      mobileNoOverflow: true,
    }),
  );
} finally {
  await browser.close();
}
