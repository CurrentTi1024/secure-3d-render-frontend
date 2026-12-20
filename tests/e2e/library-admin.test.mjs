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
const screenshots = fs.mkdtempSync(
  path.join(os.tmpdir(), "workshop-library-admin-"),
);
const title = "上傳標準模型";
const button = (scope, name) =>
  scope.getByRole("button", { name, exact: true });
const backendWrites = [];
async function openLibrary(page, mode, mobile = false) {
  page.setDefaultTimeout(7500);
  await page.route("**/admin-host.html?**", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: '<!doctype html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0"><div id="root"></div><script type="module" src="/tests/e2e/fixtures/library-admin-host.tsx"></script></body></html>',
    }),
  );
  await page.route("**/api/**", (route) => {
    const api = route.request();
    if (api.method() !== "GET") backendWrites.push(api.url());
    const data = api.url().endsWith("/access")
      ? { role: "owner" }
      : { items: [], total: 0, revision: 1 };
    return route.fulfill({ json: { code: 0, message: "", data } });
  });
  await page.goto(
    origin +
      (mode === "standalone"
        ? "?role=admin&scope=library"
        : "admin-host.html?testFixture=" + mode),
  );
  if (mobile) await button(page, "展開選單").click();
  await button(page.getByRole("navigation"), "Robot Library").click();
  await page
    .getByRole("heading", { name: "Robot Library", exact: true })
    .waitFor();
  if (mode !== "standalone")
    await page.waitForFunction(
      () => window.libraryAdminFixtureEvents?.length >= 1,
    );
}
const events = (page) => page.evaluate(() => window.libraryAdminFixtureEvents);
const modelBytes = '<robot name="fixture"><link name="workbench"/></robot>';
const validFile = {
  name: "fixture.urdf",
  mimeType: "application/xml",
  buffer: Buffer.from(modelBytes),
};
async function fillForm(page) {
  const form = page.locator(".library-admin-form");
  await form.getByLabel("模型名稱").fill("Fixture sensor.glb");
  await form
    .getByRole("combobox", { name: "廠商", exact: true })
    .fill(" Example Robotics ");
  await form
    .getByRole("option", { name: "Example Robotics", exact: true })
    .click();
  await form
    .getByRole("combobox", { name: "模型類型", exact: true })
    .fill("零件");
  await form.getByRole("option", { name: "零件", exact: true }).click();
  await form.getByLabel("模型檔案").setInputFiles(validFile);
  return form;
}

try {
  for (const mode of ["standalone", "deny", "error"]) {
    const page = await browser.newPage();
    await openLibrary(page, mode);
    assert.equal(await button(page, title).count(), 0, mode);
    await page.close();
  }
  const stale = await browser.newPage();
  await openLibrary(stale, "stale");
  await button(stale, "Fixture sign-out").click();
  await stale.waitForTimeout(450);
  assert.equal(
    await button(stale, title).count(),
    0,
    "late allow cannot grant a signed-out host access",
  );
  await stale.close();

  const unwired = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  await openLibrary(unwired, "unwired");
  await button(unwired, title).click();
  const heading = unwired.getByRole("heading", { name: title, exact: true });
  await heading.waitFor();
  assert.ok(await heading.evaluate((node) => node === document.activeElement));
  assert.equal(await unwired.getByRole("dialog").count(), 0);
  assert.equal(await unwired.getByRole("searchbox").count(), 0);
  const offlineForm = await fillForm(unwired);
  await offlineForm
    .getByText("尚未連接官網上傳服務。", { exact: true })
    .waitFor();
  assert.equal(await button(offlineForm, title).isEnabled(), false);
  await offlineForm.getByRole("combobox", { name: "廠商", exact: true }).blur();
  await unwired.screenshot({
    path: path.join(screenshots, "admin-unwired-desktop.png"),
  });
  await button(offlineForm, "取消").click();
  await button(unwired, title).waitFor();
  await unwired.waitForFunction(
    () => document.activeElement?.textContent.trim() === "上傳標準模型",
  );
  assert.deepEqual(
    (await events(unwired)).map((e) => e.type),
    ["check"],
  );
  await unwired.close();

  const wired = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  await openLibrary(wired, "wired", true);
  await button(wired, title).click();
  const form = wired.locator(".library-admin-form");
  assert.equal(await button(form, title).isEnabled(), false);
  await form.getByLabel("模型檔案").setInputFiles({
    name: "fixture.rar",
    mimeType: "application/vnd.rar",
    buffer: Buffer.from("invalid"),
  });
  await form
    .getByRole("alert")
    .filter({ hasText: /32 MiB/ })
    .waitFor();
  await fillForm(wired);
  assert.equal(await form.getByRole("alert").count(), 0);
  assert.equal(await button(form, title).isEnabled(), true);
  assert.ok(
    await wired.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  assert.ok((await button(form, title).boundingBox()).height >= 44);
  await form.getByRole("combobox", { name: "廠商", exact: true }).blur();
  const formBox = await form.boundingBox();
  assert.ok(formBox.x + formBox.width <= 390);
  await wired.screenshot({
    fullPage: true,
    path: path.join(screenshots, "admin-wired-mobile.png"),
  });
  await button(form, title).click();
  await wired.getByText("標準模型已上傳。", { exact: true }).waitFor();
  assert.deepEqual(await events(wired), [
    { type: "check", signalAborted: false },
    { type: "check", signalAborted: false },
    {
      type: "upload",
      name: "Fixture sensor",
      manufacturer: "Example Robotics",
      vendorId: "example",
      category: "part",
      fileName: "fixture.urdf",
      content: modelBytes,
      signalAborted: false,
    },
  ]);
  await wired.close();

  for (const mode of ["revoke", "upload-failure"]) {
    const page = await browser.newPage();
    await openLibrary(page, mode);
    await button(page, title).click();
    const form = await fillForm(page);
    await button(form, title).click();
    if (mode === "revoke") {
      await page
        .getByRole("alert")
        .filter({ hasText: "無法確認官網上傳權限。" })
        .waitFor();
      assert.equal(await button(page, title).count(), 0);
      assert.deepEqual(
        (await events(page)).map((event) => event.type),
        ["check", "check"],
      );
    } else {
      await form
        .getByRole("alert")
        .filter({ hasText: "匯入失敗，請重試。" })
        .waitFor();
      assert.equal(await button(form, title).isEnabled(), true);
      assert.equal(
        await form.getByLabel("模型名稱").inputValue(),
        "Fixture sensor.glb",
      );
    }
    await page.close();
  }
  assert.deepEqual(backendWrites, []);
  console.log(
    JSON.stringify({
      screenshots,
      standaloneDenied: true,
      accessRecheck: true,
      sessionRace: true,
      unwired: true,
      hostUpload: true,
      noStandaloneWrites: true,
    }),
  );
} finally {
  await browser.close();
  await server.close();
}
