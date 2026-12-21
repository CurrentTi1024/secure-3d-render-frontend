import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { createServer } from "vite";

const server = await createServer({ server: { host: "127.0.0.1", port: 0 } });
await server.listen();
const browser = await chromium.launch(
  process.env.WORKSHOP_CHROMIUM
    ? { executablePath: process.env.WORKSHOP_CHROMIUM, headless: true }
    : { channel: "chrome", headless: true },
);
const page = await browser.newPage({ viewport: { width: 1440, height: 850 } });
const calls = [];
const vendors = [
  { id: "franka", name: "Franka Robotics" },
  { id: "kuka", name: "KUKA" },
  { id: "unclassified", name: "Unspecified" },
];
const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aCd0AAAAASUVORK5CYII=",
  "base64",
);
const models = {
  franka: Array.from({ length: 12 }, (_, i) => "Panda " + (i + 1)),
  kuka: Array.from({ length: 10 }, (_, i) => "KUKA LWR " + (i + 1)),
  unclassified: ["Unassigned arm"],
};
let release;
const blocked = new Promise((r) => {
  release = r;
});
await page.route("**/api/**", async (route) => {
  const u = new URL(route.request().url());
  const key = u.pathname.slice(5);
  const response = (data) =>
    route.fulfill({ json: { code: 0, message: "", data } });
  if (key === "access") return response({ role: "owner" });
  if (key === "library/taxonomy") return response({ categories: [] });
  if (key === "tasks") return response({ items: [], total: 0, revision: 1 });
  if (key === "catalog") {
    const {
      scope,
      category,
      query = "",
      vendor,
      page: pageNo,
    } = Object.fromEntries(u.searchParams);
    if (scope !== "library")
      return response({ items: [], total: 0, revision: 1 });
    calls.push([category, vendor ?? "", Number(pageNo), query]);
    if (query === "slow") {
      await blocked;
    }
    const matching =
      query === "slow"
        ? vendors.slice(0, 1)
        : vendors.filter((v) =>
            models[v.id].some((name) =>
              name.toLowerCase().includes(query.toLowerCase()),
            ),
          );
    const active = matching.find((v) => v.id === vendor);
    const items = active
      ? models[active.id]
          .filter((n) => n.toLowerCase().includes(query.toLowerCase()))
          .slice((Number(pageNo) - 1) * 9, Number(pageNo) * 9)
          .map((name) => ({ id: name, name }))
      : [];
    return response({
      items,
      revision: 1,
      total: active
        ? models[active.id].filter((n) =>
            n.toLowerCase().includes(query.toLowerCase()),
          ).length
        : matching.reduce((n, v) => n + models[v.id].length, 0),
      vendorFacets: matching,
      vendors,
    });
  }
  if (key.startsWith("catalog/")) {
    const name = decodeURIComponent(key.slice(8));
    return response({
      id: name,
      name,
      dimensions: [20, 20, 20],
      version: 1,
      locked: true,
      editable: false,
      source: "library",
    });
  }
  if (key.startsWith("preview/"))
    return route.fulfill({ body: png, contentType: "image/png" });
  return route.fulfill({ status: 404, json: { code: 404, message: key } });
});
const tree = page.locator("#studio-tree");
const category = tree.locator('[data-category="arm"]');
const summary = (item) => item.locator(":scope > summary");
const vendor = (id) => category.locator('[data-vendor="' + id + '"]');
try {
  await page.goto(server.resolvedUrls.local[0]);
  await page
    .getByRole("navigation", { name: "主選單" })
    .getByRole("button", { name: "3D 編輯器", exact: true })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "新建場景", exact: true })
    .click();
  await category.waitFor();
  const chooser = page
    .locator(".studio-empty")
    .getByRole("button", { name: "選擇模型", exact: true });
  const libraryHeading = tree.locator(".studio-library-head h3");
  const guide = tree.locator("#studio-library-guide");
  async function assertGuideVisible() {
    await guide.waitFor();
    assert.deepEqual(await guide.getByRole("listitem").allTextContents(), [
      "選擇模型",
      "預覽",
      "加入組裝",
    ]);
    assert.equal(
      await libraryHeading.getAttribute("aria-describedby"),
      "studio-library-guide",
    );
    const bounds = await tree.boundingBox(),
      cue = await guide.boundingBox();
    assert.ok(
      cue.x >= bounds.x &&
        cue.x + cue.width <= bounds.x + bounds.width &&
        cue.y >= bounds.y &&
        cue.y + cue.height <= bounds.y + bounds.height,
    );
  }
  async function assertLibraryFocused() {
    await page.waitForFunction(() =>
      document.activeElement?.matches(".studio-library-head h3"),
    );
    assert.ok(await libraryHeading.isVisible());
    assert.equal(await libraryHeading.getAttribute("tabindex"), "-1");
  }
  await chooser.click();
  await assertLibraryFocused();
  await assertGuideVisible();
  await page.keyboard.press("Escape");
  await guide.waitFor({ state: "detached" });
  await chooser.click();
  await assertGuideVisible();
  await page.setViewportSize({ width: 390, height: 850 });
  await page
    .locator(".studio .tools")
    .getByRole("button", { name: "場景與模型庫", exact: true })
    .click();
  await tree.waitFor({ state: "hidden" });
  await guide.waitFor({ state: "detached" });
  await chooser.focus();
  await page.keyboard.press("Enter");
  await assertLibraryFocused();
  await assertGuideVisible();
  const guideSearch = tree.locator("input:not([type=file])");
  await guideSearch.fill("Panda");
  await guide.waitFor({ state: "detached" });
  await guideSearch.fill("");
  await page.setViewportSize({ width: 1440, height: 850 });
  assert.equal(
    await page.locator(".studio-scene-item").count(),
    0,
    "choosing opens the library without adding an asset",
  );
  assert.equal(calls.length, 0);
  await summary(category).focus();
  await page.keyboard.press("Enter");
  await summary(vendor("franka")).waitFor();
  assert.deepEqual(calls, [["arm", "", 1, ""]]);
  assert.equal(await category.locator(".studio-catalog-item").count(), 0);
  assert.match(await summary(vendor("unclassified")).innerText(), /未指定廠商/);
  await summary(vendor("franka")).click();
  await vendor("franka")
    .getByRole("button", { name: "Panda 9", exact: true })
    .waitFor();
  await vendor("franka")
    .getByRole("button", { name: "載入更多", exact: true })
    .click();
  await vendor("franka")
    .getByRole("button", { name: "Panda 12", exact: true })
    .waitFor();
  await summary(vendor("kuka")).click();
  const kuka = vendor("kuka");
  await kuka.getByRole("button", { name: "KUKA LWR 9", exact: true }).waitFor();
  assert.equal(
    await kuka
      .getByRole("button", { name: "KUKA LWR 10", exact: true })
      .count(),
    0,
  );
  assert.deepEqual(calls, [
    ["arm", "", 1, ""],
    ["arm", "franka", 1, ""],
    ["arm", "franka", 2, ""],
    ["arm", "kuka", 1, ""],
  ]);
  async function assertVendorIndent(direction) {
    const result = await kuka.evaluate((group, expectedDirection) => {
      const summary = group.querySelector(":scope > summary");
      const model = group.querySelector(":scope > .studio-catalog-item");
      function textBounds(element) {
        const text = [...element.childNodes].find(
          (node) => node.nodeType === Node.TEXT_NODE && node.textContent.trim(),
        );
        const range = document.createRange();
        range.selectNodeContents(text);
        return range.getBoundingClientRect();
      }
      const heading = textBounds(summary);
      const row = textBounds(model);
      const bounds = group.getBoundingClientRect();
      const button = model.getBoundingClientRect();
      return {
        direction: getComputedStyle(model).direction,
        indent:
          expectedDirection === "rtl"
            ? heading.right - row.right
            : row.left - heading.left,
        fits:
          button.left >= bounds.left - 1 && button.right <= bounds.right + 1,
      };
    }, direction);
    assert.equal(result.direction, direction);
    assert.ok(
      result.indent >= 12,
      `Vendor child needs a clear logical indent: ${JSON.stringify(result)}`,
    );
    assert.ok(
      result.fits,
      "the model row stays within the vendor on narrow layouts",
    );
  }
  await assertVendorIndent("ltr");
  await page.setViewportSize({ width: 390, height: 820 });
  await page.evaluate(() => {
    document.documentElement.dir = "rtl";
  });
  await assertVendorIndent("rtl");
  await page.evaluate(() => {
    document.documentElement.dir = "ltr";
  });
  await page.setViewportSize({ width: 1440, height: 850 });
  await chooser.click();
  await assertGuideVisible();
  await kuka.getByRole("button", { name: "KUKA LWR 1", exact: true }).click();
  await guide.waitFor({ state: "detached" });
  await page
    .locator("#studio-catalog-preview")
    .getByRole("heading", { name: "KUKA LWR 1", exact: true })
    .waitFor();
  await summary(kuka).click();
  await page.locator("#studio-catalog-preview").waitFor({ state: "detached" });
  const search = tree.locator("input:not([type=file])");
  const slowRequest = page.waitForRequest((r) =>
    r.url().includes("query=slow"),
  );
  await search.fill("slow");
  await slowRequest;
  await search.fill("KUKA");
  await summary(kuka).waitFor();
  assert.equal(await vendor("franka").count(), 0);
  await summary(kuka).click();
  await kuka.getByRole("button", { name: "KUKA LWR 1", exact: true }).waitFor();
  const stale = page.waitForResponse((r) => r.url().includes("query=slow"));
  release();
  await stale;
  assert.equal(await vendor("franka").count(), 0);
  assert.ok(calls.every(([cat]) => cat === "arm"));
  console.log(
    "PASS Studio vendor groups: lazy fetch, keyboard/category, independent pagination, preview cleanup and stale search",
  );
} finally {
  release();
  await browser.close();
  await server.close();
}
