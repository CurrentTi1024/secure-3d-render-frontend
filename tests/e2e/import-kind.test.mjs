import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
const origin = process.env.WORKSHOP_TEST_ORIGIN;
assert.match(origin ?? "", /^http:\/\/127\.0\.0\.1:\d+$/u);
const b = await chromium.launch({ channel: "chrome", headless: true });
try {
  const p = await b.newPage({ viewport: { width: 1440, height: 980 } });
  p.setDefaultTimeout(12000);
  const out =
    process.env.WORKSHOP_UI_CAPTURE === "1"
      ? fs.mkdtempSync(path.join(os.tmpdir(), "workshop-latest-"))
      : undefined;
  const phrase = "驗證匯入-" + Date.now();
  await p.goto(origin);
  if (out)
    await p.screenshot({
      path: path.join(out, "01-workbench.png"),
      animations: "disabled",
    });
  await p
    .getByRole("navigation")
    .getByRole("button", { name: "我的模型", exact: true })
    .click();
  await p.getByRole("button", { name: "匯入模型", exact: true }).click();
  const d = p.getByRole("dialog", { name: "匯入模型", exact: true });
  const assembly = d.getByRole("radio", { name: "組裝模型", exact: true });
  const tip = d.getByText(
    "請上傳包含多個模型的組裝檔，例如已組裝好的機械手臂與夾爪。",
    { exact: true },
  );
  assert.equal(await tip.count(), 0);
  await assembly.check();
  await tip.waitFor();
  assert.ok(await assembly.getAttribute("aria-describedby"));
  await d.getByRole("radio", { name: "單體模型", exact: true }).check();
  await tip.waitFor({ state: "detached" });
  await assembly.check();
  await tip.waitFor();
  assert.equal(await d.locator(".model-name-prefix").innerText(), "ASSEMBLY-");
  await d.getByLabel("模型檔案").setInputFiles({
    name: "model.urdf",
    mimeType: "text/xml",
    buffer: Buffer.from(
      '<robot name="test"><link name="base"><visual><geometry><box size=".1 .08 .06"/></geometry></visual></link></robot>',
    ),
  });
  await d.getByLabel("模型名稱").fill("single-" + phrase + ".zip");
  const inputBorder = await d
    .getByLabel("模型名稱")
    .evaluate((e) => getComputedStyle(e).borderTopWidth);
  assert.equal(inputBorder, "0px");
  if (out)
    await p.screenshot({
      path: path.join(out, "02-import-assembly.png"),
      animations: "disabled",
    });
  const upload = p.waitForResponse((r) => r.url().endsWith("/api/upload"));
  await d.getByRole("button", { name: "匯入", exact: true }).click();
  const receipt = await (await upload).json();
  assert.equal(receipt.code, 0, JSON.stringify(receipt));
  const label = "ASSEMBLY-" + phrase;
  const card = p
    .locator(".card")
    .filter({ has: p.getByRole("heading", { name: label, exact: true }) });
  await card.waitFor();
  const got = await (
    await p.request.get(origin + "/api/drafts/" + receipt.data.id)
  ).json();
  assert.equal(got.data.scene.instances.length, 1);
  await p.getByRole("radio", { name: "單體模型", exact: true }).click();
  await card.waitFor({ state: "detached" });
  console.log(
    JSON.stringify({
      imported: label,
      sceneHasSource: true,
      noSingleCard: true,
      out,
    }),
  );
} finally {
  await b.close();
}
