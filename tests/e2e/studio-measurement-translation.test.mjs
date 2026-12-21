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
    ? { executablePath: process.env.WORKSHOP_CHROMIUM, headless: true }
    : { channel: "chrome", headless: true },
);
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.setDefaultTimeout(7000);
const png =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aCd0AAAAASUVORK5CYII=";
const asset = {
  id: "synthetic",
  name: "Fixture chamber",
  source: "upload",
  version: 1,
  dimensions: [300, 120, 70],
  editable: false,
  locked: false,
};
const instance = {
  id: "node",
  assetId: asset.id,
  assetVersion: 1,
  name: asset.name,
  positionMm: [0, 0, 0],
  rotationDeg: [0, 0, 0],
  joints: {},
  parentId: "",
  linkId: "",
};

const makeImages = (x, y) =>
  page.evaluate(
    ({ x, y }) => {
      const output = (layer) => {
        const canvas = document.createElement("canvas");
        canvas.width = 1000;
        canvas.height = 700;
        const ctx = canvas.getContext("2d");
        if (layer !== "object") {
          ctx.fillStyle = "#dedede";
          ctx.fillRect(0, 0, 1000, 700);
        }
        if (layer !== "background") {
          ctx.fillStyle = "#d52640";
          ctx.fillRect(
            Math.round(500 + x) - 14,
            Math.round(480 - y) - 14,
            28,
            28,
          );
        }
        return canvas.toDataURL("image/png").split(",")[1];
      };
      return {
        image: output("composite"),
        layer: output("object"),
        background: output("background"),
      };
    },
    { x, y },
  );
const captures = [];
let measurement;
let pauseMeasurement, releaseMeasure;
let pauseFrame, releaseFrame;
await page.route("**/api/**", async (route) => {
  const req = route.request();
  const url = new URL(req.url()),
    endpoint = url.pathname.slice(5);
  const scope = url.searchParams.get("scope");
  const reply = (data) =>
    route.fulfill({ json: { code: 0, message: "", data } });
  if (endpoint === "access") return reply({ role: "owner" });
  if (endpoint === "catalog")
    return reply({
      items: scope === "single" ? [asset] : [],
      revision: 1,
      total: scope === "single" ? 1 : 0,
    });
  if (endpoint === "catalog/synthetic") return reply(asset);
  if (endpoint === "drafts/synthetic")
    return reply({
      asset,
      revision: 1,
      sources: [asset],
      scene: { schemaVersion: 1, instances: [instance] },
    });
  if (endpoint === "drafts/frame") {
    const body = req.postDataJSON();
    const data = {
      frameSeq: body.frameSeq,
      selected: body.selected,
      view: body.view,
      right: [1, 0, 0],
      up: [0, 1, 0],
      center: body.center,
      azimuth: body.azimuth,
      elevation: body.elevation,
      span: body.span || 700,
      image: png,
      calibrated: true,
    };
    if (body.selected) {
      const [x, y] = body.scene.instances[0].positionMm;
      Object.assign(data, await makeImages(x, y));
    }
    if (body.points.length === 2) {
      const [a, b] = body.points;
      const distance = Math.hypot((b[0] - a[0]) * 1000, (b[1] - a[1]) * 700);
      measurement = { points: body.points, distance };
      data.distance = distance;
      data.calibrated = false;
      if (pauseMeasurement) {
        pauseMeasurement();
        pauseMeasurement = undefined;
        await new Promise((done) => {
          releaseMeasure = done;
        });
      }
    } else if (pauseFrame) {
      pauseFrame(body);
      pauseFrame = undefined;
      await new Promise((done) => {
        releaseFrame = done;
      });
    }
    return reply(data);
  }
  if (/^(preview|thumb)\//u.test(endpoint))
    return route.fulfill({
      contentType: "image/png",
      body: Buffer.from(png, "base64"),
    });
  return reply({
    items: [],
    categories: [],
    vendors: [],
    revision: 1,
    total: 0,
  });
});
const click = (name, parent = page) =>
  parent.getByRole("button", { name, exact: true }).click();
const overlay = page.getByTestId("measurement-overlay");
const metric = page.getByTestId("measurement-distance");
const surface = page.locator(".studio .surface");
const frame = () => surface.getAttribute("data-frame");
const currentBitmap = (kind) =>
  surface.locator(
    '[data-frame-layer=current] [data-frame-bitmap="' + kind + '"]',
  );
const transform = (kind) =>
  currentBitmap(kind).evaluate((node) => getComputedStyle(node).transform);
const settle = () =>
  page
    .locator(
      '.surface[aria-busy="false"] [data-frame-layer=current] img:visible',
    )
    .first()
    .waitFor();
try {
  await page.goto(server.resolvedUrls.local[0]);
  await click("3D 編輯器", page.getByRole("navigation"));
  await click("新建場景", page.getByRole("dialog"));
  await click(asset.name, page.locator("#studio-tree"));
  await click("加入組裝", page.locator("#studio-catalog-preview"));
  await settle();
  const bounds = await surface.boundingBox();
  const point = (x, y) =>
    page.mouse.click(
      Math.round(bounds.x + bounds.width * x),
      Math.round(bounds.y + bounds.height * y),
    );
  const formatted = (mm, divide, unit) =>
    new Intl.NumberFormat("zh-TW", { maximumFractionDigits: 9 }).format(
      mm / divide,
    ) +
    " " +
    unit;

  await page.keyboard.press("m");
  await point(0.27, 0.56);
  await point(0.67, 0.39);
  await metric.waitFor();
  const value = measurement.distance;
  assert.equal(await metric.textContent(), formatted(value, 1, "mm"));
  assert.equal(
    await page.locator(".reading [role=status]").textContent(),
    formatted(value, 1, "mm"),
  );
  assert.match(
    await page.locator(".reading").textContent(),
    /含未校正模型，僅供參考/u,
  );
  assert.equal(await overlay.locator("i").count(), 2);
  const line = overlay.locator("line");
  const [a, b] = measurement.points;
  for (const [key, value] of Object.entries({
    x1: a[0],
    y1: a[1],
    x2: b[0],
    y2: b[1],
  }))
    assert.equal(Number(await line.getAttribute(key)), value);
  const styles = (locator, properties) =>
    locator.evaluate((node, names) => {
      const css = getComputedStyle(node);
      return names.map((name) => css.getPropertyValue(name));
    }, properties);
  assert.deepEqual(await styles(line, ["stroke", "stroke-width"]), [
    "rgb(14, 99, 255)",
    "2px",
  ]);
  assert.deepEqual(
    await styles(overlay.locator("i").first(), [
      "background-color",
      "border-top-color",
      "width",
    ]),
    ["rgb(255, 255, 255)", "rgb(14, 99, 255)", "10px"],
  );
  assert.deepEqual(
    await styles(metric, ["background-color", "color", "height"]),
    ["rgb(27, 87, 222)", "rgb(255, 255, 255)", "27px"],
  );
  assert.deepEqual(await styles(surface, ["cursor"]), ["crosshair"]);
  const box = await metric.boundingBox();
  assert.ok(
    Math.abs(
      box.x + box.width / 2 - (bounds.x + (bounds.width * (a[0] + b[0])) / 2),
    ) < 2,
  );
  assert.ok(
    Math.abs(
      box.y + box.height + 8 - (bounds.y + (bounds.height * (a[1] + b[1])) / 2),
    ) < 2,
  );
  await page.getByRole("combobox", { name: "量測單位" }).selectOption("cm");
  assert.equal(await metric.textContent(), formatted(value, 10, "cm"));
  const screenshots = fs.mkdtempSync(
    path.join(os.tmpdir(), "workshop-editor-pixels-"),
  );
  await page.screenshot({
    path: path.join(screenshots, "persistent-measurement.png"),
  });
  await point(0.31, 0.53);
  assert.equal(await metric.count(), 0);
  assert.equal(await overlay.locator("i").count(), 1);
  await point(0.63, 0.47);
  await metric.waitFor();
  const viewBefore = await frame();
  await click("立方體 · 俯視");
  await page.waitForFunction(
    (seq) => document.querySelector(".surface").dataset.frame !== seq,
    viewBefore,
  );
  await overlay.waitFor({ state: "hidden" });
  await settle();

  const waiting = new Promise((done) => {
    pauseMeasurement = done;
  });
  await point(0.35, 0.51);
  await point(0.58, 0.5);
  await waiting;
  await page.keyboard.press("v");
  await overlay.waitFor({ state: "hidden" });
  releaseMeasure();
  await settle();
  assert.equal(await metric.count(), 0);

  // The edited object layer stays the same DOM node and retains drag offset
  // while the next visible PNG is both fetched and actually DOM-decoded.
  await page
    .locator("#studio-tree .studio-scene-item")
    .getByText(asset.name, { exact: true })
    .click();
  await settle();
  const old = await frame();
  await page.evaluate(() => {
    const original = HTMLImageElement.prototype.decode;
    let release;
    const gate = new Promise((done) => {
      release = done;
    });
    window.releaseWorkshopDecode = () => {
      HTMLImageElement.prototype.decode = original;
      release();
    };
    HTMLImageElement.prototype.decode = async function () {
      if (this.closest('[data-frame-layer="staged"]')) await gate;
      return original.apply(this);
    };
  });
  const waited = new Promise((done) => {
    pauseFrame = done;
  });

  const probePixels = async (phase, moved) => {
    const base = [
      Math.round(bounds.x + bounds.width * 0.5),
      Math.round(bounds.y + (bounds.height * 480) / 700),
    ];
    const bytes = await page.screenshot();
    const points = [base, [base[0] + 42, base[1] + 28]];
    const pixels = await page.evaluate(
      async ({ screenshot, points }) => {
        const img = new Image();
        await new Promise((resolve, reject) => {
          img.onload = resolve;
          img.onerror = reject;
          img.src = "data:image/png;base64," + screenshot;
        });
        const canvas = document.createElement("canvas");
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0);
        return points.map(([x, y]) => [...ctx.getImageData(x, y, 1, 1).data]);
      },
      { screenshot: bytes.toString("base64"), points },
    );
    const red = ([r, g, b, a]) => r > 175 && g < 90 && b < 110 && a === 255;
    const grey = ([r, g, b, a]) =>
      Math.abs(r - 222) < 3 &&
      Math.abs(g - 222) < 3 &&
      Math.abs(b - 222) < 3 &&
      a === 255;
    assert.ok(
      moved
        ? grey(pixels[0]) && red(pixels[1])
        : red(pixels[0]) && grey(pixels[1]),
      JSON.stringify({ phase, pixels }),
    );
    captures.push(phase);
  };
  await probePixels("original", false);

  const x = Math.round(bounds.x + bounds.width / 2),
    y = Math.round(bounds.y + bounds.height / 2);
  await page.mouse.move(x, y);
  await page.mouse.down({ button: "right" });
  await page.mouse.move(x + 42, y + 28, { steps: 4 });
  assert.equal(await transform("object"), "matrix(1, 0, 0, 1, 42, 28)");
  await page.mouse.up({ button: "right" });
  const request = await waited;
  assert.equal(
    request.scene.instances[0].positionMm.some((value) => value !== 0),
    true,
  );
  assert.equal(await frame(), old);
  assert.equal(await transform("object"), "matrix(1, 0, 0, 1, 42, 28)");
  await probePixels("released-before-response", true);
  releaseFrame();
  const staged = surface.locator(
    '[data-frame-layer="staged"] [data-frame-bitmap="composite"]',
  );
  await staged.waitFor({ state: "attached" });
  assert.equal(await staged.isVisible(), false);
  assert.equal(await surface.getAttribute("aria-busy"), "true");
  await staged.evaluate((img) => {
    window.workshopCandidate = img;
  });
  assert.equal(await transform("object"), "matrix(1, 0, 0, 1, 42, 28)");
  await probePixels("waiting-on-dom-decode", true);
  await page.evaluate(() => window.releaseWorkshopDecode());
  await settle();
  assert.notEqual(await frame(), old);
  assert.ok(
    await currentBitmap("composite").evaluate(
      (img) =>
        img === window.workshopCandidate &&
        img.complete &&
        img.naturalWidth > 0,
    ),
  );
  assert.equal(await transform("composite"), "none");
  assert.equal(await currentBitmap("object").isVisible(), false);
  await probePixels("committed-frame", true);

  // A newer selection intent supersedes this frame even though its server
  // response arrives first. It must never become the visible bitmap.
  const obsolete = new Promise((done) => {
    pauseFrame = done;
  });
  const lastCommitted = await frame();
  await page.mouse.move(x, y);
  await page.mouse.down({ button: "right" });
  await page.mouse.move(x + 34, y + 21, { steps: 4 });
  await page.mouse.up({ button: "right" });
  const staleRequest = await obsolete;
  await page.evaluate(() => {
    window.workshopFrameHistory = [];
    const surface = document.querySelector(".surface");
    new MutationObserver(() =>
      window.workshopFrameHistory.push(Number(surface.dataset.frame)),
    ).observe(surface, { attributes: true, attributeFilter: ["data-frame"] });
  });
  await page.keyboard.press("Escape");
  assert.equal(await frame(), lastCommitted);
  assert.equal(await transform("object"), "matrix(1, 0, 0, 1, 34, 21)");
  releaseFrame();
  await settle();
  assert.ok(Number(await frame()) > staleRequest.frameSeq);
  assert.ok(
    await page.evaluate(
      (seq) => !window.workshopFrameHistory.includes(seq),
      staleRequest.frameSeq,
    ),
  );

  console.log(
    JSON.stringify({
      screenshots,
      persistentLine: true,
      centeredLabel: true,
      repeatedAndUnit: true,
      cameraInvalidated: true,
      staleMeasureIgnored: true,
      retainedDragAndPromotedDecodedDOM: true,
      paintedCheckpoints: captures,
      obsoleteDragNeverCommitted: true,
    }),
  );
} finally {
  releaseFrame?.();
  releaseMeasure?.();
  await browser.close();
  await server.close();
}
