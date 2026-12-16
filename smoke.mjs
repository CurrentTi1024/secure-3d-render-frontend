import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const b = await chromium.launch({
  channel: process.env.TEST_BROWSER || "chrome",
  headless: true,
  chromiumSandbox: true,
  args: ["--disable-webgl", "--disable-crashpad-for-testing"],
});
try {
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  const events = [],
    errors = [];
  p.on("pageerror", (e) => errors.push(String(e)));
  p.on("response", (r) => {
    if (r.url().includes("/api/")) {
      events.push([r.url().split("/api/")[1], r.status()]);
      if (
        !r.ok() ||
        !["image/png", "application/json"].includes(
          r.headers()["content-type"]?.split(";")[0],
        )
      )
        errors.push(r.url());
    }
  });
  await p.goto("http://127.0.0.1:5178/?legacy");
  const idle = () =>
    p.locator("main[aria-busy=false]").waitFor({ timeout: 12000 });
  await idle();
  if (await p.getByText("载入示例工作站").count()) {
    await p.getByText("载入示例工作站").click();
    await idle();
  }
  assert.ok(
    await p.getByText("本机演示").count(),
    "Only run this smoke test in local demo mode",
  );
  const c = p.locator("canvas");
  await c.waitFor({ timeout: 5000 });
  await p.getByRole("button", { name: "正视", exact: true }).click();
  await idle();
  await p.locator(".node").nth(1).click();
  await idle();
  assert.equal(
    await p.locator(".right .vector").last().locator("input:disabled").count(),
    3,
  );
  if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT });
  const box = await c.boundingBox();
  const pixel = await c.evaluate((c) => {
    const a = c.getContext("2d").getImageData(0, 0, 1000, 700).data;
    for (let y = 250; y < 600; y += 3)
      for (let x = 575; x < 880; x += 3) {
        const i = 4 * (y * 1000 + x);
        if (a[i] > 145 && a[i + 1] < 180 && a[i + 2] < 100 && a[i + 3] === 255)
          return [x, y];
      }
  });
  assert.ok(pixel, "arm missing");
  const x = box.x + (pixel[0] * box.width) / 1000,
    y = box.y + (pixel[1] * box.height) / 700;
  const before = await p.locator(".vector input").first().inputValue();
  await p.mouse.move(x, y);
  await p.mouse.down({ button: "right" });
  const count = events.length;
  await p.mouse.move(x + 33, y - 15, { steps: 15 });
  assert.match(await p.locator("footer").innerText(), /移动预览/);
  assert.equal(events.length, count, "Network traffic while dragging");
  await p.mouse.up({ button: "right" });
  await idle();
  assert.notEqual(
    await p.locator(".vector input").first().inputValue(),
    before,
  );
  await p.locator('[title="撤销位姿或增删"]').click();
  await idle();
  await p.locator(".node").nth(1).click();
  await idle();
  assert.equal(await p.locator(".vector input").first().inputValue(), before);
  assert.deepEqual(errors, []);
  console.log(
    "PASS drag without WebGL / no requests during movement / lock / undo",
    events,
  );
} finally {
  await b.close();
}
