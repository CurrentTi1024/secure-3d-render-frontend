import assert from "node:assert/strict";
import fs from "node:fs";
import { chromium } from "playwright-core";

const origin = process.env.WORKSHOP_TEST_ORIGIN;
assert.match(origin ?? "", /^http:\/\/127\.0\.0\.1:\d+$/u);
const fixture = process.env.WORKSHOP_7Z_FIXTURE;
assert.ok(
  fixture?.toLowerCase().endsWith(".7z"),
  "Provide an unencrypted local .7z URDF fixture including the hinge joint.",
);
assert.deepEqual(
  fs.readFileSync(fixture).subarray(0, 6),
  Buffer.from("377abcaf271c", "hex"),
);

const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  const page = await browser.newPage();
  const name = "SINGLE-7z驗收-" + Date.now();
  await page.goto(origin + "/?lang=zh-TW");
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "我的模型", exact: true })
    .click();
  await page.getByRole("button", { name: "匯入模型", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "匯入模型", exact: true });
  const file = dialog.getByLabel("模型檔案");
  assert.match(await file.getAttribute("accept"), /\.7z/);
  await file.setInputFiles(fixture);
  await dialog.getByLabel("模型名稱").fill(name);
  const receipt = page.waitForResponse(
    (response) => new URL(response.url()).pathname === "/api/upload",
  );
  await dialog.getByRole("button", { name: "匯入", exact: true }).click();
  const result = await (await receipt).json();
  assert.equal(result.code, 0, JSON.stringify(result));
  const id = result.data.id;
  await page.getByRole("heading", { name, exact: true }).waitFor();
  const meta = (
    await (await page.request.get(origin + "/api/catalog/" + id)).json()
  ).data;
  assert.equal(meta.source, "urdf");
  assert.ok(
    meta.controls.some(
      (control) => control.name === "hinge" && control.type === "revolute",
    ),
  );
  assert.ok(meta.links.includes("jaw"));
  const response = await page.request.get(
    origin + "/api/preview/" + id + "/front?v=1",
  );
  assert.match(response.headers()["content-type"] ?? "", /^image\/png\b/);
  console.log(
    "PASS: real Chrome .7z upload, relative mesh, URDF rig metadata, and rendered view.",
  );
} finally {
  await browser.close();
}
