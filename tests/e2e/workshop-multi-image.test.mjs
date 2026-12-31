import {
  fixtureMediaTypes,
  fixtureRuntimeLimits,
  fixtureEditorLimits,
} from "./fixtures/media-policy.mjs";
import { inspectImage } from "./fixtures/media-enlarge.mjs";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { deflateSync } from "node:zlib";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright-core";
import { createServer } from "vite";
import { assertNoNativeDrag } from "./fixtures/no-native-drag.mjs";

// Accelerated browser fixture; production default is independently asserted in unit tests.

const server = await createServer({
  server: { host: "127.0.0.1", port: 0, hmr: false },
});
await server.listen();
const browser = await chromium.launch(
  process.env.WORKSHOP_CHROMIUM
    ? { executablePath: process.env.WORKSHOP_CHROMIUM, headless: true }
    : { channel: "chrome", headless: true },
);
const crc32 = (data) => {
  let crc = 0xffffffff;
  for (const value of data) {
    crc ^= value;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return (crc ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const name = Buffer.from(type),
    header = Buffer.alloc(4),
    trailer = Buffer.alloc(4);
  header.writeUInt32BE(data.length);
  trailer.writeUInt32BE(crc32(Buffer.concat([name, data])));
  return Buffer.concat([header, name, data, trailer]);
};
function png(pixel, width = 256, height = 256) {
  const header = Buffer.alloc(13),
    data = Buffer.alloc((width + 1) * height);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) data[(width + 1) * y + x + 1] = pixel(x, y);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(data)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}
// Purpose-built synthetic workcell: base, rotary joint, angled arm, wrist
// and gripper. Three viewpoint projections share one physical object.
const inRect = (x, y, l, t, r, b) => x >= l && y >= t && x <= r && y <= b;
const dist = (x, y, ax, ay, bx, by) => {
  const d = (bx - ax) ** 2 + (by - ay) ** 2;
  const t = Math.min(
    1,
    Math.max(0, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / d),
  );
  return Math.hypot(x - (ax + t * (bx - ax)), y - (ay + t * (by - ay)));
};
const poses = [
  [104, 116, 183, 88],
  [132, 108, 191, 115],
  [88, 99, 145, 63],
];
const shape = (x, y, i) => {
  const [ax, ay, bx, by] = poses[i];
  if (inRect(x, y, 38, 207, 210, 228)) return 55;
  if (inRect(x, y, 78, 178, 134, 208)) return 92;
  if (Math.hypot(x - 106, y - 174) < 25) return 112;
  if (dist(x, y, 106, 166, ax, ay) < 18) return 174;
  if (Math.hypot(x - ax, y - ay) < 21) return 96;
  if (dist(x, y, ax, ay, bx, by) < 12) return 195;
  if (Math.hypot(x - bx, y - by) < 15) return 105;
  if (inRect(x, y, bx - 9, by + 6, bx + 9, by + 26)) return 135;
  if (inRect(x, y, bx - 17, by + 23, bx + 17, by + 32)) return 89;
  if (
    inRect(x, y, bx - 17, by + 32, bx - 11, by + 44) ||
    inRect(x, y, bx + 11, by + 32, bx + 17, by + 44)
  )
    return 68;
  return 0;
};
const photos = poses.map((_, i) =>
  png((x, y) => {
    const v = shape(x, y, i);
    return v
      ? Math.min(245, v + Math.round((x % 15) * 1.2) + i * 7)
      : Math.round(230 - y / 8 + (y > 230 ? -18 : 0));
  }),
);
const masks = poses.map((_, i) => png((x, y) => (shape(x, y, i) ? 255 : 0)));
const sixteenPhotos = Array.from({ length: 16 }, (_, i) =>
  png((x, y) => shape(x, y, i % poses.length) || 190 + i),
);
// Native landscape, portrait and panoramic media with an edge-to-edge
// synthetic workcell pattern. A full-frame comparison must not crop it.
const aspectFixtures = [
  [1000, 300],
  [300, 1000],
  [1200, 400],
].map(([width, height], i) => ({
  width,
  height,
  image: png(
    (x, y) =>
      x < width * 0.1 || x > width * 0.9 || y < height * 0.1 || y > height * 0.9
        ? 40
        : 175 + i,
    width,
    height,
  ),
  mask: png(
    (x, y) =>
      x < width * 0.1 || x > width * 0.9 || y < height * 0.1 || y > height * 0.9
        ? i === 0
          ? 1
          : 255
        : 0,
    width,
    height,
  ),
}));
const cap = {
  multiImageGeneration: true,
  multiImageMaxImages: 3,
  multiImageMaxBytes: 30_000_000,
};
const perms = { canRead: true, canEdit: true, canSubmitRegistration: true };
const file = (i, name = `angle-${i + 1}.png`) => ({
  name,
  mimeType: "image/png",
  buffer: photos[i],
});
const hash = (buffer) => createHash("sha256").update(buffer).digest("hex");
function parts(req) {
  const type = req.headers()["content-type"];
  const boundary = type.match(/boundary=([^;]+)/)[1];
  return req
    .postDataBuffer()
    .toString("latin1")
    .split("--" + boundary)
    .slice(1, -1)
    .map((block) => {
      const pos = block.indexOf("\r\n\r\n");
      const disp = block.slice(0, pos);
      const name = disp.match(/name="([^"]+)"/)[1];
      const filename = disp.match(/filename="([^"]+)"/)?.[1];
      return {
        name,
        filename,
        value: Buffer.from(block.slice(pos + 4, -2), "latin1"),
      };
    });
}
let policyImageBytes = 10_000_000;
let policyImageCount = cap.multiImageMaxImages;
let policyAvailable = true;
let capability = false,
  firstBusy = true,
  forcedBusy = false,
  holdSegment = false;
let releaseSegment;
let permittedImageTypes = fixtureMediaTypes.imageFileTypes;
const segmentCalls = [],
  jobCalls = [],
  errors = [];
const ok = (route, data) =>
  route.fulfill({ json: { code: 0, message: "OK", data } });
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("**/api/**", async (route) => {
    const req = route.request(),
      path = new URL(req.url()).pathname;
    assert.equal(req.method(), "POST");
    if (path.endsWith("access/context"))
      return ok(route, {
        runtimeLimits: fixtureRuntimeLimits,
        editorLimits: fixtureEditorLimits,
        actorNt: "fixture",
        ...(policyAvailable
          ? {
              mediaLimits: {
                ...fixtureMediaTypes,
                imageFileTypes: permittedImageTypes,
                interactiveRetryBaseSeconds: 1,
                imageMaxBytes: policyImageBytes,
                videoMaxBytes: 200000000,
                videoMaxSeconds: 180,
              },
            }
          : {}),
        isAdmin: false,
        libraryAdmin: false,
        activeTeamId: "team",
        workspaces: [{ teamId: "team", teamName: "Team", role: perms }],
        permissions: perms,
        features: capability
          ? {
              ...cap,
              multiImageMaxImages: policyImageCount,
              multiImageMaxBytes: Math.min(
                100 * 1024 * 1024,
                policyImageBytes * policyImageCount,
              ),
            }
          : { multiImageGeneration: false },
      });
    if (path.endsWith("asset/list")) return ok(route, { items: [], total: 0 });
    if (path.endsWith("job/list"))
      return ok(route, {
        items:
          jobCalls.length < 2
            ? []
            : [
                {
                  jobId: "multi-job",
                  name: "SINGLE-Multi fixture",
                  sourceType: "image",
                  phase: "queued",
                  attemptNo: 1,
                  createdBy: "fixture",
                  createdAt: "2026-12-29T00:00:00Z",
                  updatedAt: "2026-12-29T00:00:00Z",
                  canRetry: false,
                  availableViews: [],
                },
              ],
        total: jobCalls.length >= 2 ? 1 : 0,
        summary: {
          uploading: 0,
          upload_failed: 0,
          queued: jobCalls.length >= 2 ? 1 : 0,
          running: 0,
          pending_review: 0,
          failed: 0,
          saved: 0,
          discarded: 0,
        },
      });
    if (path.endsWith("image/segment")) {
      const data = parts(req),
        byName = Object.fromEntries(data.map((item) => [item.name, item]));
      segmentCalls.push({
        filename: byName.file.filename,
        digest: hash(byName.file.value),
        points: JSON.parse(byName.points.value),
        id: byName.requestId.value.toString(),
      });
      if (firstBusy || forcedBusy) {
        firstBusy = false;
        return route.fulfill({
          json: { code: 429, message: "Image2CAD busy.", data: null },
        });
      }
      if (holdSegment) {
        holdSegment = false;
        await new Promise((resolve) => (releaseSegment = resolve));
      }
      const aspectFixture = aspectFixtures.find(
        (item) => hash(item.image) === hash(byName.file.value),
      );
      if (aspectFixture)
        return ok(route, {
          width: aspectFixture.width,
          height: aspectFixture.height,
          maskBase64: aspectFixture.mask.toString("base64"),
        });
      return ok(route, {
        width: 256,
        height: 256,
        maskBase64: (() => {
          const digest = hash(byName.file.value);
          const normalIndex = photos.findIndex(
            (photo) => hash(photo) === digest,
          );
          if (normalIndex !== -1) return masks[normalIndex].toString("base64");
          const extendedIndex = sixteenPhotos.findIndex(
            (photo) => hash(photo) === digest,
          );
          assert(extendedIndex !== -1, "unknown segmentation fixture image");
          return masks[extendedIndex % poses.length].toString("base64");
        })(),
      }).catch(() => {});
    }
    if (path.endsWith("job/create")) {
      const payload = parts(req);
      if (
        payload.find((part) => part.name === "name")?.value.toString() ===
        "Existing"
      )
        return route.fulfill({
          json: {
            code: 409,
            message: "This model name is already in use in the workspace.",
            data: null,
          },
        });
      jobCalls.push(payload);
      if (jobCalls.length === 1)
        return route.fulfill({ status: 503, body: "Temporary network issue" });
      return ok(route, { jobId: "multi-job", attemptNo: 1, phase: "queued" });
    }
    return route.fulfill({ status: 404, body: "Unexpected " + path });
  });
  const url = server.resolvedUrls.local[0] + "generate/image";
  await page.goto(url);
  const captureDir = process.env.WORKSHOP_MULTI_CAPTURE_DIR;
  if (captureDir) mkdirSync(captureDir, { recursive: true });
  const shot = async (label) => {
    if (!captureDir) return;
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({
      path: captureDir + "/" + label + ".png",
      animations: "disabled",
      fullPage: true,
    });
  };
  const initialInput = page.locator(".generation-page input[type=file]");
  const singleMode = page.getByTestId("media-mode-single");
  const multiMode = page.getByTestId("media-mode-multi");
  const videoMode = page.getByTestId("media-mode-video");
  assert.equal(await initialInput.getAttribute("multiple"), null);
  assert(await multiMode.isDisabled());
  // Config update from the API controls picker hint and actual decoded file type,
  // even if the user's filename is changed to a permitted extension.
  permittedImageTypes = [fixtureMediaTypes.imageFileTypes[0]];
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.waitForFunction(
    () =>
      document
        .querySelector(".generation-page input[type=file]")
        ?.getAttribute("accept") === "image/jpeg,.jpg,.jpeg",
  );
  await initialInput.setInputFiles({
    name: "wrong.jpg",
    mimeType: "image/jpeg",
    buffer: photos[0],
  });
  await page
    .getByRole("alert")
    .filter({ hasText: "目前支援的檔案格式" })
    .waitFor();
  assert.equal(await page.locator(".generation-photo").count(), 0);
  assert.equal(segmentCalls.length, 0);
  permittedImageTypes = fixtureMediaTypes.imageFileTypes;
  capability = true;
  await page.reload();
  await initialInput.waitFor({ state: "attached" });
  assert.equal(await initialInput.getAttribute("multiple"), null);
  assert.equal(await singleMode.getAttribute("aria-pressed"), "true");
  assert(await multiMode.isEnabled());
  assert.equal(
    await page
      .locator(".media-mode-chooser button")
      .first()
      .getAttribute("data-testid"),
    "media-mode-multi",
  );
  assert(await multiMode.getByText("推薦", { exact: true }).isVisible());
  await page.getByRole("heading", { name: "支援三種生成模式" }).waitFor();
  // Exercise the new default through the real input; retain existing photo
  // selection when a user attempts to exceed the negotiated count.
  policyImageCount = 16;
  await page.reload();
  await multiMode.click();
  const boundaryInput = page.getByTestId("multi-photo-add");
  const boundarySelect = page.getByTestId("multi-photo-select");
  const boundaryFiles = Array.from({ length: 16 }, (_, i) =>
    file(i % photos.length, `boundary-${i + 1}.png`),
  );
  await boundaryInput.setInputFiles([
    ...boundaryFiles,
    file(0, "seventeenth.png"),
  ]);
  await page
    .getByRole("alert")
    .filter({ hasText: "照片數量或檔案大小超過限制。" })
    .waitFor();
  assert.equal(await boundarySelect.count(), 0);
  await boundaryInput.setInputFiles(boundaryFiles);
  await boundarySelect.nth(15).waitFor();
  assert.equal(await boundarySelect.count(), 16);
  assert(await page.locator(".multi-photo-add-card button").isDisabled());
  assert.match(
    await page.locator(".multi-image-toolbar").innerText(),
    /104\.8 MB/,
  );
  await boundarySelect.nth(15).click();
  assert.equal(
    await boundarySelect.nth(15).getAttribute("aria-pressed"),
    "true",
  );
  assert.equal(segmentCalls.length, 0);
  assert.equal(jobCalls.length, 0);
  await shot("00-16-view-rail");
  await page.setViewportSize({ width: 390, height: 844 });
  const mobileCollapse = page.getByRole("button", {
    name: "收起選單",
    exact: true,
  });
  if (await mobileCollapse.isVisible()) await mobileCollapse.click();
  await boundarySelect.nth(0).click();
  assert.equal(
    await boundarySelect.nth(0).getAttribute("aria-pressed"),
    "true",
  );
  assert(
    await page
      .locator(".multi-image-page")
      .evaluate(
        (el) =>
          el.getBoundingClientRect().right <= innerWidth + 1 &&
          document.documentElement.scrollWidth <= innerWidth + 1,
      ),
  );
  const cardMetrics = await page.locator(".multi-photo-rail").evaluate((el) => {
    const photos = [
      ...el.querySelectorAll('[data-testid="multi-photo-select"]'),
    ].map((node) => node.getBoundingClientRect().height);
    const add = el
      .querySelector(".multi-photo-add-card button")
      .getBoundingClientRect().height;
    return { min: Math.min(...photos), max: Math.max(...photos), add };
  });
  assert(
    cardMetrics.max - cardMetrics.min <= 1 &&
      Math.abs(cardMetrics.add - cardMetrics.max) <= 1,
    "Add photo card must match its siblings",
  );
  const mobileModeIconTops = await page
    .locator(".media-mode-icon")
    .evaluateAll((items) => items.map((el) => el.getBoundingClientRect().top));
  assert(
    Math.max(...mobileModeIconTops) - Math.min(...mobileModeIconTops) <= 1,
    "recommendation badge cannot offset a single card",
  );
  await shot("00-16-view-mobile");
  await page.setViewportSize({ width: 1440, height: 900 });

  policyImageCount = cap.multiImageMaxImages;
  await page.reload();
  await initialInput.waitFor({ state: "attached" });
  assert(await singleMode.isEnabled());

  const singleChooser = page.waitForEvent("filechooser");
  await page.getByTestId("media-upload").click();
  assert.equal((await singleChooser).isMultiple(), false);

  await shot("01-initial-upload");
  const exactLimit = 10_000_000;
  await initialInput.setInputFiles({
    name: "oversize.png",
    mimeType: "image/png",
    buffer: Buffer.alloc(exactLimit + 1),
  });
  await page.getByRole("alert").filter({ hasText: "10 MB" }).waitFor();
  assert.equal(segmentCalls.length, 0);
  const padded = Buffer.concat([
    photos[0],
    Buffer.alloc(exactLimit - photos[0].length),
  ]);
  await initialInput.setInputFiles({
    name: "boundary.png",
    mimeType: "image/png",
    buffer: padded,
  });
  const dragSinglePhoto = page.locator(".generation-photo");
  await dragSinglePhoto.waitFor();
  assert.equal(
    await dragSinglePhoto.locator("img").getAttribute("draggable"),
    "false",
  );
  const beforeDrag = await dragSinglePhoto.boundingBox();
  await assertNoNativeDrag(page, dragSinglePhoto);
  for (let i = 0; i < 8; i++)
    await dragSinglePhoto.click({ position: { x: 20 + i * 3, y: 20 + i * 3 } });
  assert(
    (await dragSinglePhoto.locator("i").count()) >= 8,
    "rapid single-image markers must land",
  );
  assert.deepEqual(await dragSinglePhoto.boundingBox(), beforeDrag);
  await page.getByRole("button", { name: "清空標記", exact: true }).click();
  policyImageBytes = 9_000_000;
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.getByRole("alert").filter({ hasText: "9 MB" }).waitFor();
  assert.equal(segmentCalls.length, 0);
  policyImageBytes = 10_000_000;
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page
    .getByRole("alert")
    .filter({ hasText: "9 MB" })
    .waitFor({ state: "detached" });
  await videoMode.click();
  await page.getByRole("button", { name: "切換並清除", exact: true }).click();
  assert.equal(await videoMode.getAttribute("aria-pressed"), "true");
  assert.match(await initialInput.getAttribute("accept"), /video\/mp4/);
  await shot("01b-video-mode");
  const videoChooser = page.waitForEvent("filechooser");
  await page.getByTestId("media-upload").click();
  assert.equal((await videoChooser).isMultiple(), false);
  await multiMode.click();
  const multiInput = page.getByTestId("multi-photo-add");
  assert.equal(await multiInput.getAttribute("multiple"), "");
  await multiInput.setInputFiles([
    file(0),
    { name: "bad.webm", mimeType: "video/webm", buffer: Buffer.from("bad") },
  ]);
  await page
    .getByRole("alert")
    .filter({ hasText: "目前支援的檔案格式" })
    .waitFor();
  assert.equal(await page.getByTestId("multi-photo-select").count(), 0);
  await multiInput.setInputFiles({
    name: "oversize.png",
    mimeType: "image/png",
    buffer: Buffer.alloc(exactLimit + 1),
  });
  await page
    .getByRole("alert")
    .filter({ hasText: "照片數量或檔案大小超過限制。" })
    .waitFor();
  assert.equal(await page.getByTestId("multi-photo-select").count(), 0);
  const multiChooser = page.waitForEvent("filechooser");
  await page.getByTestId("multi-photo-upload-area").click();
  const multiDialog = await multiChooser;
  assert(multiDialog.isMultiple());
  await multiDialog.setFiles({
    name: "boundary.png",
    mimeType: "image/png",
    buffer: padded,
  });
  await page.getByTestId("multi-photo-select").first().waitFor();
  assert.equal(
    await page.locator(".multi-image-page .generation-submit").isEnabled(),
    false,
  );
  await shot("01c-one-photo-draft");
  await singleMode.click();
  await page
    .getByText("切換素材類型會清除目前的素材、標記及預覽。", { exact: true })
    .waitFor();
  await page
    .locator(".media-mode-confirm")
    .getByRole("button", { name: "取消", exact: true })
    .click();
  assert.equal(await page.getByTestId("multi-photo-select").count(), 1);
  await singleMode.click();
  await page.getByRole("button", { name: "切換並清除", exact: true }).click();
  await initialInput.waitFor({ state: "attached" });
  assert.equal(await singleMode.getAttribute("aria-pressed"), "true");
  await multiMode.click();
  await page.getByTestId("multi-photo-upload-area").waitFor();
  await shot("01d-multi-upload-box");
  await page.locator(".photo-stage").evaluate(
    (el, payload) => {
      const transfer = new DataTransfer();
      for (const part of payload)
        transfer.items.add(
          new File([new Uint8Array(part.bytes)], part.name, {
            type: "image/png",
          }),
        );
      el.dispatchEvent(
        new DragEvent("drop", {
          dataTransfer: transfer,
          bubbles: true,
          cancelable: true,
        }),
      );
    },
    [0, 1].map((i) => ({ name: `angle-${i + 1}.png`, bytes: [...photos[i]] })),
  );

  const panel = page.locator(".multi-image-page");
  await panel.waitFor();
  const select = page.getByTestId("multi-photo-select");
  await select.nth(1).waitFor();
  await shot("02-multi-upload");
  const annotate = page.getByTestId("multi-photo-annotate");
  const segment = panel.getByRole("button", { name: "分割預覽", exact: true });
  const confirm = page.getByTestId("multi-confirm-mask");
  const submit = panel.locator(".generation-submit");
  const name = panel.locator(".model-name-control input");
  assert(
    await panel
      .getByRole("button", { name: "新增照片", exact: true })
      .first()
      .isVisible(),
  );
  // Hovered primary controls retain readable WCAG-AA button foreground.
  async function buttonContrast(locator) {
    await locator.hover();
    await page.waitForTimeout(250); // CSS colour transition settles before auditing the hover state.
    const ratio = await locator.evaluate((el) => {
      const style = getComputedStyle(el);
      const channels = (color) =>
        color
          .match(/[\d.]+/g)
          .slice(0, 3)
          .map((x) => {
            const c = Number(x) / 255;
            return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
          });
      const luminance = (rgb) =>
        0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
      const a = luminance(channels(style.color)),
        b = luminance(channels(style.backgroundColor));
      return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    });
    assert(ratio >= 4.5, "button hover contrast " + ratio);
  }
  await buttonContrast(multiMode);
  await multiMode.focus();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Shift+Tab");
  assert.notEqual(
    await multiMode.evaluate((el) => getComputedStyle(el).outlineStyle),
    "none",
  );
  await page
    .getByTestId("multi-photo-add")
    .setInputFiles([file(2), file(2, "fourth.png")]);
  await panel
    .getByRole("alert")
    .filter({ hasText: "照片數量或檔案大小超過限制。" })
    .waitFor();
  assert.equal(await select.count(), 2);

  // The local tool does not silently stop at the provider's 64-point wire
  // limit. Users can edit all points and undo back to a legal snapshot.
  await annotate.waitFor();
  assert.equal(
    await annotate.locator("img").getAttribute("draggable"),
    "false",
  );
  await assertNoNativeDrag(page, annotate);
  for (let i = 0; i < 5; i++)
    await annotate.click({ position: { x: 20 + i * 4, y: 20 + i * 4 } });
  assert((await annotate.locator("i").count()) >= 5);
  await page.getByTestId("multi-photo-clear").click();
  await annotate.focus();
  for (let i = 0; i < 65; i++) await annotate.press("Enter");
  assert.equal(await annotate.locator("i").count(), 65);
  await panel
    .getByRole("alert")
    .filter({ hasText: "已達服務標記上限 64 個點" })
    .waitFor();
  assert(await segment.isDisabled());
  await page.getByTestId("point-undo").click();
  assert.equal(await annotate.locator("i").count(), 64);
  assert(await segment.isEnabled());
  await page.getByTestId("point-redo").click();
  assert.equal(await annotate.locator("i").count(), 65);
  await select.nth(1).click();
  assert.equal(await annotate.locator("i").count(), 0);
  await select.nth(0).click();
  assert.equal(await annotate.locator("i").count(), 65);
  await page.getByTestId("multi-photo-clear").click();
  assert.equal(await annotate.locator("i").count(), 0);
  await page.getByTestId("point-undo").click();
  assert.equal(await annotate.locator("i").count(), 65);
  await page.getByTestId("point-redo").click();
  assert.equal(await annotate.locator("i").count(), 0);
  await shot("02b-point-edit");
  let reviewStep = 0;
  const markAndConfirm = async () => {
    await annotate.waitFor();
    await annotate.focus();
    await annotate.press("Enter");
    if (reviewStep === 0) {
      await buttonContrast(segment);
      await shot("03-photo-marking");
      await inspectImage(
        page,
        page.locator(".photo-stage .media-enlarge-trigger"),
        {
          markers: await annotate.locator("i").count(),
          shot: () => shot("03-enlarged-photo"),
        },
      );
      assert.equal(await annotate.locator("i").count(), 1);
    }
    await segment.click();
    if (reviewStep === 0) {
      await panel.locator(".robot-loading").waitFor();
      assert(await panel.locator(".robot-runner-live").isVisible());
      await shot("04-segmentation-loading");
    }
    await panel.locator(".generation-mask canvas:not([hidden])").waitFor();
    if (reviewStep === 0) {
      await shot("05-mask-confirmation");
      await inspectImage(
        page,
        page.locator(".mask-stage .media-enlarge-trigger"),
        { mask: true, shot: () => shot("05-enlarged-mask") },
      );
    }
    assert.equal(await submit.isEnabled(), false);
    await confirm.click();
    if (reviewStep === 0) {
      await select.nth(1).waitFor();
      await shot("06-next-photo");
    }
    reviewStep++;
  };
  assert.equal(await submit.isEnabled(), false);
  await markAndConfirm();
  assert.equal(segmentCalls.length, 2);
  assert.equal(segmentCalls[0].id, segmentCalls[1].id);
  assert.match(await select.nth(0).innerText(), /已確認/);
  await markAndConfirm();
  await submit.waitFor();
  assert(await submit.isEnabled());
  // Explicit re-mark clears only the chosen photo and never the other confirmed mask.
  await select.nth(0).click();
  await page.getByTestId("multi-photo-clear").click();
  await page.getByTestId("multi-photo-clear-confirm").click();
  assert.equal(await annotate.locator("i.keep").count(), 0);
  assert.equal(await segment.isEnabled(), false);
  await shot("06b-remark");
  await annotate.click({ position: { x: 20, y: 20 } });
  assert.equal(await submit.isEnabled(), false);
  assert.equal(
    await panel.locator(".generation-mask canvas:not([hidden])").count(),
    0,
  );
  assert.equal(
    await select.nth(1).getByText("已確認", { exact: true }).count(),
    1,
  );
  // Provider BUSY exhausts exactly three retries and renders a single actionable inline alert.
  const attemptsBeforeBusy = segmentCalls.length;
  forcedBusy = true;
  await segment.click();
  await panel
    .getByRole("alert")
    .filter({ hasText: "服務忙碌中，請稍後再試。" })
    .waitFor();
  assert.equal(segmentCalls.length - attemptsBeforeBusy, 4);
  assert.equal(await page.locator(".workshop-api-toast").count(), 0);
  await shot("05b-busy-exhausted");
  forcedBusy = false;
  // A cancelled response never revives the stale mask.
  holdSegment = true;
  await segment.click();
  while (!releaseSegment) await page.waitForTimeout(10);
  await panel.getByRole("button", { name: "取消", exact: true }).click();
  releaseSegment();
  await page.waitForFunction(
    () => !document.querySelector(".multi-image-page fieldset").disabled,
  );
  assert.equal(await submit.isEnabled(), false);
  await segment.click();
  await panel.locator(".generation-mask canvas:not([hidden])").waitFor();
  await confirm.click();
  assert(await submit.isEnabled());
  // Duplicate exact original bytes are rejected before workbench job creation.
  const appendChooser = page.waitForEvent("filechooser");
  await page.locator(".multi-photo-add-card button").click();
  const appendDialog = await appendChooser;
  assert(appendDialog.isMultiple());
  await appendDialog.setFiles([file(0, "duplicate.png")]);
  await select.nth(2).click();
  await markAndConfirm();
  await name.fill("Multi fixture");
  await submit.click();
  await panel
    .getByRole("alert")
    .filter({ hasText: "請移除重複照片" })
    .waitFor();
  assert.equal(jobCalls.length, 0);
  await select.nth(0).click();
  await page.getByTestId("multi-photo-delete").nth(2).click();
  await page
    .getByRole("alert")
    .filter({ hasText: "移除此照片會一併清除其標記與遮罩。" })
    .waitFor();
  assert.equal(await select.nth(0).getAttribute("aria-pressed"), "true");
  await shot("06c-remove-confirm");
  await page
    .locator(".multi-photo-delete-confirm")
    .getByRole("button", { name: "取消", exact: true })
    .click();
  assert.equal(await select.count(), 3);
  await page.getByTestId("multi-photo-delete").nth(2).click();
  await page.getByTestId("multi-photo-delete-confirm").click();
  assert.equal(await select.count(), 2);
  assert.equal(await select.nth(0).getAttribute("aria-pressed"), "true");
  // Replace second photo by delete + add, preserving first reviewed view.
  await select.nth(1).click();
  await page.getByTestId("multi-photo-delete").nth(1).click();
  await page.getByTestId("multi-photo-delete-confirm").click();
  await page.getByTestId("multi-photo-add").setInputFiles(file(2));
  await select.nth(1).click();
  assert.equal(await submit.isEnabled(), false);
  await markAndConfirm();
  assert(await submit.isEnabled());
  // Order in rail is authoritative for both metadata array and repeated files.
  await select.nth(1).click();
  assert.equal(await panel.locator(".multi-photo-order button").count(), 0);
  assert.match(await select.nth(0).getAttribute("aria-label"), /angle-1\.png/);
  assert.match(await select.nth(1).getAttribute("aria-label"), /angle-3\.png/);
  await name.fill("");
  await submit.click();
  await panel.locator("#multi-name-issue").waitFor();
  assert.equal(jobCalls.length, 0);
  assert(await name.evaluate((el) => el === document.activeElement));
  await name.fill("Existing");
  await submit.click();
  await panel
    .getByRole("alert")
    .filter({ hasText: "此名稱已存在，請輸入其他名稱。" })
    .waitFor();
  assert.equal(jobCalls.length, 0);
  assert(await name.evaluate((el) => el === document.activeElement));
  assert.equal(await select.getByText("已確認", { exact: true }).count(), 2);
  await name.fill("Multi fixture");
  await shot("07-all-confirmed");
  if (process.env.WORKSHOP_MULTI_CAPTURE_DIR)
    mkdirSync(process.env.WORKSHOP_MULTI_CAPTURE_DIR, { recursive: true });
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    if (width === 390) {
      const collapse = page.getByRole("button", {
        name: "收起選單",
        exact: true,
      });
      if (await collapse.isVisible()) await collapse.click();
      await select.nth(0).click();
      const rail = page.getByTestId("multi-photo-rail");
      const before = await rail.evaluate((el) => el.scrollLeft);
      const scrollRight = page.getByTestId("multi-photo-scroll-right");
      if (await scrollRight.isEnabled()) {
        await scrollRight.click();
        await page.waitForFunction(
          (initial) =>
            document.querySelector('[data-testid="multi-photo-rail"]')
              .scrollLeft > initial,
          before,
        );
      }
      assert.equal(await select.nth(0).getAttribute("aria-pressed"), "true");
      await select.nth(1).click();
      assert.equal(await select.nth(1).getAttribute("aria-pressed"), "true");
      await select.nth(0).click();
    }
    assert(
      await panel.evaluate(
        (el) =>
          el.getBoundingClientRect().right <= innerWidth + 1 &&
          document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    );
    assert(
      await panel.locator(".generation-name-bar").evaluate((bar) => {
        const control = bar
          .querySelector(".model-name-control")
          .getBoundingClientRect();
        const outer = bar.getBoundingClientRect();
        const css = getComputedStyle(bar);
        return (
          Math.abs(
            outer.right -
              control.right -
              parseFloat(css.paddingRight) -
              parseFloat(css.borderRightWidth),
          ) <= 2
        );
      }),
      "multi-image name control must span full width",
    );
    await page.evaluate(() => window.scrollTo(0, 0));
    if (process.env.WORKSHOP_MULTI_CAPTURE_DIR)
      await page.screenshot({
        path: process.env.WORKSHOP_MULTI_CAPTURE_DIR + `/multi-${width}.png`,
        animations: "disabled",
        fullPage: true,
      });
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await submit.click();
  await panel
    .getByRole("alert")
    .filter({ hasText: "暫時無法送出，請稍後重試。" })
    .waitFor();
  assert.equal(jobCalls.length, 1);
  assert.equal(await page.locator(".workshop-api-toast").count(), 0);
  assert.equal(
    await panel
      .getByRole("alert")
      .filter({ hasText: "暫時無法送出，請稍後重試。" })
      .count(),
    1,
  );
  await shot("07b-retriable-error");
  await submit.click();
  await page.waitForURL(/\/tasks$/);
  await page.getByText("SINGLE-Multi fixture", { exact: true }).waitFor();
  await shot("08-task-page");
  assert.equal(jobCalls.length, 2);
  for (const call of jobCalls) {
    assert.deepEqual(
      call.map((part) => part.name),
      ["requestId", "name", "sourceType", "selection", "file", "file"],
    );
    assert.equal(call[2].value.toString(), "image");
    const selection = JSON.parse(call[3].value);
    assert.deepEqual(Object.keys(selection), ["views"]);
    for (const view of selection.views)
      assert.deepEqual(Object.keys(view).sort(), [
        "height",
        "maskBase64",
        "mediaSha256",
        "width",
      ]);
    assert.deepEqual(
      selection.views.map((view) => view.mediaSha256),
      [hash(photos[0]), hash(photos[2])],
    );
    assert.deepEqual(
      selection.views.map((view) => [view.width, view.height, view.maskBase64]),
      [
        [256, 256, masks[0].toString("base64")],
        [256, 256, masks[2].toString("base64")],
      ],
    );
    assert.deepEqual(
      call.slice(4).map((part) => part.filename),
      ["angle-1.png", "angle-3.png"],
    );
    assert.deepEqual(
      call.slice(4).map((part) => hash(part.value)),
      [hash(photos[0]), hash(photos[2])],
    );
  }
  assert.equal(
    jobCalls[0][0].value.toString(),
    jobCalls[1][0].value.toString(),
  );
  // Progressive option: add a second photo to an ordinary single-image flow.
  await page.goto(url);
  await initialInput.setInputFiles(file(0));
  const singlePhoto = page.locator(".generation-photo");
  await singlePhoto.waitFor();
  await singlePhoto.focus();
  await singlePhoto.press("Enter");
  const chooserPromise = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "新增照片", exact: true }).click();
  await (await chooserPromise).setFiles(file(1));
  await panel.waitFor();
  await select.nth(1).waitFor();
  assert.match(await select.nth(0).getAttribute("aria-label"), /angle-1\.png/);
  assert.equal(await annotate.locator("i.keep").count(), 1);
  // Revalidation removes the feature workflow if the backend revokes capability.
  capability = false;
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await panel.waitFor({ state: "detached" });
  assert.equal(await initialInput.getAttribute("multiple"), null);
  assert(await multiMode.isDisabled());
  policyAvailable = false;
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.waitForFunction(
    () =>
      document.querySelector('[data-testid="media-mode-single"]')?.disabled ===
      true,
  );
  assert(await videoMode.isDisabled());
  policyAvailable = true;
  capability = true;
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(url + "?lang=ar-SA");
  await multiMode.waitFor();
  assert.equal(await page.locator("html").getAttribute("dir"), "rtl");
  assert(
    await page
      .locator(".media-mode-chooser")
      .evaluate(
        (el) =>
          el.getBoundingClientRect().left >= -1 &&
          el.getBoundingClientRect().right <= innerWidth + 1 &&
          document.documentElement.scrollWidth <= innerWidth + 1,
      ),
  );
  await shot("09-mobile-rtl");
  // Verify all sixteen independently reviewed views become one ordered job.
  // Small synthetic images keep the browser and CI budget realistic.
  policyImageCount = 16;
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(url + "?lang=zh-TW");
  await multiMode.click();
  await multiInput.setInputFiles(
    sixteenPhotos.map((buffer, i) => ({
      name: `verified-angle-${i + 1}.png`,
      mimeType: "image/png",
      buffer,
    })),
  );
  await select.nth(15).waitFor();
  const beforeSixteen = segmentCalls.length;
  for (let i = 0; i < 16; i++) {
    await select.nth(i).click();
    await markAndConfirm();
    assert.match(await select.nth(i).innerText(), /已確認/);
  }
  assert.equal(segmentCalls.length - beforeSixteen, 16);
  assert(await submit.isEnabled());
  await name.fill("Sixteen views");
  await shot("10-16-confirmed");
  const priorJobs = jobCalls.length;
  await submit.click();
  await page.waitForURL(/\/tasks(?:\?.*)?$/);
  assert.equal(jobCalls.length - priorJobs, 1);
  const data = jobCalls.at(-1);
  const sixteenSelection = JSON.parse(
    data.find((part) => part.name === "selection").value,
  );
  assert.deepEqual(
    sixteenSelection.views.map((view) => view.mediaSha256),
    sixteenPhotos.map(hash),
  );
  assert.deepEqual(
    data.filter((part) => part.name === "file").map((part) => hash(part.value)),
    sixteenPhotos.map(hash),
  );

  async function comparison(width, imageWidth, imageHeight) {
    await page.setViewportSize({ width, height: 900 });
    if (width === 390) {
      const collapse = page.getByRole("button", {
        name: "收起選單",
        exact: true,
      });
      if (await collapse.isVisible()) await collapse.click();
    }
    const metrics = await page.evaluate(() => {
      const rect = (selector) => {
        const r = document.querySelector(selector).getBoundingClientRect();
        return {
          left: r.left,
          top: r.top,
          right: r.right,
          bottom: r.bottom,
          width: r.width,
          height: r.height,
        };
      };
      return {
        source: rect(".photo-stage"),
        result: rect(".mask-stage"),
        image: rect(".generation-photo img"),
        canvas: rect(".generation-mask canvas"),
        name: rect(".generation-name-bar"),
        pageOverflow: document.documentElement.scrollWidth > innerWidth + 1,
      };
    });
    const close = (a, b) => Math.abs(a - b) <= 1;
    const within = (item, stage) =>
      item.left >= stage.left - 1 &&
      item.right <= stage.right + 1 &&
      item.top >= stage.top - 1 &&
      item.bottom <= stage.bottom + 1;
    assert(
      close(metrics.source.width, metrics.result.width) &&
        close(metrics.source.height, metrics.result.height),
      JSON.stringify(metrics),
    );
    if (width > 900)
      assert(
        close(metrics.source.top, metrics.result.top),
        "comparison must align at desktop",
      );
    assert(
      close(metrics.image.width, metrics.canvas.width) &&
        close(metrics.image.height, metrics.canvas.height),
      JSON.stringify(metrics),
    );
    assert(
      Math.abs(
        metrics.canvas.width / metrics.canvas.height - imageWidth / imageHeight,
      ) < 0.03,
      "source ratio must be preserved",
    );
    assert(
      within(metrics.image, metrics.source) &&
        within(metrics.canvas, metrics.result),
      "no crop",
    );
    assert(
      metrics.name.bottom < metrics.source.top && !metrics.pageOverflow,
      "name above pair, no overflow",
    );
  }
  for (const [i, fixture] of aspectFixtures.entries()) {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(url + "?lang=zh-TW");
    await initialInput.setInputFiles({
      name: "compare-" + i + ".png",
      mimeType: "image/png",
      buffer: fixture.image,
    });
    await page.locator(".generation-photo").click();
    await page.getByRole("button", { name: "分割預覽", exact: true }).click();
    await page.locator(".generation-mask canvas:not([hidden])").waitFor();
    for (const width of [1440, 390]) {
      await comparison(width, fixture.width, fixture.height);
      await shot("11-single-comparison-" + i + "-" + width);
      if (i === 0 || width === 390) {
        await inspectImage(
          page,
          page.locator(".photo-stage .media-enlarge-trigger"),
          {
            markers: 1,
            shot: () => shot("11-single-enlarged-" + i + "-" + width),
          },
        );
        await inspectImage(
          page,
          page.locator(".mask-stage .media-enlarge-trigger"),
          {
            mask: true,
            shot: () => shot("11-mask-enlarged-" + i + "-" + width),
          },
        );
      }
    }
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(url + "?lang=zh-TW");
  await multiMode.click();
  await multiInput.setInputFiles(
    aspectFixtures.slice(0, 2).map((f, i) => ({
      name: "compare-" + i + ".png",
      mimeType: "image/png",
      buffer: f.image,
    })),
  );
  await select.nth(1).waitFor();
  for (const [i, f] of aspectFixtures.slice(0, 2).entries()) {
    await page.setViewportSize({ width: 1440, height: 900 });
    await select.nth(i).click();
    await annotate.click();
    await segment.click();
    await page.locator(".generation-mask canvas:not([hidden])").waitFor();
    for (const width of [1440, 390]) {
      await comparison(width, f.width, f.height);
      await shot("12-multi-comparison-" + i + "-" + width);
    }
  }
  assert.deepEqual(errors, []);
  console.log(
    "PASS multi-angle browser: 16-view complete submission and 17 rejection, capability, mixed inputs, independent annotation/masks, BUSY/retry, cancel/stale, duplicate bytes, replace/ordered selection, name and stable ordered multipart retry; no premature job.",
  );
} finally {
  await browser.close();
  await server.close();
}
