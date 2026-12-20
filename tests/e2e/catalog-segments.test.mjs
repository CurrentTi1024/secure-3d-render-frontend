import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright-core";
import { createServer } from "vite";

const server = await createServer({ server: { host: "127.0.0.1", port: 0 } });
await server.listen();
const origin = server.resolvedUrls.local[0];
const browser = await chromium.launch({ channel: "chrome", headless: true });
const shots = fs.mkdtempSync(path.join(os.tmpdir(), "workshop-segments-"));
const desktop = await browser.newContext({
  viewport: { width: 1440, height: 900 },
});
const page = await desktop.newPage();
page.setDefaultTimeout(7000);
const requests = [];
async function fixtures(context) {
  await context.route(/\/api\/access(?:$|\?)/, (route) =>
    route.fulfill({
      json: { code: 0, message: "OK", data: { role: "owner" } },
    }),
  );
  await context.route(/\/api\/(catalog|tasks)\?/, (route) => {
    requests.push(new URL(route.request().url()).searchParams);
    return route.fulfill({
      json: {
        code: 0,
        message: "OK",
        data: { items: [], total: 0, revision: 1 },
      },
    });
  });
}
await fixtures(desktop);

async function inspect(group, n) {
  const state = await group.evaluate((node) => {
    const buttons = [...node.querySelectorAll("button")];
    const css = (button) => getComputedStyle(button);
    const selected = buttons.filter(
      (button) => button.getAttribute("aria-checked") === "true",
    );
    return {
      count: buttons.length,
      checked: selected.length,
      focusable: buttons.filter((button) => button.tabIndex === 0).length,
      focusAligned: selected[0]?.tabIndex === 0,
      track: css(node).backgroundColor,
      thumb: css(selected[0]).backgroundColor,
      borders: buttons.map((button) => css(button).borderTopWidth),
      muted: buttons
        .filter((button) => button !== selected[0])
        .every((button) => css(button).backgroundColor === "rgba(0, 0, 0, 0)"),
      widths: buttons.map((button) => button.getBoundingClientRect().width),
      xs: buttons.map((button) => button.getBoundingClientRect().x),
      ys: [
        ...new Set(
          buttons.map((button) => Math.round(button.getBoundingClientRect().y)),
        ),
      ],
      isContained: buttons.every((button) => {
        const b = button.getBoundingClientRect(),
          track = node.getBoundingClientRect();
        return b.x >= track.x && b.right <= track.right + 1;
      }),
    };
  });
  assert.equal(state.count, n);
  assert.ok(state.isContained);
  assert.equal(state.checked, 1);
  assert.equal(state.focusable, 1);
  assert.ok(state.focusAligned && state.muted);
  assert.deepEqual(state.borders, Array(n).fill("0px"));
  assert.equal(state.track, "rgb(237, 240, 244)");
  assert.equal(state.thumb, "rgb(255, 255, 255)");
  return state;
}

const open = (page, label) =>
  page.getByRole("button", { name: label, exact: true }).first().click();

try {
  await page.goto(origin);
  await open(page, "我的模型");
  const models = page.getByRole("radiogroup", { name: "模型類別" });
  const single = models.getByRole("radio", { name: "單體模型" });
  const assembly = models.getByRole("radio", { name: "組裝模型" });
  await models.waitFor();
  const first = await inspect(models, 2);
  await single.focus();
  const response = page.waitForResponse((r) =>
    r.url().includes("scope=assembly"),
  );
  await page.keyboard.press("ArrowRight");
  await response;
  assert.equal(await assembly.getAttribute("aria-checked"), "true");
  assert.equal(
    await assembly.evaluate((node) => node === document.activeElement),
    true,
  );
  assert.deepEqual((await inspect(models, 2)).widths, first.widths);
  await page.screenshot({ path: path.join(shots, "my-models-desktop.png") });

  await open(page, "Robot Library");
  const library = page.getByRole("radiogroup", { name: "標準庫分類" });
  const all = library.getByRole("radio", { name: "全部" });
  const arm = library.getByRole("radio", { name: "機械手臂" });
  const gripper = library.getByRole("radio", { name: "夾爪" });
  const unknown = library.getByRole("radio", { name: "未分類" });
  await library.waitFor();
  const wide = await inspect(library, 8);
  assert.equal(wide.ys.length, 1);
  assert.deepEqual(await library.getByRole("radio").allTextContents(), [
    "全部",
    "機械手臂",
    "夾爪",
    "末端工具",
    "靈巧手",
    "四足機器人",
    "零件",
    "未分類",
  ]);
  assert.equal(
    await page.getByRole("combobox", { name: "其他分類" }).count(),
    0,
  );
  const arms = page.waitForResponse((r) => r.url().includes("category=arm"));
  await arm.click();
  await arms;
  const tools = page.waitForResponse((r) =>
    r.url().includes("category=gripper"),
  );
  await page.keyboard.press("ArrowRight");
  await tools;
  assert.equal(await gripper.getAttribute("aria-checked"), "true");
  const unclassified = page.waitForResponse((r) =>
    r.url().includes("category=unclassified"),
  );
  await page.keyboard.press("End");
  await unclassified;
  assert.equal(await unknown.getAttribute("aria-checked"), "true");
  assert.deepEqual((await inspect(library, 8)).widths, wide.widths);
  await page.screenshot({
    path: path.join(shots, "robot-library-desktop.png"),
  });

  await library.evaluate((node) => node.setAttribute("dir", "rtl"));
  const rtl = await inspect(library, 8);
  assert.ok(rtl.xs[0] > rtl.xs[1] && rtl.xs[1] > rtl.xs[2]);
  await page.keyboard.press("ArrowLeft");
  assert.equal(await all.getAttribute("aria-checked"), "true");
  await page.keyboard.press("ArrowRight");
  assert.equal(await unknown.getAttribute("aria-checked"), "true");

  const phone = await browser.newContext({
    viewport: { width: 360, height: 800 },
    isMobile: true,
    hasTouch: true,
  });
  await fixtures(phone);
  const mobile = await phone.newPage();
  mobile.setDefaultTimeout(7000);
  for (const tab of ["single", "library"]) {
    await mobile.goto(origin);
    await open(mobile, "展開選單");
    await open(mobile, tab === "single" ? "我的模型" : "Robot Library");
    const group = mobile.getByRole("radiogroup");
    await group.waitFor();
    const layout = await inspect(group, tab === "single" ? 2 : 8);
    if (tab === "library") {
      assert.ok(layout.ys.length > 1, "one track should wrap on phones");
      const last = group.getByRole("radio", { name: "未分類" });
      await group.getByRole("radio").first().focus();
      await mobile.keyboard.press("End");
      assert.equal(await last.getAttribute("aria-checked"), "true");
      assert.ok(await last.evaluate((node) => node === document.activeElement));
    }
    assert.ok(
      await mobile.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    const touch = await group.getByRole("radio").first().boundingBox();
    assert.ok(touch.height >= 44);
    await mobile.screenshot({ path: path.join(shots, tab + "-mobile.png") });
  }
  assert.ok(requests.some((params) => params.get("scope") === "assembly"));
  console.log(
    JSON.stringify({
      shots,
      desktop: true,
      mobile: true,
      keyboard: true,
      rtl: true,
    }),
  );
} finally {
  await browser.close();
  await server.close();
}
