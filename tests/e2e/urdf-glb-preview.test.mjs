import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { chromium } from "playwright-core";

const base = process.env.WORKSHOP_TEST_ORIGIN;
assert.match(base ?? "", /^http:\/\/127\.0\.0\.1:\d+$/u);
const zip = process.env.WORKSHOP_URDF_GLB_ZIP;
const sevenZip = process.env.WORKSHOP_URDF_GLB_7Z;
const standalone = process.env.WORKSHOP_GLB_FIXTURE;
assert.ok(zip?.endsWith(".zip") && sevenZip?.endsWith(".7z"));
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  const page = await browser.newPage();
  await page.goto(base + "/?lang=zh-TW");
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "我的模型", exact: true })
    .click();
  for (const [file, kind] of [
    [zip, "ZIP"],
    [sevenZip, "7z"],
    ...(standalone ? [[standalone, "GLB"]] : []),
  ]) {
    const name = "SINGLE-GLB視覺-" + kind + "-" + Date.now();
    await page.getByRole("button", { name: "匯入模型", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "匯入模型", exact: true });
    await dialog.getByLabel("模型檔案").setInputFiles(file);
    await dialog.getByLabel("模型名稱").fill(name);
    const receipt = page.waitForResponse(
      (r) => new URL(r.url()).pathname === "/api/upload",
    );
    await dialog.getByRole("button", { name: "匯入", exact: true }).click();
    const result = await (await receipt).json();
    assert.equal(result.code, 0, JSON.stringify(result));
    const id = result.data.id;
    await page.getByRole("heading", { name, exact: true }).waitFor();
    const metadata = (
      await (await page.request.get(base + "/api/catalog/" + id)).json()
    ).data;
    assert.equal(metadata.source, kind === "GLB" ? "upload" : "urdf");
    if (kind !== "GLB")
      assert.ok(metadata.controls.some((control) => control.name === "hinge"));
    const preview = await page.request.get(
      base + "/api/preview/" + id + "/front?v=1",
    );
    assert.match(preview.headers()["content-type"] ?? "", /^image\/png\b/);
    assert.equal(
      (await preview.body()).subarray(0, 8).toString("hex"),
      "89504e470d0a1a0a",
    );
    await page
      .getByRole("button", { name: "預覽 " + name, exact: true })
      .click();
    const gallery = page.getByRole("dialog", { name, exact: true });
    const views = ["front", "back", "left", "right", "top", "bottom"];
    for (const view of views) {
      const image = gallery.locator('img[src*="/' + view + '?"]');
      await image.waitFor();
      assert.ok(
        await image.evaluate(async (node) => {
          await node.decode();
          return node.naturalWidth > 10 && node.naturalHeight > 10;
        }),
      );
    }
    const hashes = new Set();
    for (const view of views) {
      const png = await page.request.get(
        base + "/api/preview/" + id + "/" + view + "?v=1",
      );
      assert.match(png.headers()["content-type"] ?? "", /^image\/png\b/);
      hashes.add(
        createHash("sha256")
          .update(await png.body())
          .digest("hex"),
      );
    }
    assert.ok(hashes.size > 1, "the six views cannot all be the same PNG");
    await gallery
      .getByRole("button", { name: "放大正面", exact: true })
      .click();
    await gallery
      .getByRole("group", { name: "切換視角", exact: true })
      .waitFor();
    await page.keyboard.press("Escape");
    await gallery.waitFor({ state: "hidden" });
  }
  console.log(
    "PASS: real Chrome uploads with six decoded, distinct PNG gallery views; standalone GLB=" +
      Boolean(standalone),
  );
} finally {
  await browser.close();
}
