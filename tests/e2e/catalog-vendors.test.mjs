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
const shots = fs.mkdtempSync(path.join(os.tmpdir(), "workshop-vendors-"));
const vendors = [
  { id: "acme", name: "Acme Robotics" },
  { id: "delta", name: "Delta Motion" },
  { id: "titan", name: "Titan Systems" },
  { id: "unclassified", name: "Unspecified" },
];
const models = [
  { name: "Fab Arm A", category: "arm", vendor: "acme" },
  { name: "Fab Arm B", category: "arm", vendor: "delta" },
  { name: "Fab Arm C", category: "arm", vendor: "titan" },
  { name: "Fab Gripper", category: "gripper", vendor: "acme" },
  { name: "Fab Rover", category: "quadruped", vendor: "acme" },
].map((model, i) => ({
  ...model,
  id: "test-" + i,
  editable: false,
  version: 1,
  locked: true,
  source: "library",
  dimensions: [95, 36, 44],
}));
const open = (page, name) =>
  page.getByRole("button", { name, exact: true }).first().click();
async function fixture(context, choices = vendors) {
  await context.route(/\/api\//, (route) => {
    const request = new URL(route.request().url());
    const reply = (data) =>
      route.fulfill({ json: { code: 0, message: "Success", data } });
    if (request.pathname.endsWith("/access")) return reply({ role: "owner" });
    if (request.pathname.includes("/thumb/"))
      return route.fulfill({ status: 404 });
    const params = request.searchParams;
    if (params.get("scope") !== "library")
      return reply({ items: [], total: 0, revision: 1 });
    const ids = params.getAll("vendor"),
      query = params.get("query").toLowerCase(),
      category = params.get("category");
    const items = models.filter(
      (m) =>
        (!ids.length || ids.includes(m.vendor)) &&
        (!category || m.category === category) &&
        m.name.toLowerCase().includes(query),
    );
    return reply({
      items,
      total: !query && !category && !ids.length ? 10 : items.length,
      revision: 1,
      vendors: choices,
    });
  });
}

try {
  const desktop = await browser.newContext({
    viewport: { width: 1440, height: 900 },
  });
  await fixture(desktop);
  const page = await desktop.newPage();
  page.setDefaultTimeout(7000);
  await page.goto(origin);
  await open(page, "Robot Library");
  const trigger = page.locator(".vendor-filter-trigger");
  const menu = page.getByRole("group", { name: "廠商", exact: true });
  const load = (validate) =>
    page.waitForResponse((r) => {
      const p = new URL(r.url()).searchParams;
      return r.ok() && p.get("scope") === "library" && validate(p);
    });
  const nextPage = load((p) => p.get("page") === "2");
  await open(page, "下一頁");
  await nextPage;
  await trigger.click();
  await page.getByText("所有廠商", { exact: true }).waitFor();
  const acme = menu.getByRole("checkbox", { name: "Acme Robotics" });
  const delta = menu.getByRole("checkbox", { name: "Delta Motion" });
  await menu.getByRole("checkbox", { name: "未指定廠商" }).waitFor();
  const first = load(
    (p) => p.get("page") === "1" && p.getAll("vendor").join() === "acme",
  );
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  assert.ok(await acme.evaluate((node) => document.activeElement === node));
  await page.keyboard.press("Space");
  await first;
  const both = load((p) => p.getAll("vendor").join() === "acme,delta");
  await delta.check();
  await both;
  await page.getByRole("heading", { name: "Fab Arm B", exact: true }).waitFor();
  assert.equal(
    await page.getByRole("heading", { name: "Fab Arm C", exact: true }).count(),
    0,
  );
  assert.equal(await menu.getByRole("checkbox", { checked: true }).count(), 2);
  await page.screenshot({ path: path.join(shots, "desktop.png") });

  await page.keyboard.press("Escape");
  assert.equal(await trigger.getAttribute("aria-expanded"), "false");
  assert.ok(await trigger.evaluate((node) => document.activeElement === node));
  const arms = load(
    (p) =>
      p.get("category") === "arm" && p.getAll("vendor").join() === "acme,delta",
  );
  await page.getByRole("radio", { name: "機械手臂", exact: true }).click();
  await arms;
  await page.getByRole("heading", { name: "Fab Arm A", exact: true }).waitFor();
  assert.equal(
    await page
      .getByRole("heading", { name: "Fab Gripper", exact: true })
      .count(),
    0,
  );
  const search = page.getByRole("searchbox");
  const filtered = load(
    (p) =>
      p.get("query") === "Arm B" &&
      p.getAll("vendor").join() === "acme,delta" &&
      p.get("category") === "arm",
  );
  await search.fill("Arm B");
  await filtered;
  await page.getByRole("heading", { name: "Fab Arm B", exact: true }).waitFor();
  assert.equal(
    await page.getByRole("heading", { name: "Fab Arm A", exact: true }).count(),
    0,
  );
  const categories = page.getByRole("radiogroup", {
    name: "標準庫分類",
    exact: true,
  });
  assert.equal(await categories.getByRole("radio").count(), 8);
  const rover = load(
    (p) =>
      p.get("query") === "Arm B" &&
      p.get("category") === "quadruped" &&
      p.getAll("vendor").join() === "acme,delta",
  );
  await categories
    .getByRole("radio", { name: "四足機器人", exact: true })
    .click();
  await rover;
  await page.getByText("沒有匹配的模型", { exact: true }).waitFor();
  const roverName = load(
    (p) =>
      p.get("query") === "Rover" &&
      p.get("category") === "quadruped" &&
      p.getAll("vendor").join() === "acme,delta",
  );
  await search.fill("Rover");
  await roverName;
  await page.getByRole("heading", { name: "Fab Rover", exact: true }).waitFor();
  await page
    .locator(".card")
    .getByText("四足機器人", { exact: true })
    .waitFor();
  await trigger.click();
  assert.equal(await menu.getByRole("checkbox").count(), vendors.length);
  assert.equal(await menu.getByRole("checkbox", { checked: true }).count(), 2);
  await search.click();
  assert.equal(await trigger.getAttribute("aria-expanded"), "false");
  await trigger.click();
  const clear = load(
    (p) =>
      p.get("query") === "Rover" &&
      !p.has("vendor") &&
      p.get("category") === "quadruped",
  );
  await open(page, "清除選擇");
  await clear;
  await page.getByText("所有廠商", { exact: true }).waitFor();
  assert.equal(await menu.getByRole("checkbox", { checked: true }).count(), 0);

  const mobile = await browser.newContext({
    viewport: { width: 360, height: 800 },
    isMobile: true,
    hasTouch: true,
  });
  await fixture(mobile, []);
  const phone = await mobile.newPage();
  phone.setDefaultTimeout(7000);
  await phone.goto(origin + "?lang=ar-SA");
  await phone.locator(".rail-brand button").first().click();
  await open(phone, "Robot Library");
  const phoneTrigger = phone.locator(".vendor-filter-trigger");
  await phoneTrigger.click();
  await phone
    .getByText("لا توجد شركات مصنّعة متاحة", { exact: true })
    .waitFor();
  assert.equal(await phone.locator("html").getAttribute("dir"), "rtl");
  const triggerBounds = await phoneTrigger.boundingBox();
  const searchBounds = await phone.getByRole("searchbox").boundingBox();
  const overlay = await phone.locator(".vendor-filter-popover").boundingBox();
  assert.ok(triggerBounds.x >= searchBounds.x + searchBounds.width);
  assert.ok(triggerBounds.height >= 44);
  assert.ok(overlay.x >= 0 && overlay.x + overlay.width <= 360);
  assert.ok(
    await phone.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await phone.screenshot({ path: path.join(shots, "mobile-rtl.png") });
  console.log(
    JSON.stringify({
      shots,
      vendorOr: true,
      categoryAndName: true,
      resetPage: true,
      keyboardAndOutside: true,
      mobileRTL: true,
    }),
  );
} finally {
  await browser.close();
  await server.close();
}
