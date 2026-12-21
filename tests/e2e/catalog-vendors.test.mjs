import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright-core";
import { createServer } from "vite";

const base = process.env.WORKSHOP_TEST_BASE || "/";
const server = await createServer({
  base,
  server: { host: "127.0.0.1", port: 0 },
});
await server.listen();
const origin = server.resolvedUrls.local[0];
const browser = await chromium.launch(
  process.env.WORKSHOP_CHROMIUM
    ? {
        executablePath: process.env.WORKSHOP_CHROMIUM,
        headless: true,
        args: ["--no-sandbox"],
      }
    : { channel: "chrome", headless: true },
);
const screenshots = fs.mkdtempSync(
  path.join(os.tmpdir(), "workshop-vendor-chips-"),
);
const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aCd0AAAAASUVORK5CYII=",
  "base64",
);
const vendors = [
  { id: "techman", name: "Techman Robot" },
  { id: "delta", name: "Delta Motion" },
  { id: "titan", name: "Titan Systems" },
  { id: "unclassified", name: "Unspecified" },
];
const models = [
  {
    name: "Fab Arm A",
    category: "arm",
    vendor: "techman",
    referenceUrl: "https://example.com/specification",
  },
  {
    name: "Fab Arm B",
    category: "arm",
    vendor: "delta",
    referenceUrl: "javascript:alert(1)",
  },
  { name: "Fab Arm C", category: "arm", vendor: "titan" },
  { name: "Fab Gripper", category: "gripper", vendor: "techman" },
  { name: "Fab Rover", category: "quadruped", vendor: "unclassified" },
].map((model, i) => ({
  ...model,
  id: "test-" + i,
  editable: i === 0,
  version: 1,
  locked: i > 0,
  source: "library",
  dimensions: [95, 36, 44],
}));
const images = new Set();
const button = (page, name) => page.getByRole("button", { name, exact: true });
async function fixture(context) {
  await context.route(/\/api\//, (route) => {
    const request = new URL(route.request().url());
    const reply = (data) =>
      route.fulfill({ json: { code: 0, message: "Success", data } });
    if (request.pathname.endsWith("/access"))
      return reply({ role: "editor", libraryAdmin: false });
    if (/\/(thumb|preview)\//u.test(request.pathname)) {
      if (request.pathname.includes("/preview/test-0/"))
        images.add(request.pathname.split("/").at(-1));
      return route.fulfill({ contentType: "image/png", body: png });
    }
    const params = request.searchParams;
    const size = Number(params.get("pageSize") || 9);
    if (request.pathname.endsWith("/tasks"))
      return reply({
        items: [],
        total: 0,
        revision: 1,
        pageSize: size,
        activeTotal: 0,
      });
    if (params.get("scope") !== "library")
      return reply({ items: [], total: 0, revision: 1 });
    const ids = params.getAll("vendor"),
      query = (params.get("query") || "").toLowerCase(),
      category = params.get("category");
    const narrowed = models.filter(
      (m) =>
        (!category || m.category === category) &&
        m.name.toLowerCase().includes(query),
    );
    const items = narrowed.filter((m) => !ids.length || ids.includes(m.vendor));
    return reply({
      items,
      total: !query && !category && !ids.length ? 10 : items.length,
      revision: 1,
      pageSize: size,
      vendors,
      vendorFacets: vendors.filter((v) =>
        narrowed.some((m) => m.vendor === v.id),
      ),
    });
  });
}

try {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
  });
  await fixture(context);
  const page = await context.newPage();
  page.setDefaultTimeout(7500);
  await page.goto(origin + "library");
  const menu = page.getByRole("group", { name: "廠商", exact: true });
  const categories = page.getByRole("radiogroup", {
    name: "標準庫分類",
    exact: true,
  });
  const arm = categories.getByRole("radio", { name: "機械手臂", exact: true });
  const load = (validate) =>
    page.waitForResponse((r) => {
      const p = new URL(r.url()).searchParams;
      return r.ok() && p.get("scope") === "library" && validate(p);
    });
  const heading = (name) => page.getByRole("heading", { name, exact: true });
  await heading("Fab Arm A").waitFor();
  assert.equal(
    await categories.getByRole("radio", { checked: true }).count(),
    1,
  );
  assert.equal(
    await button(menu, "所有廠商").getAttribute("aria-pressed"),
    "true",
  );
  assert.equal(await menu.getByRole("button").count(), 5);
  assert.equal(await button(page, "上傳標準模型").count(), 0);
  assert.equal(await page.locator("a[href^='javascript:']").count(), 0);
  await page.getByText("廠商選型參考", { exact: true }).click();
  assert.equal(
    await page
      .getByRole("link", { name: "FANUC", exact: true })
      .getAttribute("href"),
    "https://www.fanuc.eu/eu-en/robot-finder",
  );
  await page.getByText("廠商選型參考", { exact: true }).click();
  const next = load((p) => p.get("page") === "2");
  await button(page, "下一頁").click();
  await next;
  const pageSize = page.getByRole("combobox", {
    name: "每頁顯示",
    exact: true,
  });
  assert.equal(await pageSize.inputValue(), "9");
  const resized = load(
    (p) => p.get("page") === "1" && p.get("pageSize") === "18",
  );
  await pageSize.selectOption("18");
  await resized;
  assert.equal(await button(page, "下一頁").isEnabled(), false);

  const techman = button(menu, "Techman Robot"),
    delta = button(menu, "Delta Motion");
  const one = load(
    (p) =>
      p.get("page") === "1" &&
      p.get("pageSize") === "18" &&
      p.getAll("vendor").join() === "techman",
  );
  await techman.focus();
  await page.keyboard.press("Space");
  await one;
  const both = load((p) => p.getAll("vendor").join() === "techman,delta");
  await delta.click();
  await both;
  await heading("Fab Arm B").waitFor();
  assert.equal(await heading("Fab Arm C").count(), 0);
  assert.equal(await menu.locator("button[aria-pressed=true]").count(), 2);
  // Category changes clear old picks, even if one vendor also sells
  // models in the new category. Search alone does not clear a pick.
  const gripper = categories.getByRole("radio", {
    name: "夾爪",
    exact: true,
  });
  const grippers = load(
    (p) => p.get("category") === "gripper" && !p.has("vendor"),
  );
  await gripper.click();
  await grippers;
  await heading("Fab Gripper").waitFor();
  assert.equal(await delta.count(), 0);
  assert.equal(await techman.getAttribute("aria-pressed"), "false");
  assert.equal(
    await button(menu, "所有廠商").getAttribute("aria-pressed"),
    "true",
  );

  const gripQuery = load(
    (p) => p.get("category") === "gripper" && p.get("query") === "Fab",
  );
  await page.getByRole("searchbox").fill("Fab");
  await gripQuery;
  const arms = load(
    (p) =>
      p.get("category") === "arm" &&
      p.get("query") === "Fab" &&
      p.get("page") === "1" &&
      p.get("pageSize") === "18" &&
      !p.has("vendor"),
  );
  await arm.click();
  await arms;
  await heading("Fab Arm A").waitFor();
  assert.equal(await button(menu, "未指定廠商").count(), 0);
  const chooseArmVendor = load(
    (p) => p.get("category") === "arm" && p.get("vendor") === "delta",
  );
  await delta.click();
  await chooseArmVendor;
  const query = load(
    (p) =>
      p.get("query") === "Arm B" &&
      p.get("category") === "arm" &&
      p.getAll("vendor").join() === "delta",
  );
  await page.getByRole("searchbox").fill("Arm B");
  await query;
  await heading("Fab Arm B").waitFor();
  assert.equal(await delta.getAttribute("aria-pressed"), "true");
  assert.equal(await button(menu, "Titan Systems").count(), 0);
  await button(menu, "所有廠商").click();
  assert.equal(
    await button(menu, "所有廠商").getAttribute("aria-pressed"),
    "true",
  );
  await page.getByRole("searchbox").fill("");
  await heading("Fab Arm A").waitFor();
  const toolbar = page.locator(".library-toolbar");
  assert.equal(await toolbar.getByRole("searchbox").count(), 1);
  assert.equal(await toolbar.getByRole("radiogroup").count(), 1);
  const desktopCategory = await categories.boundingBox();
  const desktopSearch = await toolbar.getByRole("searchbox").boundingBox();
  assert.ok(
    Math.abs(
      desktopCategory.y +
        desktopCategory.height / 2 -
        (desktopSearch.y + desktopSearch.height / 2),
    ) < 10,
  );
  await toolbar.screenshot({
    path: path.join(screenshots, "library-toolbar.png"),
  });
  await page.screenshot({
    path: path.join(screenshots, "expanded-vendors.png"),
  });

  await button(page, "檢視 Fab Arm A 規格").click();
  const gallery = page.getByRole("dialog", { name: "Fab Arm A", exact: true });
  await gallery.locator(".six-gallery-grid img").nth(5).waitFor();
  assert.equal(images.size, 6);
  const ref = gallery.getByRole("link", { name: "參考連結", exact: true });
  assert.equal(
    await ref.getAttribute("href"),
    "https://example.com/specification",
  );
  assert.equal(await ref.getAttribute("rel"), "noopener noreferrer");
  assert.equal(await button(gallery, "編輯參考連結").count(), 0);
  await button(gallery, "放大正面").click();
  const active = gallery.locator(".six-gallery-focused .is-current img");
  await active.waitFor();
  const view = async () =>
    new URL(await active.getAttribute("src"), origin).pathname
      .split("/")
      .at(-1);
  assert.equal(await view(), "front");
  await active.hover();
  await page.mouse.wheel(0, 120);
  await gallery
    .locator(".six-gallery-focused .is-current img[src*='/back']")
    .waitFor();
  await page.mouse.wheel(0, -120);
  await gallery
    .locator(".six-gallery-focused .is-current img[src*='/front']")
    .waitFor();
  await page.screenshot({
    path: path.join(screenshots, "library-six-views.png"),
  });

  for (const [route, scope] of [
    ["models", "single"],
    ["models/assemblies", "assembly"],
    ["tasks", "tasks"],
  ]) {
    await page.goto(origin + route);
    assert.equal(await pageSize.inputValue(), "9");
    const resized = page.waitForResponse((response) => {
      const url = new URL(response.url());
      return (
        (scope === "tasks"
          ? url.pathname === "/api/tasks"
          : url.searchParams.get("scope") === scope) &&
        url.searchParams.get("page") === "1" &&
        url.searchParams.get("pageSize") === "36"
      );
    });
    await pageSize.selectOption("36");
    await resized;
    assert.equal(await pageSize.inputValue(), "36");
  }

  const mobile = await browser.newContext({
    viewport: { width: 360, height: 800 },
    isMobile: true,
    hasTouch: true,
  });
  await fixture(mobile);
  const phone = await mobile.newPage();
  await phone.goto(origin + "library?lang=ar-SA");
  const phoneVendors = phone.getByRole("group", {
    name: "الشركات المصنّعة",
    exact: true,
  });
  await button(phoneVendors, "Techman Robot").waitFor();
  assert.equal(await phone.locator("html").getAttribute("dir"), "rtl");
  assert.ok(
    (await button(phoneVendors, "Techman Robot").boundingBox()).height >= 40,
  );
  assert.ok(
    await phone.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  const phoneCategory = await phone
    .locator(".library-toolbar")
    .getByRole("radiogroup")
    .boundingBox();
  const phoneSearch = await phone.getByRole("searchbox").boundingBox();
  assert.ok(phoneSearch.y > phoneCategory.y + phoneCategory.height);
  await phone.screenshot({ path: path.join(screenshots, "mobile-rtl.png") });
  console.log(
    JSON.stringify({
      base,
      screenshots,
      expandedFacets: true,
      realSharedGallery: true,
      wheels: true,
      mobileRTL: true,
      adminDenied: true,
    }),
  );
} finally {
  await browser.close();
  await server.close();
}
