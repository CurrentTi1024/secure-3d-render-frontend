import { fullWestA } from "../../src/i18n/full-west-a.ts";
import { fullLatin } from "../../src/i18n/full-latin.ts";
import { fullEast } from "../../src/i18n/full-east.ts";
import { fullSouth } from "../../src/i18n/full-south.ts";
import { fullCentral } from "../../src/i18n/full-central.ts";
import { fullMena } from "../../src/i18n/full-mena.ts";
import { english } from "../../src/i18n/en-US.ts";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { west } from "../../src/i18n/core-west.ts";
import { asia } from "../../src/i18n/core-asia.ts";
const origin = process.env.WORKSHOP_TEST_ORIGIN;
const full = {
  ...fullWestA,
  ...fullLatin,
  ...fullEast,
  ...fullSouth,
  ...fullCentral,
  ...fullMena,
};
assert.match(origin ?? "", /^http:\/\/127\.0\.0\.1:\d+$/u);
const b = await chromium.launch({ channel: "chrome", headless: true });
try {
  const p = await b.newPage({ viewport: { width: 1440, height: 980 } });
  await p.goto(origin);
  assert.equal(await p.locator("html").getAttribute("lang"), "zh-TW");
  await p
    .getByRole("heading", { name: "建立你的 3D 工作站", exact: true })
    .waitFor();
  await p.getByRole("button", { name: "介面語言", exact: true }).click();
  const select = p.getByRole("combobox", { name: "介面語言" });
  assert.equal(await select.locator("option").count(), 18);
  await select.selectOption("de-DE");
  await p.waitForURL(/lang=de-DE/u);
  await p.goto(origin);
  assert.equal(
    await p.locator("html").getAttribute("lang"),
    "de-DE",
    "preference persists",
  );
  for (const [tag, dictionary] of Object.entries({
    ...west,
    ...asia,
    "en-US": { 我的模型: english["我的模型"] },
  })) {
    await p.goto(origin + "/?lang=" + tag);
    assert.equal(await p.locator("html").getAttribute("lang"), tag);
    assert.equal(
      await p.locator("html").getAttribute("dir"),
      tag === "ar-SA" ? "rtl" : "ltr",
    );
    const longKey = "從照片或影片還原現場，也可直接匯入已有模型。";
    await p
      .getByText(full[tag]?.[longKey] ?? english[longKey], { exact: true })
      .waitFor();
    const navLabel = p
      .getByRole("navigation")
      .getByRole("button", { name: dictionary["我的模型"], exact: true });
    await navLabel.waitFor();
    await navLabel.click();
    await p
      .getByRole("heading", { name: dictionary["我的模型"], exact: true })
      .waitFor();
    assert.ok(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
      tag + " no page overflow",
    );
  }
  console.log(
    "PASS: zh-TW default, 18 options, 17 real locale routes, persistence, and RTL.",
  );
} finally {
  await b.close();
}
