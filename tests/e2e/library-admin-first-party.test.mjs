import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright-core";
import { createServer } from "vite";

const server = await createServer({ server: { host: "127.0.0.1", port: 0 } });
await server.listen();
const browser = await chromium.launch(
  process.env.WORKSHOP_CHROMIUM
    ? {
        executablePath: process.env.WORKSHOP_CHROMIUM,
        args: ["--no-sandbox"],
        headless: true,
      }
    : { channel: "chrome", headless: true },
);
const origin = server.resolvedUrls.local[0];
const shots = fs.mkdtempSync(
  path.join(os.tmpdir(), "workshop-admin-taxonomy-"),
);
const libTitle = "上傳標準模型";
const fileText = '<robot name="synthetic"><link name="base"/></robot>';
const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aCd0AAAAASUVORK5CYII=",
  "base64",
);
const categories = [{ id: "part", name: "Part" }],
  vendors = [{ id: "example", name: "Example Robotics" }];
const reads = [],
  writes = [],
  forms = [],
  referenceWrites = [];
let allowed = true,
  revision = 7,
  deniedQuery = false,
  storedAsset;
let staleSeen, releaseStale;
const stale = new Promise((done) => {
  staleSeen = done;
});
const hold = new Promise((done) => {
  releaseStale = done;
});
const page = await browser.newPage({ viewport: { width: 1440, height: 980 } });
page.setDefaultTimeout(7000);
const apiFixture = async (route) => {
  const req = route.request();
  const url = new URL(req.url());
  const endpoint = url.pathname.slice(5);
  const header = req.headers();
  assert.equal(header["x-workshop-library-admin"], undefined);
  const reply = (data, code = 0, message = "") =>
    route.fulfill({ json: { code, message, data } });
  if (endpoint === "access") {
    reads.push(endpoint);
    return reply({ role: "editor", libraryAdmin: allowed });
  }
  if (endpoint === "library-admin/taxonomy") {
    if (!allowed) return reply(null, 403, "Permission denied");
    if (req.method() === "POST") {
      const { kind, name } = req.postDataJSON();
      const option =
        kind === "category"
          ? { id: "custom-edge-fixture", name }
          : { id: "custom-acme", name };
      (kind === "category" ? categories : vendors).push(option);
      writes.push({ kind, name });
      return reply(option);
    }
    const kind = url.searchParams.get("kind"),
      query = url.searchParams.get("query");
    reads.push([kind, query]);
    if (query === "Old delayed") {
      staleSeen();
      await hold;
      return reply({ items: [{ id: "old", name: "Old result" }] }).catch(
        () => {},
      );
    }
    if (query === "Server error" && !deniedQuery) {
      deniedQuery = true;
      return reply(null, 503, "Simulated fault");
    }
    const items = (kind === "category" ? categories : vendors).filter(
      ({ name }) => name.toLowerCase().includes(query.toLowerCase()),
    );
    return reply({ items });
  }
  if (endpoint === "library-admin/assets/test-standard/reference") {
    assert.ok(allowed);
    const edit = req.postDataJSON();
    assert.equal(edit.expectedRevision, revision);
    referenceWrites.push(edit.referenceUrl);
    storedAsset.referenceUrl = edit.referenceUrl ?? undefined;
    return reply({
      id: storedAsset.id,
      referenceUrl: edit.referenceUrl,
      revision: ++revision,
    });
  }
  if (endpoint === "library-admin/assets") {
    assert.ok(allowed);
    const form = await new Response(req.postDataBuffer(), {
      headers: header,
    }).formData();
    forms.push(
      Object.fromEntries(
        [...form.entries()].map(([k, v]) => [k, k === "file" ? v.name : v]),
      ),
    );
    assert.equal(await form.get("file").text(), fileText);
    if (forms.length === 1) {
      revision++;
      return reply(null, 409, "Catalog changed. Retry the same upload.");
    }
    storedAsset = {
      id: "test-standard",
      name: form.get("name"),
      referenceUrl: form.get("referenceUrl"),
      version: 1,
      source: "library",
      dimensions: [100, 50, 30],
      category: form.get("category"),
      locked: true,
      editable: false,
    };
    return reply({ id: storedAsset.id, revision: ++revision });
  }
  if (endpoint === "library/taxonomy") {
    reads.push(endpoint);
    return reply({ categories, vendors });
  }
  if (endpoint === "catalog") {
    const scope = url.searchParams.get("scope"),
      category = url.searchParams.get("category");
    if (scope === "library" && category) reads.push(["category", category]);
    return reply({
      items:
        scope === "library" &&
        storedAsset &&
        (!category || storedAsset.category === category)
          ? [storedAsset]
          : [],
      total:
        scope === "library" &&
        storedAsset &&
        (!category || storedAsset.category === category)
          ? 1
          : 0,
      revision,
      categories,
      vendors,
    });
  }
  if (endpoint.startsWith("thumb/"))
    return route.fulfill({ contentType: "image/png", body: png });
  return reply({ items: [], total: 0, revision });
};
await page.route("**/api/**", apiFixture);
const button = (scope, name) =>
  scope.getByRole("button", { name, exact: true });
const choose = (field) =>
  page.getByRole("combobox", { name: field, exact: true });
try {
  await page.goto(origin + "?lang=zh-TW");
  const nav = page.getByRole("navigation");
  await button(nav, "Robot Library").click();
  const libraryTitle = page.getByRole("heading", {
    name: "Robot Library",
    exact: true,
  });
  const libraryBox = await libraryTitle.boundingBox();
  const size = await libraryTitle.evaluate(
    (element) => getComputedStyle(element).fontSize,
  );
  await page.screenshot({ path: path.join(shots, "library-desktop.png") });
  await button(page, libTitle).click();
  await page.waitForURL(/library\/upload/u);
  const form = page.getByRole("form", { name: libTitle });
  const heading = page.getByRole("heading", { name: libTitle, exact: true });
  await heading.waitFor();
  const headingBox = await heading.boundingBox();
  assert.equal(headingBox.x, libraryBox.x);
  assert.equal(headingBox.y, libraryBox.y);
  assert.equal(
    await heading.evaluate((element) => getComputedStyle(element).fontSize),
    size,
  );
  const formBox = await form.boundingBox();
  const fields = await form.locator(".library-admin-fields").boundingBox();
  const attachment = await form
    .locator(".library-admin-attachment")
    .boundingBox();
  assert.ok(
    formBox.width > 1000 && attachment.x >= fields.x + fields.width + 12,
  );
  const back = button(page, "返回 Robot Library");
  await back.press("Enter");
  await page.waitForURL(/library(?:\?|$)/u);
  // Focus is restored on the next animation frame, after navigation mounts the list.
  await page.waitForFunction(
    (name) =>
      document.activeElement instanceof HTMLButtonElement &&
      document.activeElement.textContent.trim() === name,
    libTitle,
  );
  await button(page, libTitle).click();
  await form.waitFor();
  const vendor = choose("廠商"),
    category = choose("模型類型");
  await vendor.fill("Old delayed");
  await stale;
  await vendor.fill("Example");
  await page
    .getByRole("option", { name: "Example Robotics", exact: true })
    .waitFor();
  releaseStale();
  assert.equal(
    await page.getByRole("option", { name: "Old result", exact: true }).count(),
    0,
  );
  await vendor.press("ArrowDown");
  await vendor.press("Enter");
  assert.equal(await vendor.inputValue(), "Example Robotics");
  await button(form, "廠商 · 清除選擇").click();
  await vendor.fill("Server error");
  await page.getByRole("alert").filter({ hasText: "無法讀取選項" }).waitFor();
  await button(form, "重試").click();
  await page.getByText("沒有符合的選項", { exact: true }).waitFor();
  await vendor.fill("華東 Robotics");
  const addedVendor = page.waitForResponse(
    (r) =>
      r.url().endsWith("/api/library-admin/taxonomy") &&
      r.request().method() === "POST" &&
      r.request().postDataJSON()?.kind === "vendor",
  );
  await form.getByText("沒有符合的選項", { exact: true }).waitFor();
  await button(form, "新增 華東 Robotics").press("Enter");
  assert.equal((await (await addedVendor).json()).code, 0);
  assert.equal(await vendor.inputValue(), "華東 Robotics");
  await category.fill("晶圓校準治具");
  const addedCategory = page.waitForResponse(
    (r) =>
      r.url().endsWith("/api/library-admin/taxonomy") &&
      r.request().method() === "POST" &&
      r.request().postDataJSON()?.kind === "category",
  );
  await form.getByText("沒有符合的選項", { exact: true }).waitFor();
  await button(form, "新增 晶圓校準治具").click();
  assert.equal((await (await addedCategory).json()).code, 0);
  assert.equal(await category.inputValue(), "晶圓校準治具");
  assert.deepEqual(writes, [
    { kind: "vendor", name: "華東 Robotics" },
    { kind: "category", name: "晶圓校準治具" },
  ]);
  await form.getByLabel("模型名稱").fill("Synthetic calibration.urdf");
  await form.getByLabel("參考連結").fill("https://example.com/spec");
  async function drop(zone, names) {
    await zone.evaluate((target, files) => {
      const dataTransfer = new DataTransfer();
      files.forEach((name) =>
        dataTransfer.items.add(new File(["robot"], name)),
      );
      target.dispatchEvent(
        new DragEvent("dragover", {
          bubbles: true,
          cancelable: true,
          dataTransfer,
        }),
      );
      target.dispatchEvent(
        new DragEvent("drop", {
          bubbles: true,
          cancelable: true,
          dataTransfer,
        }),
      );
    }, names);
  }
  const zone = form.locator(".library-admin-file-zone");
  await drop(zone, ["one.urdf", "two.urdf"]);
  await form
    .getByRole("alert")
    .filter({ hasText: "每次只匯入一個檔案" })
    .waitFor();
  assert.equal(await button(form, libTitle).isEnabled(), false);
  assert.equal(await zone.getAttribute("data-drag-over"), null);
  await drop(zone, ["preview.7z"]);
  await zone.getByText("preview.7z", { exact: true }).waitFor();
  assert.equal(await button(form, libTitle).isEnabled(), true);
  const pick = page.waitForEvent("filechooser");
  await button(form, "更換檔案").press("Enter");
  await (
    await pick
  ).setFiles({
    name: "fixture.urdf",
    mimeType: "application/xml",
    buffer: Buffer.from(fileText),
  });
  await zone.getByText("fixture.urdf", { exact: true }).waitFor();
  await page.screenshot({ path: path.join(shots, "admin-form.png") });
  await button(form, libTitle).click();
  await form
    .getByRole("alert")
    .filter({ hasText: "Catalog changed. Retry the same upload." })
    .waitFor();
  await button(form, libTitle).click();
  await page.getByText("標準模型已上傳。", { exact: true }).waitFor();
  assert.equal(forms.length, 2);
  assert.equal(forms[0].requestId, forms[1].requestId);
  assert.match(forms[0].requestId, /^[A-Za-z0-9_-]{1,64}$/);
  assert.deepEqual(
    { ...forms[0], requestId: "<stable>" },
    {
      file: "fixture.urdf",
      name: "Synthetic calibration",
      vendorId: "custom-acme",
      category: "custom-edge-fixture",
      revision: "7",
      requestId: "<stable>",
      referenceUrl: "https://example.com/spec",
    },
  );
  assert.equal(forms[1].revision, "8");
  await page.getByRole("radio", { name: "晶圓校準治具", exact: true }).click();
  await page
    .getByRole("heading", { name: "Synthetic calibration", exact: true })
    .waitFor();
  await button(page, "檢視 Synthetic calibration 規格").click();
  const preview = page.getByRole("dialog");
  const link = preview.getByRole("link", { name: "參考連結", exact: true });
  assert.equal(await link.getAttribute("href"), "https://example.com/spec");
  await button(preview, "編輯參考連結").click();
  await preview.getByLabel("參考連結").fill("https://example.com/updated");
  await button(preview, "儲存").click();
  await preview.locator('a[href="https://example.com/updated"]').waitFor();
  await page.waitForFunction(
    () => document.querySelector("main")?.getAttribute("aria-busy") === "false",
  );
  await button(preview, "編輯參考連結").click();
  await preview.getByLabel("參考連結").fill("");
  await button(preview, "儲存").click();
  await link.waitFor({ state: "hidden" });
  assert.deepEqual(referenceWrites, ["https://example.com/updated", null]);
  await page.keyboard.press("Escape");
  await button(nav, "3D 編輯器").click();
  await button(page.getByRole("dialog"), "新建場景").click();
  const group = page.locator(
    '#studio-tree details[data-category="custom-edge-fixture"]',
  );
  await group
    .locator("summary")
    .getByText("晶圓校準治具", { exact: true })
    .waitFor();
  const before = reads.filter(
    (read) =>
      Array.isArray(read) &&
      read[0] === "category" &&
      read[1] === "custom-edge-fixture",
  ).length;
  await group.locator("summary").click();
  await button(group, "Synthetic calibration").waitFor();
  assert.equal(
    reads.filter(
      (read) =>
        Array.isArray(read) &&
        read[0] === "category" &&
        read[1] === "custom-edge-fixture",
    ).length,
    before + 1,
  );
  await page.screenshot({
    path: path.join(shots, "editor-custom-category.png"),
  });

  for (const [locale, width] of [
    ["fr-FR", 390],
    ["ar-SA", 360],
  ]) {
    const mobile = await browser.newPage({
      viewport: { width, height: 850 },
      isMobile: true,
      hasTouch: true,
    });
    await mobile.route("**/api/**", apiFixture);
    await mobile.goto(origin + "library/upload?lang=" + locale);
    const phoneForm = mobile.locator(".library-admin-form");
    await phoneForm.waitFor();
    assert.equal(
      await mobile.locator("html").getAttribute("dir"),
      locale === "ar-SA" ? "rtl" : "ltr",
    );
    const longName = "fixture_" + "LongUnbrokenFilename".repeat(7) + ".zip";
    await drop(phoneForm.locator(".library-admin-file-zone"), [longName]);
    const filename = phoneForm.getByText(longName, { exact: true });
    await filename.waitFor();
    assert.equal(await filename.getAttribute("title"), longName);
    const boxes = await phoneForm.evaluate((form) => {
      const rect = (q) =>
        form.querySelector(q).getBoundingClientRect().toJSON();
      const surface = form.getBoundingClientRect().toJSON();
      const file = form.querySelector(".model-import-zone-copy strong");
      return {
        surface,
        fields: rect(".library-admin-fields"),
        dropZone: rect(".library-admin-file-zone"),
        upload: rect("button[type=submit]"),
        fileWraps:
          file.clientWidth >= file.scrollWidth && file.clientHeight > 30,
        documentFits: document.documentElement.scrollWidth <= innerWidth,
      };
    });
    assert.ok(boxes.fields.bottom < boxes.dropZone.y);
    assert.ok(boxes.dropZone.bottom < boxes.upload.y);
    assert.ok(boxes.surface.x >= 0 && boxes.surface.right <= width + 1);
    assert.ok(
      boxes.fileWraps && boxes.documentFits && boxes.upload.height >= 44,
    );
    await mobile.screenshot({
      path: path.join(shots, "admin-" + locale + ".png"),
      fullPage: true,
    });
    await mobile.close();
  }

  await button(
    page.getByRole("navigation", { name: "編輯器主選單" }),
    "Robot Library",
  ).click();
  await button(page, libTitle).click();
  await choose("廠商").fill("Revoked Vendor");
  const add = button(form, "新增 Revoked Vendor");
  await add.waitFor();
  allowed = false;
  await add.click();
  await page
    .getByRole("alert")
    .filter({ hasText: "無法確認官網上傳權限。" })
    .waitFor();
  assert.equal(writes.length, 2, "revoked creation never reaches POST");
  assert.equal(await button(page, libTitle).count(), 0);
  console.log(
    JSON.stringify({
      shots,
      taxonomyPersistenceFixture: true,
      staleAndRetry: true,
      stableMultipartReplay: true,
      categoriesVisible: true,
      revokedBeforeWrite: true,
      samePageAlignment: true,
      keyboardReplacementAndDrop: true,
      mobileFrenchAndRTL: true,
    }),
  );
} finally {
  releaseStale();
  await browser.close();
  await server.close();
}
