import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright-core";

const origin = process.env.WORKSHOP_TEST_ORIGIN;
assert.match(origin ?? "", /^http:\/\/127\.0\.0\.1:\d+$/u);
const b = await chromium.launch({ channel: "chrome", headless: true });
try {
  const p = await b.newPage({ viewport: { width: 1440, height: 980 } });
  p.setDefaultTimeout(10000);
  await p.goto(origin);
  await p
    .getByRole("navigation")
    .getByRole("button", { name: "我的模型", exact: true })
    .click();
  await p.getByRole("button", { name: "匯入模型", exact: true }).click();
  const upload = p.getByRole("dialog", { name: "匯入模型", exact: true });
  const suffix = "尺寸驗證-" + Date.now();
  await upload.getByLabel("模型檔案").setInputFiles({
    name: "unit-demo.urdf",
    mimeType: "text/xml",
    buffer: Buffer.from(
      '<robot name="test"><link name="base"><visual><geometry><box size="0.1 0.05 0.025"/></geometry></visual></link></robot>',
    ),
  });
  await upload.getByLabel("模型名稱").fill(suffix);
  const response = p.waitForResponse((r) => r.url().endsWith("/api/upload"));
  await upload.getByRole("button", { name: "匯入", exact: true }).click();
  const payload = await (await response).json();
  assert.equal(payload.code, 0);
  const card = p.locator(".card").filter({
    has: p.getByRole("heading", { name: "SINGLE-" + suffix, exact: true }),
  });
  await card.getByRole("button", { name: "尺寸校正", exact: true }).click();
  const unit = p.getByRole("combobox", { name: "尺寸單位", exact: true });
  const width = p.locator(".properties .axes input").first();
  await unit.waitFor();
  assert.deepEqual(await unit.locator("option").allTextContents(), [
    "µm",
    "mm",
    "cm",
    "m",
    "mil",
    "in",
    "ft",
    "yd",
  ]);
  const original = Number(await width.inputValue());
  assert.equal(original, 100);
  await unit.selectOption("in");
  assert.ok(
    Math.abs(Number(await width.inputValue()) * 25.4 - original) < 1e-7,
  );
  await unit.selectOption("mm");
  assert.equal(Number(await width.inputValue()), original);
  const save = p.getByRole("button", { name: "儲存", exact: true });
  assert.equal(
    await save.isEnabled(),
    false,
    "changing display units must not mark model dirty",
  );
  await unit.selectOption("in");
  const shots = fs.mkdtempSync(
    path.join(os.tmpdir(), "workshop-dimension-unit-"),
  );
  if (process.env.WORKSHOP_UI_CAPTURE === "1")
    await p.screenshot({
      path: path.join(shots, "unit-calibration.png"),
      animations: "disabled",
    });
  await width.fill("2");
  await width.press("Enter");
  await unit.selectOption("mm");
  assert.equal(Number(await width.inputValue()), 50.8);
  const saved = p.waitForResponse(
    (r) =>
      r.url().endsWith("/api/drafts/save") && r.request().method() === "POST",
  );
  await save.click();
  const outgoing = (await saved).request().postDataJSON();
  assert.equal(outgoing.scene.instances[0].dimensionsMm[0], 50.8);
  await card.getByRole("button", { name: "尺寸校正", exact: true }).click();
  assert.equal(
    Number(await width.inputValue()),
    50.8,
    "saved mm survives reopen",
  );
  console.log(
    JSON.stringify({ shots, units: 8, unchangedOnToggle: true, savedMm: 50.8 }),
  );
} finally {
  await b.close();
}
