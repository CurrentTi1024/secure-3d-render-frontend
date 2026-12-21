import assert from "node:assert/strict";
import path from "node:path";
import { tmpdir } from "node:os";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright-core";
import { createServer } from "vite";

const realOrigin = process.env.WORKSHOP_GENERATION_ORIGIN;
const capture = process.env.WORKSHOP_GENERATION_CAPTURE === "1";
const prototype = pathToFileURL(
  path.resolve("prototypes/prototype-v2.html"),
).href;
assert.ok(
  !realOrigin || /^http:\/\/127\.0\.0\.1:\d+$/.test(realOrigin),
  "Use an isolated loopback acceptance origin only",
);
const port = realOrigin
  ? undefined
  : await createServer({ server: { host: "127.0.0.1", port: 0 } });
await port?.listen();
const origin = realOrigin ?? port?.resolvedUrls.local[0];
const browser = await chromium.launch({ channel: "chrome", headless: true });

const contract = async (page) => {
  if (realOrigin) return;
  await page.route("**/api/**", async (route) => {
    const endpoint = new URL(route.request().url()).pathname;
    if (endpoint === "/api/access")
      return route.fulfill({
        json: { code: 0, data: { role: "editor", demo: false } },
      });
    return route.fulfill({
      json: { code: 0, data: { items: [], total: 0, revision: 0 } },
    });
  });
};

const nav = (page, name) =>
  page
    .getByRole("navigation", { name: "主選單" })
    .getByRole("button", { name, exact: true })
    .click();
const panels = async (page, selectors) =>
  page.evaluate(({ grid, panel, header }) => {
    const box = (element) => {
      const { x, y, width, height } = element.getBoundingClientRect();
      return { x, y, width, height };
    };
    return {
      header: box(document.querySelector(header)),
      grid: box(document.querySelector(grid)),
      panels: [...document.querySelectorAll(panel)].map(box),
      overflow: document.documentElement.scrollWidth - innerWidth,
    };
  }, selectors);
const close = (actual, expected, limit, label) =>
  assert.ok(
    Math.abs(actual - expected) <= limit,
    `${label}: ${actual} vs prototype ${expected} (limit ${limit})`,
  );

try {
  for (const width of [1440, 390]) {
    for (const [idx, name] of [
      [1, "Image/Video to CAD"],
      [2, "Text to CAD"],
    ]) {
      const viewport = { width, height: 980 };
      const ref = await browser.newPage({ viewport });
      const page = await browser.newPage({ viewport });
      try {
        await contract(page);
        await ref.goto(prototype);
        await ref.locator(`#appNav [data-nav="${idx}"]`).click();
        await page.goto(origin);
        await nav(page, name);
        if (idx === 2) {
          assert.equal(
            await page
              .getByRole("textbox", { name: "描述", exact: true })
              .count(),
            1,
          );
        }
        const a = await panels(ref, {
          grid: ".grid.split",
          panel: ".grid.split .panel",
          header: "section h1",
        });
        const b = await panels(page, {
          grid: ".generation-grid",
          panel: ".generation-panel",
          header: ".generation-page h1",
        });
        console.log(JSON.stringify({ width, name, reference: a, live: b }));
        assert.equal(b.panels.length, 2);
        assert.equal(b.overflow, 0);
        close(b.header.x, a.header.x, 3, "heading x");
        close(b.header.y, a.header.y, 4, "heading y");
        close(b.grid.width, a.grid.width, 4, "grid width");
        close(b.grid.y, a.grid.y, width === 390 ? 13 : 7, "grid y");
        for (const i of [0, 1]) {
          close(b.panels[i].x, a.panels[i].x, 4, "panel x");
          close(b.panels[i].width, a.panels[i].width, 4, "panel width");
        }
        if (width === 390)
          assert.ok(b.panels[1].y >= b.panels[0].y + b.panels[0].height);
        if (capture)
          for (const [p, kind] of [
            [ref, "reference"],
            [page, "live"],
          ])
            await p.screenshot({
              path: path.join(
                tmpdir(),
                `Workshop_V2_Generate_${idx}_${width}_${kind}.png`,
              ),
              animations: "disabled",
              fullPage: true,
            });
      } finally {
        await ref.close();
        await page.close();
      }
    }
  }

  if (realOrigin) {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 980 },
    });
    await page.goto(origin);
    await nav(page, "Image/Video to CAD");
    const input = page.getByLabel("現場照片或影片");
    const picture = page.getByRole("button", { name: /標註取景畫面/ });
    const submitImage = page.getByRole("button", {
      name: "確認目標並送出",
      exact: true,
    });
    const invalid = {
      name: "invalid.exe",
      mimeType: "application/octet-stream",
      buffer: Buffer.from("x"),
    };
    await input.setInputFiles(invalid);
    await page
      .getByRole("alert")
      .filter({ hasText: /有效的 PNG/ })
      .waitFor();
    await submitImage.click();
    await page
      .getByRole("alert")
      .filter({ hasText: /核對分割預覽/ })
      .waitFor();

    const encoded = await page.evaluate(async () => {
      const canvas = document.createElement("canvas");
      canvas.width = 96;
      canvas.height = 64;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#345678";
      ctx.fillRect(0, 0, 96, 64);
      ctx.fillStyle = "#abc123";
      ctx.fillRect(18, 20, 41, 29);
      const png = canvas.toDataURL("image/png").split(",")[1];
      const chunks = [];
      const stream = canvas.captureStream(12);
      const recorder = new MediaRecorder(stream, { mimeType: "video/webm" });
      recorder.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data);
      };
      const result = new Promise((resolve) => {
        recorder.onstop = resolve;
      });
      recorder.start();
      for (let i = 0; i < 8; i++) {
        ctx.fillStyle = i % 2 ? "#aa3311" : "#1122ff";
        ctx.fillRect(i * 3, 4, 8, 20);
        await new Promise((resolve) => setTimeout(resolve, 90));
      }
      recorder.stop();
      await result;
      for (const track of stream.getTracks()) track.stop();
      const video = Array.from(
        new Uint8Array(
          await new Blob(chunks, { type: "video/webm" }).arrayBuffer(),
        ),
      );
      return { png, video };
    });
    const waits = [];
    page.on("request", (request) => {
      if (new URL(request.url()).pathname === "/api/segment")
        waits.push(request.postDataJSON());
    });
    const png = {
      name: "synthetic.png",
      mimeType: "image/png",
      buffer: Buffer.from(encoded.png, "base64"),
    };
    await input.setInputFiles(png);
    await picture.waitFor();
    await page.getByRole("button", { name: "− 排除", exact: true }).click();
    await picture.press("Space");
    await page.waitForTimeout(350);
    assert.equal(waits.length, 0, "negative point alone must not call the API");
    await page
      .getByRole("button", { name: "標記畫面中心", exact: true })
      .click();
    await page.getByAltText("服務端產生的分割預覽").waitFor();
    assert.deepEqual(
      waits[0].points.map((p) => p.positive),
      [false, true],
    );
    assert.deepEqual(
      waits[0].points.map((p) => [p.x, p.y]),
      [
        [0.5, 0.5],
        [0.5, 0.5],
      ],
    );
    assert.ok(await submitImage.isEnabled());
    await page.getByRole("button", { name: "清空標記", exact: true }).click();
    await page
      .getByAltText("服務端產生的分割預覽")
      .waitFor({ state: "hidden" });
    await submitImage.click();
    await page
      .getByRole("alert")
      .filter({ hasText: /核對分割預覽/ })
      .waitFor();
    let receiveSegment, releaseSegment;
    const acceptedMask = new Promise((resolve) => {
      receiveSegment = resolve;
    });
    const deliverMask = new Promise((resolve) => {
      releaseSegment = resolve;
    });
    const transport = async (route) => {
      const real = await route.fetch();
      receiveSegment(await real.json());
      await deliverMask;
      await route.fulfill({ response: real });
    };
    await page.route("**/api/segment", transport);
    await page
      .getByRole("button", { name: "標記畫面中心", exact: true })
      .click();
    assert.equal((await acceptedMask).code, 0);
    await page.getByRole("button", { name: "清空標記", exact: true }).click();
    const oldMask = page.waitForResponse((r) =>
      r.url().endsWith("/api/segment"),
    );
    releaseSegment();
    await oldMask;
    await page.unroute("**/api/segment", transport);
    await page
      .getByAltText("服務端產生的分割預覽")
      .waitFor({ state: "hidden" });
    await page.getByText("至少加入一個保留點", { exact: true }).waitFor();
    await input.setInputFiles({
      name: "synthetic.webm",
      mimeType: "video/webm",
      buffer: Buffer.from(encoded.video),
    });
    await page.waitForFunction(
      () => document.querySelector(".photo-stage video")?.readyState >= 2,
    );
    await page.getByRole("button", { name: "截取當前幀", exact: true }).click();
    await picture.waitFor();
    await picture.press("Enter");
    await page.getByAltText("服務端產生的分割預覽").waitFor();
    await page
      .getByRole("button", { name: "選擇其他影片幀", exact: true })
      .click();
    await page
      .getByAltText("服務端產生的分割預覽")
      .waitFor({ state: "hidden" });
    await page.locator(".photo-stage video").waitFor();
    await submitImage.click();
    await page
      .getByRole("alert")
      .filter({ hasText: /核對分割預覽/ })
      .waitFor();

    await page.waitForFunction(
      () => document.querySelector(".photo-stage video")?.readyState >= 2,
    );
    await page.getByRole("button", { name: "截取當前幀", exact: true }).click();
    await picture.press("Enter");
    await page.getByAltText("服務端產生的分割預覽").waitFor();
    const imageLabel = "SINGLE-Browser V02 video " + Date.now();
    await page
      .getByRole("textbox", { name: "模型名稱", exact: true })
      .fill(imageLabel);
    const imageJob = page.waitForResponse((r) =>
      r.url().endsWith("/api/generate"),
    );
    await submitImage.click();
    const reconstruction = await imageJob;
    assert.equal(reconstruction.request().postDataJSON().kind, "image");
    assert.equal((await reconstruction.json()).code, 0);
    await page.getByText(imageLabel, { exact: true }).waitFor();
    await nav(page, "Text to CAD");
    const textName = page.getByRole("textbox", {
      name: "模型名稱",
      exact: true,
    });
    assert.equal(await textName.inputValue(), "自定義零件");
    assert.equal(
      await page.locator(".model-name-prefix").innerText(),
      "SINGLE-",
    );
    const prompt = page.getByRole("textbox", {
      name: "描述",
      exact: true,
    });
    const submit = page.getByRole("button", {
      name: "送出產生任務",
      exact: true,
    });
    await submit.click();
    await page
      .getByRole("alert")
      .filter({ hasText: /先描述/ })
      .waitFor();
    await page.getByRole("button", { name: "填入範例", exact: true }).click();
    assert.match(await prompt.inputValue(), /300 mm/);
    const label = "SINGLE-Browser V02 " + Date.now();
    await textName.fill(label);
    const sends = [];
    let first;
    await page.route("**/api/generate", async (route) => {
      sends.push(route.request().postDataJSON());
      if (sends.length === 1) {
        first = await (await route.fetch()).json();
        await route.abort("failed");
      } else await route.continue();
    });
    await submit.click();
    await page.getByRole("alert").filter({ hasText: /./ }).first().waitFor();
    assert.equal(first.code, 0, JSON.stringify(first));
    const replay = page.waitForResponse((r) =>
      r.url().endsWith("/api/generate"),
    );
    await submit.click();
    const second = await (await replay).json();
    assert.equal(second.code, 0, JSON.stringify(second));
    assert.equal(second.data.id, first.data.id);
    assert.deepEqual(sends[0], sends[1]);
    await page.getByText(label, { exact: true }).waitFor();
    console.log(
      "V02 real gateway: invalid upload, real JPEG mask, keyboard exclusion/retention, clear, real WebM capture, form validation, acknowledged-save replay.",
    );
  } else {
    console.log(
      "V02 layout/action entry only: real gateway functional cases skipped.",
    );
  }
} finally {
  await browser.close();
  await port?.close();
}
