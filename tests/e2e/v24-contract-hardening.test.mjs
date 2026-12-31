import {
  fixtureMediaTypes,
  fixtureRuntimeLimits,
  fixtureEditorLimits,
} from "./fixtures/media-policy.mjs";
import { inspectImage, inspectVideo } from "./fixtures/media-enlarge.mjs";
import assert from "node:assert/strict";
import { deflateSync } from "node:zlib";
import { createHash } from "node:crypto";
import { readFileSync, mkdirSync } from "node:fs";
const maskedMp4 = readFileSync(
  new URL("./fixtures/masked-preview.mp4", import.meta.url),
);
import { chromium } from "playwright-core";
import { createServer } from "vite";
import { assertNoNativeDrag } from "./fixtures/no-native-drag.mjs";

const server = await createServer({
  server: {
    host: "127.0.0.1",
    port: 0,
    hmr: false,
    watch: { ignored: ["**/.local/**"] },
  },
});
await server.listen();
const browser = await chromium.launch(
  process.env.WORKSHOP_CHROMIUM
    ? { executablePath: process.env.WORKSHOP_CHROMIUM, headless: true }
    : { channel: "chrome", headless: true },
);
const A = "00000000-0000-4000-8000-000000000001";
const B = "00000000-0000-4000-8000-000000000002";
const frameCount = 18;
const times = Array.from({ length: frameCount }, (_, i) => i * 100000);
let defaultWorkspace = A;
let videoMaxSeconds = 180;
let permittedVideoTypes = fixtureMediaTypes.videoFileTypes;
let accessCalls = 0;
let textCalls = [];
let videos = [];
let segmentCalls = 0;
let propagationCalls = 0;
let videoCreate;
let malformedPropagation;
let videoFiles;
let releaseSubmit;
let waitSubmit = new Promise((resolve) => (releaseSubmit = resolve));
let uploadId = 0;
const segmentBodies = [];
const propagationBodies = [];
const propagationIds = new Map();
let lastPropagationId;
let failPropagationOnce = false;
let expirePreview = false;
let validPreview = false;
let previewCalls = 0;
const idFor = (rid) => {
  if (!propagationIds.has(rid))
    propagationIds.set(
      rid,
      "20000000-0000-4000-8000-" +
        String(propagationIds.size + 1).padStart(12, "0"),
    );
  return propagationIds.get(rid);
};
function checkPrompts(prompts) {
  assert(prompts.length > 0 && prompts.length <= 64);
  assert(
    prompts.every(
      (item, i) =>
        Number.isInteger(item.frameIndex) &&
        item.frameIndex >= 0 &&
        item.frameIndex < frameCount &&
        (i === 0 || item.frameIndex > prompts[i - 1].frameIndex) &&
        item.points.length > 0 &&
        item.points.length <= 64 &&
        item.points.some((point) => point.positive),
    ),
  );
}
let expireNext = false;
let malformedSegment;
// A deliberately slow provider exposes UI races even on a fast workstation.
// Every assertion below waits for the relevant response to be committed by React.
const providerLatencyMs = 250;
const providerDelay = () =>
  new Promise((resolve) => setTimeout(resolve, providerLatencyMs));
const crc32 = (data) => {
  let crc = 0xffffffff;
  for (const value of data) {
    crc ^= value;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const name = Buffer.from(type);
  let h = Buffer.alloc(4),
    c = Buffer.alloc(4);
  h.writeUInt32BE(data.length);
  c.writeUInt32BE(crc32(Buffer.concat([name, data])));
  return Buffer.concat([h, name, data, c]);
};
const header = Buffer.alloc(13);
header.writeUInt32BE(64, 0);
header.writeUInt32BE(64, 4);
header[8] = 8;
header[9] = 0;
const pixels = Buffer.alloc(65 * 64);
for (let y = 8; y < 40; y++) pixels.fill(255, 65 * y + 9, 65 * y + 41);
const mask = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  chunk("IHDR", header),
  chunk("IDAT", deflateSync(pixels)),
  chunk("IEND", Buffer.alloc(0)),
]).toString("base64");
const frame = (i) => ({ frameIndex: i, ptsUs: times[i], maskBase64: mask });
const framePng = (
  i,
  width = 64,
  height = 64,
  grayscale = false,
  gray = 255,
) => {
  const hdr = Buffer.alloc(13);
  hdr.writeUInt32BE(width, 0);
  hdr.writeUInt32BE(height, 4);
  hdr[8] = 8;
  hdr[9] = grayscale ? 0 : 2;
  const stride = 1 + width * (grayscale ? 1 : 3),
    raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    if (grayscale) raw.fill(gray, y * stride + 1, (y + 1) * stride);
    else
      for (let x = 0; x < width; x++) {
        raw[y * stride + 1 + x * 3] = i * 11;
        raw[y * stride + 2 + x * 3] = y;
        raw[y * stride + 3 + x * 3] = x;
      }
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", hdr),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
};
const frameBytes = Array.from({ length: 16 }, (_, i) => framePng(i));
// Native 64×64 RGB baseline JPEG, generated from a solid-color fixture.
frameBytes[0] = Buffer.from(
  "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgMCAgMDAwMEAwMEBQgFBQQEBQoHBwYIDAoMDAsKCwsNDhIQDQ4RDgsLEBYQERMUFRUVDA8XGBYUGBIUFRT/2wBDAQMEBAUEBQkFBQkUDQsNFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBT/wAARCABAAEADASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDn6KKK+XPzoKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooA//Z",
  "base64",
);
const trackedFrame = (i) => ({
  ...frame(i),
  imageContentType: i === 0 ? "image/jpeg" : "image/png",
  imageBase64: frameBytes[i].toString("base64"),
});
const trackedFrames = () =>
  Array.from({ length: 16 }, (_, i) => trackedFrame(i));
const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");

const ok = (r, data) =>
  r.fulfill({ json: { code: 0, message: "Success", data } });
const err = (r, code, message) =>
  r.fulfill({ json: { code, message, data: null } });
const origin = server.resolvedUrls.local[0];
const perms = { canRead: true, canEdit: true, canSubmitRegistration: true };
let lastExpiresAt;
let portraitMode = false;
const vfrTimes = [0, 200000, 300000, 700000, 1200000, 1700000];
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  await page.route("**/api/**", async (r) => {
    const q = r.request();
    const route = new URL(q.url()).pathname;
    assert.equal(q.method(), "POST");
    const headers = await q.allHeaders();
    if (route.endsWith("access/context")) {
      accessCalls++;
      assert.equal(headers["x-expected-team-id"], undefined);
      return ok(r, {
        runtimeLimits: fixtureRuntimeLimits,
        editorLimits: fixtureEditorLimits,
        actorNt: "member",
        mediaLimits: {
          ...fixtureMediaTypes,
          videoFileTypes: permittedVideoTypes,
          interactiveRetryBaseSeconds: 10,
          imageMaxBytes: 10000000,
          videoMaxBytes: 200000000,
          videoMaxSeconds,
        },
        isAdmin: false,
        workspaces: [
          { teamId: defaultWorkspace, teamName: "Team", role: perms },
        ],
        activeTeamId: defaultWorkspace,
        permissions: perms,
        libraryAdmin: false,
      });
    }
    if (route.includes("/video/")) {
      assert.equal(headers["x-api-key"], "test-browser");
      assert.equal(headers.authorization, undefined);
      assert.equal(headers["x-expected-team-id"], undefined);
      if (route.endsWith("upload")) {
        uploadId++;
        lastExpiresAt = new Date(Date.now() + 60 * 60_000).toISOString();
        videos.push(q.postDataBuffer().toString("latin1"));
        if (portraitMode) {
          await providerDelay();
          return ok(r, {
            videoId: "synthetic-portrait-session-" + uploadId,
            width: 72,
            height: 128,
            frameCount: vfrTimes.length,
            framePtsUs: vfrTimes,
            durationUs: 1800000,
            expiresAt: lastExpiresAt,
            frameRateMode: "variable",
          });
        }
        return ok(r, {
          videoId: "synthetic-session-" + String(uploadId).padStart(8, "0"),
          width: 64,
          height: 64,
          frameCount,
          framePtsUs: times,
          durationUs: 1800000,
          expiresAt: lastExpiresAt,
          frameRateMode: "constant",
          averageFps: 10,
          providerVersion: "additional-info",
        });
      }
      const body = q.postDataJSON();
      if (route.endsWith("segment")) {
        segmentCalls++;
        if (portraitMode) {
          segmentBodies.push(body);
          return ok(r, {
            width: 72,
            height: 128,
            mask: {
              frameIndex: body.frameIndex,
              ptsUs: vfrTimes[body.frameIndex],
              maskBase64: framePng(0, 72, 128, true).toString("base64"),
            },
          });
        }
        assert.deepEqual(Object.keys(body).sort(), [
          "frameIndex",
          "prompts",
          "videoId",
        ]);
        checkPrompts(body.prompts);
        assert(
          body.prompts.some((prompt) => prompt.frameIndex === body.frameIndex),
        );
        segmentBodies.push(body);
        await providerDelay();
        if (expireNext) {
          expireNext = false;
          return err(r, 410, "Video session expired.");
        }
        const hit = {
          width: 64,
          height: 64,
          mask: { ...frame(body.frameIndex), diagnostic: "extra-mask-info" },
          diagnostic: "extra-response-info",
        };
        const invalid = malformedSegment;
        malformedSegment = undefined;
        if (invalid === "SCHEMA") hit.mask = { maskBase64: mask };
        if (invalid === "DIMENSIONS") hit.width = 63;
        if (invalid === "FRAME") hit.mask.ptsUs++;
        if (invalid === "MASK") hit.mask.maskBase64 = "not-a-png";
        return ok(r, hit);
      }
      if (route.endsWith("propagate")) {
        propagationCalls++;
        assert.deepEqual(Object.keys(body).sort(), [
          "prompts",
          "requestId",
          "videoId",
        ]);
        checkPrompts(body.prompts);
        propagationBodies.push(body);
        lastPropagationId = idFor(body.requestId);
        await providerDelay();
        if (failPropagationOnce) {
          failPropagationOnce = false;
          propagationCalls--;
          return err(r, 503, "Temporary propagation unavailable.");
        }
        if (propagationCalls === 2)
          return ok(r, {
            propagationId: lastPropagationId,
            frameCount,
            validFrameCount: 15,
            canGenerate: false,
            selected: [],
            reasonCode: "INSUFFICIENT_VALID_FRAMES",
          });
        if (propagationCalls === 3)
          return ok(r, {
            propagationId: lastPropagationId,
            frameCount,
            validFrameCount: 16,
            canGenerate: true,
            selected: Array.from({ length: 16 }, (_, i) =>
              trackedFrame(15 - i),
            ),
          });
        const selected = trackedFrames().map((frame) => ({
          ...frame,
          extraInfo: "ignored",
        }));
        const invalid = malformedPropagation;
        malformedPropagation = undefined;
        if (invalid === "missing") delete selected[0].imageBase64;
        if (invalid === "oversize")
          selected[0].imageBase64 = Buffer.alloc(2 * 1024 * 1024 + 1).toString(
            "base64",
          );
        if (invalid === "dimension")
          selected[1].imageBase64 = framePng(0, 63, 64).toString("base64");
        if (invalid === "duplicate-index") selected[1] = { ...selected[0] };
        if (invalid === "stale-pts") selected[1].ptsUs++;
        if (invalid === "mime") selected[0].imageContentType = "image/png";
        if (invalid === "non-rgb")
          selected[1].imageBase64 = framePng(0, 64, 64, true).toString(
            "base64",
          );
        if (invalid === "mask-gray")
          selected[0].maskBase64 = framePng(0, 64, 64, true, 128).toString(
            "base64",
          );
        if (invalid === "mask-empty")
          selected[0].maskBase64 = framePng(0, 64, 64, true, 0).toString(
            "base64",
          );
        // Identical pictures at distinct PTS are valid for video (a static
        // view may recur); unlike multi-photo mode, do not dedupe by content.
        selected[15].imageBase64 = selected[14].imageBase64;
        return ok(r, {
          propagationId: lastPropagationId,
          frameCount,
          validFrameCount: 16,
          canGenerate: true,
          selected,
        });
      }
      if (route.endsWith("preview")) {
        previewCalls++;
        assert.deepEqual(Object.keys(body).sort(), [
          "propagationId",
          "videoId",
        ]);
        assert.equal(body.propagationId, lastPropagationId);
        await providerDelay();
        if (expirePreview) return err(r, 410, "Video session expired.");
        if (validPreview)
          return r.fulfill({ contentType: "video/mp4", body: maskedMp4 });
        return r.fulfill({
          contentType: "video/mp4",
          body: Buffer.from("not-a-valid-mp4"),
        });
      }
    }
    if (
      route.endsWith("job/text-create") &&
      typeof q.postDataJSON().prompt === "string"
    ) {
      assert.equal(headers["x-expected-team-id"], defaultWorkspace);
      assert.equal(q.postDataJSON().prompt, "## Fixture model");
      return ok(r, { jobId: "text-1", attemptNo: 1, phase: "queued" });
    }
    if (route.endsWith("job/text-create")) {
      assert.equal(headers["x-team-id"], undefined);
      textCalls.push({
        body: q.postDataJSON(),
        expected: headers["x-expected-team-id"],
      });
      if (textCalls.length === 1) {
        await waitSubmit;
        return ok(r, null); // malformed success must keep UI and request identity
      }
      if (headers["x-expected-team-id"] !== defaultWorkspace)
        return err(
          r,
          409,
          "Workspace selection has changed. Refresh the workspace.",
        );
      return ok(
        r,
        q.postDataJSON().messages.at(-1).content === "y"
          ? {
              stage: "passed",
              passed: true,
              feedback: "",
            }
          : { stage: "confirm", passed: false, feedback: "## Fixture model" },
      );
    }
    if (route.endsWith("job/create")) {
      assert.equal(headers["x-expected-team-id"], defaultWorkspace);
      const form = q.postDataBuffer().toString("latin1");
      const match = form.match(
        /name="selection"[^\r\n]*\r\n(?:[^\r\n]+\r\n)*\r\n(\{[^\r\n]+\})/,
      );
      assert(match, "selection multipart");
      if (form.includes('name="name"\r\n\r\nExisting\r\n'))
        return r.fulfill({
          json: {
            code: 409,
            message: "This model name is already in use in the workspace.",
            data: null,
          },
        });
      videoCreate = JSON.parse(match[1]);
      assert.match(form, /name="sourceType"\r\n\r\nvideo\r\n/);
      assert(!form.includes('name="mediaSha256"'));
      const boundary = headers["content-type"].split("boundary=")[1];
      videoFiles = form
        .split("--" + boundary)
        .filter((part) => part.includes('name="file"'))
        .map((part, index) => {
          const split = part.indexOf("\r\n\r\n");
          const meta = part.slice(0, split);
          assert.match(
            meta,
            index === 0
              ? /Content-Type: image\/jpeg/i
              : /Content-Type: image\/png/i,
          );
          assert(!meta.includes(".mp4"));
          return Buffer.from(part.slice(split + 4, -2), "latin1");
        });
      return ok(r, { jobId: "video-1", attemptNo: 1, phase: "queued" });
    }
    if (route.endsWith("job/list"))
      return ok(r, {
        items: [],
        total: 0,
        summary: {
          uploading: 0,
          upload_failed: 0,
          queued: 0,
          running: 0,
          pending_review: 0,
          failed: 0,
          saved: 0,
          discarded: 0,
        },
      });
    if (route.endsWith("asset/list"))
      return ok(r, { items: [], total: 0, categories: [], vendors: [] });
    return r.fulfill({ status: 404 });
  });
  await page.goto(origin + "generate/text");
  const name = page.locator(".model-name-control input");
  const prompt = page.locator(".generation-panel textarea");
  const submit = page.locator(".generation-panel button.generation-submit");
  await name.fill("Fixture");
  await prompt.fill("A fixture plate");
  await submit.click();
  await page.waitForFunction(
    () => document.querySelector("[data-phase=checking]") !== null,
  );
  await page.waitForTimeout(150);
  assert.equal(textCalls.length, 1);
  assert.equal(textCalls[0].expected, A);
  // Sidebar click during an active submission cannot abandon the request or its id.
  await page.locator(".rail-links button").first().click();
  assert.match(page.url(), /generate\/text$/);
  releaseSubmit();
  await page.waitForFunction(
    () => document.querySelector("[data-testid=prompt-retry]") !== null,
  );
  assert.match(page.url(), /generate\/text$/);
  // Server default changed while page remained open. No new scope silently substituted.
  defaultWorkspace = B;
  await page.getByTestId("prompt-retry").click();
  await page.waitForFunction(
    () => document.querySelector(".model-name-control input")?.value === "",
  );
  assert.equal(textCalls.length, 2);
  assert.equal(textCalls[1].expected, A);
  assert.equal(textCalls[0].body.requestId, textCalls[1].body.requestId);
  await name.fill("New");
  await prompt.fill("Another fixture");
  await submit.click();
  await page.getByTestId("prompt-confirm").click();
  await page.waitForURL(/\/tasks$/);
  assert.equal(textCalls[2].expected, B);
  assert.notEqual(textCalls[2].body.requestId, textCalls[1].body.requestId);
  assert(accessCalls >= 2);

  videoMaxSeconds = 1;
  await page.goto(origin + "generate/image");
  const encoded = maskedMp4; // Valid local finite-duration test MP4.
  await page.getByTestId("media-mode-video").click();
  permittedVideoTypes = [fixtureMediaTypes.videoFileTypes[1]];
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.waitForFunction(
    () =>
      document
        .querySelector(".generation-page input[type=file]")
        ?.getAttribute("accept") === "video/webm,.webm",
  );
  await page.locator(".generation-page input[type=file]").setInputFiles({
    name: "not-allowed.mp4",
    mimeType: "video/mp4",
    buffer: maskedMp4,
  });
  await page
    .getByRole("alert")
    .filter({ hasText: "目前支援的檔案格式" })
    .waitFor();
  assert.equal(await page.getByTestId("source-video").count(), 0);
  permittedVideoTypes = fixtureMediaTypes.videoFileTypes;
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.waitForFunction(() =>
    document
      .querySelector(".generation-page input[type=file]")
      ?.getAttribute("accept")
      ?.includes("video/mp4"),
  );

  await page.locator(".generation-page input[type=file]").setInputFiles({
    name: "synthetic.mp4",
    mimeType: "video/mp4",
    buffer: Buffer.from(encoded),
  });
  await name.fill("VideoFixture");
  const prepare = () =>
    page.getByRole("button", { name: "重新讀取影片", exact: true });
  await page.getByRole("alert").filter({ hasText: "影片超過 1 秒" }).waitFor();
  assert.equal(await prepare().count(), 0);
  assert.equal(uploadId, 0);
  videoMaxSeconds = 2;
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  // Once the live limit allows this video, upload begins automatically.
  await page.getByTestId("video-draft-expiry").waitFor({ timeout: 15000 });
  const expiry = page.getByTestId("video-draft-expiry");
  const expiryShot = async (state) => {
    const visual = await expiry.evaluate((el) => {
      const style = getComputedStyle(el);
      const lum = (css) => {
        const rgb = css
          .match(/[\d.]+/g)
          .slice(0, 3)
          .map((v) => Number(v) / 255)
          .map((v) =>
            v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4,
          );
        return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
      };
      const fg = lum(style.color),
        bg = lum(style.backgroundColor);
      const rect = el.getBoundingClientRect();
      return {
        contrast: (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05),
        right: rect.right,
        width: innerWidth,
        scroll: el.scrollWidth,
        client: el.clientWidth,
      };
    });
    assert(
      visual.contrast >= 4.5,
      `Video expiry ${state} contrast ${visual.contrast}`,
    );
    assert(
      visual.right <= visual.width + 1 && visual.scroll <= visual.client + 1,
      `Video expiry ${state} overflow`,
    );
    const dir = process.env.WORKSHOP_VIDEO_CAPTURE_DIR;
    if (!dir) return;
    mkdirSync(dir, { recursive: true });
    await expiry.screenshot({ path: `${dir}/video-expiry-${state}.png` });
  };
  await page
    .locator('[data-testid="video-draft-expiry"][data-state="active"]')
    .waitFor();
  assert.match(await expiry.innerText(), /暫存剩餘 60 分鐘/);
  await expiryShot("active");
  await page.clock.setFixedTime(
    new Date(Date.parse(lastExpiresAt) - 4 * 60_000),
  );
  await page
    .locator('[data-testid="video-draft-expiry"][data-state="warning"]')
    .waitFor();
  await expiryShot("warning");
  await page.clock.setFixedTime(new Date());
  await page
    .locator('[data-testid="video-draft-expiry"][data-state="active"]')
    .waitFor();
  await page.getByTestId("video-play-pause").click();
  await page.waitForTimeout(150);
  await page.getByTestId("video-play-pause").click();
  await page.locator('[data-markable="true"]').waitFor();
  const markerStage = page.locator(".generation-video-photo");
  assert.equal(
    await page.getByTestId("source-video").getAttribute("draggable"),
    "false",
  );
  await assertNoNativeDrag(page, markerStage);
  for (let i = 0; i < 5; i++)
    await markerStage.click({ position: { x: 20 + i * 3, y: 20 + i * 3 } });
  assert(
    (await markerStage.locator("i").count()) >= 5,
    "paused-video rapid markers must land",
  );
  await page.getByRole("button", { name: "清空標記", exact: true }).click();
  await markerStage.click({ position: { x: 20, y: 20 } });
  await page.getByTestId("point-undo").click();
  assert.equal(await markerStage.locator("i").count(), 0);
  await page.getByTestId("point-redo").click();
  assert.equal(await markerStage.locator("i").count(), 1);
  await page.getByRole("button", { name: "橡皮擦", exact: true }).click();
  await markerStage.click({ position: { x: 20, y: 20 } });
  assert.equal(await markerStage.locator("i").count(), 0);
  await page.getByRole("button", { name: "＋ 保留", exact: true }).click();
  await markerStage.click();
  const segment = page.getByRole("button", { name: "分割預覽", exact: true });
  const track = page.getByRole("button", { name: "追蹤影片", exact: true });
  const confirm = page.locator(".generation-panel button.generation-submit");
  const waitIdle = () =>
    page
      .locator(".generation-page fieldset:enabled")
      .waitFor({ timeout: 10_000 });
  const waitConfirm = () =>
    page
      .locator(".generation-panel button.generation-submit:enabled")
      .waitFor({ timeout: 10_000 });
  const generationAlert = page.locator(".generation-panel [role=alert]");
  async function waitForRejectedTracking() {
    // A visible button (or a disabled fieldset during HTTP) is not proof that
    // React has consumed and rejected a malformed response.
    await generationAlert.waitFor();
    await waitIdle();
    assert.equal(await confirm.isEnabled(), false);
  }
  await segment.click();
  await waitIdle();
  await page.locator(".generation-mask canvas:not([hidden])").waitFor();
  const videoComparison = await page.evaluate(() => {
    const source = document
      .querySelector(".photo-stage")
      .getBoundingClientRect();
    const result = document
      .querySelector(".mask-stage")
      .getBoundingClientRect();
    const image = document
      .querySelector(".generation-photo video")
      .getBoundingClientRect();
    const canvas = document
      .querySelector(".generation-mask canvas")
      .getBoundingClientRect();
    return {
      matches:
        Math.abs(source.width - result.width) <= 1 &&
        Math.abs(source.height - result.height) <= 1 &&
        Math.abs(source.top - result.top) <= 1 &&
        Math.abs(image.width - canvas.width) <= 1 &&
        Math.abs(image.height - canvas.height) <= 1,
      visibleMask:
        document
          .querySelector(".generation-mask canvas")
          .getContext("2d")
          .getImageData(20, 20, 1, 1).data[1] > 160,
    };
  });
  assert(videoComparison.matches && videoComparison.visibleMask);
  const inspectShot = async (name) => {
    if (process.env.WORKSHOP_VIDEO_CAPTURE_DIR)
      await page.screenshot({
        path: process.env.WORKSHOP_VIDEO_CAPTURE_DIR + "/" + name + ".png",
        animations: "disabled",
      });
  };
  await inspectVideo(
    page,
    page.locator(".photo-stage .media-enlarge-trigger"),
    page.getByTestId("source-video"),
    () => inspectShot("source-video-enlarged"),
  );
  assert.equal(await markerStage.locator("i").count(), 1);
  await inspectImage(page, page.locator(".mask-stage .media-enlarge-trigger"), {
    mask: true,
    shot: () => inspectShot("video-mask-enlarged"),
  });

  await assertNoNativeDrag(
    page,
    page.locator(".generation-mask canvas:not([hidden])"),
  );
  if (process.env.WORKSHOP_VIDEO_CAPTURE_DIR)
    await page.screenshot({
      path:
        process.env.WORKSHOP_VIDEO_CAPTURE_DIR +
        "/video-segment-comparison.png",
      animations: "disabled",
      fullPage: true,
    });
  assert.equal(await confirm.isEnabled(), false);
  failPropagationOnce = true;
  await track.click();
  await generationAlert.waitFor();
  await waitIdle();
  assert.equal(await confirm.isEnabled(), false);
  await track.click();
  await page.locator(".generation-preview-error").waitFor();
  await waitIdle();
  assert.equal(await confirm.isEnabled(), false);
  validPreview = true;
  await page
    .locator(".generation-preview-error")
    .getByRole("button", { name: "重試" })
    .click();
  await waitConfirm(); // only enabled after a real MP4 is decoded by the browser
  const maskedVideo = page.getByTestId("masked-propagation-video");
  assert.equal(await maskedVideo.getAttribute("draggable"), "false");
  assert.equal(await maskedVideo.evaluate((el) => el.videoWidth), 64);
  await maskedVideo.evaluate(async (video) => {
    await video.play();
    await new Promise((resolve) => setTimeout(resolve, 300));
    video.pause();
  });
  assert((await maskedVideo.evaluate((video) => video.currentTime)) > 0);
  assert.equal(await confirm.isEnabled(), true);
  const toastDismiss = page.getByRole("button", { name: "關閉", exact: true });
  if (await toastDismiss.isVisible()) await toastDismiss.click();
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    if (width === 390) {
      const collapse = page.getByRole("button", {
        name: "收起選單",
        exact: true,
      });
      if (await collapse.isVisible()) await collapse.click();
    }
    const layout = await page.evaluate(() => {
      const labels = [...document.querySelectorAll(".video-frame-status span")];
      const marked = labels.find((label) =>
        label.textContent.includes("已標記"),
      );
      const rect = marked.getBoundingClientRect();
      const controls = marked
        .closest(".video-frame-status")
        .getBoundingClientRect();
      const color = getComputedStyle(marked).color;
      const background = getComputedStyle(
        marked.closest(".generation-panel"),
      ).backgroundColor;
      return {
        marked: marked.textContent.trim(),
        fits:
          rect.left >= controls.left - 1 &&
          rect.right <= controls.right + 1 &&
          document.documentElement.scrollWidth <= innerWidth + 1,
        color,
        background,
      };
    });
    assert.equal(layout.marked, "已標記 1/64 個影格");
    assert(layout.fits, "Annotated count fits its panel and viewport");
    function luminance(rgb) {
      const values = rgb
        .match(/\d+/gu)
        .slice(0, 3)
        .map(Number)
        .map((c) => {
          const channel = c / 255;
          return channel <= 0.04045
            ? channel / 12.92
            : ((channel + 0.055) / 1.055) ** 2.4;
        });
      return values[0] * 0.2126 + values[1] * 0.7152 + values[2] * 0.0722;
    }
    const foreground = luminance(layout.color),
      background = luminance(layout.background);
    assert(
      (Math.max(foreground, background) + 0.05) /
        (Math.min(foreground, background) + 0.05) >=
        4.5,
      "Annotated count contrast",
    );
    await inspectVideo(
      page,
      page.locator(".masked-video-review .media-enlarge-trigger"),
      maskedVideo,
      () => inspectShot("mask-propagation-enlarged-" + width),
    );
    assert.equal(await confirm.isEnabled(), true);
    const reviewLayout = await maskedVideo.evaluate((el) => {
      const video = el.getBoundingClientRect();
      const parent = el.closest(".masked-video-review");
      const caption = parent.querySelector("p").getBoundingClientRect();
      const bounds = parent.getBoundingClientRect();
      return {
        gap: caption.top - video.bottom,
        height: bounds.height,
        width: bounds.width,
        page: innerWidth,
      };
    });
    assert(
      reviewLayout.gap >= 0 && reviewLayout.gap <= 24,
      "Video caption must stay close to the player: " +
        JSON.stringify(reviewLayout),
    );
    assert(
      reviewLayout.height < 360 && reviewLayout.width <= reviewLayout.page,
      "Preview must not stretch to page height",
    );
    if (process.env.WORKSHOP_VIDEO_CAPTURE_DIR)
      await page.screenshot({
        path:
          process.env.WORKSHOP_VIDEO_CAPTURE_DIR + "/video-" + width + ".png",
        animations: "disabled",
        fullPage: true,
      });
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  const expand = page.getByRole("button", { name: "展開選單", exact: true });
  if (await expand.isVisible()) await expand.click();
  assert.deepEqual(propagationBodies[0], propagationBodies[1]);
  assert.equal(propagationBodies[1].requestId, propagationBodies[0].requestId);
  assert.equal(await maskedVideo.count(), 1);
  assert.equal(await maskedVideo.getAttribute("controls"), "");
  const firstFrame = segmentBodies[0].frameIndex;
  // Add a second keyframe without resetting the first provider prompt.
  await page.getByTestId("source-video").evaluate(async (video) => {
    await video.play();
    await new Promise((resolve) => setTimeout(resolve, 950));
    video.pause();
  });
  await page.locator('[data-markable="true"]').waitFor();
  await page.locator(".generation-photo").click();
  await segment.click();
  assert.equal(await confirm.isEnabled(), false); // immediately invalidate before response
  await waitIdle(); // previous successful selection must remain invalidated
  assert.equal(await confirm.isEnabled(), false);
  assert.notEqual(segmentBodies[1].frameIndex, firstFrame);
  assert.equal(segmentBodies[1].prompts.length, 2);
  assert.deepEqual(
    segmentBodies[1].prompts.find((item) => item.frameIndex === firstFrame),
    segmentBodies[0].prompts[0],
  );
  await track.click();
  await page
    .getByText("有效影格不足 16 張。請使用較長且清晰的影片。", { exact: true })
    .waitFor();
  await waitIdle();
  await page.getByTestId("masked-propagation-video").waitFor();
  await page.waitForFunction(
    () =>
      document.querySelector('[data-testid="masked-propagation-video"]')
        .readyState >= 2,
  );
  assert.equal(await confirm.isEnabled(), false);
  await page.locator(".generation-photo").click({ position: { x: 12, y: 12 } });
  await segment.click();
  await waitIdle();
  assert.equal(await confirm.isEnabled(), false);
  await track.click(); // malformed descending selected
  await waitForRejectedTracking();
  for (const problem of [
    "missing",
    "oversize",
    "dimension",
    "duplicate-index",
    "stale-pts",
    "mime",
    "non-rgb",
    "mask-gray",
    "mask-empty",
  ]) {
    const previewsBefore = previewCalls;
    malformedPropagation = problem;
    await track.click();
    await waitForRejectedTracking();
    assert.equal(
      previewCalls,
      previewsBefore,
      `must not preview invalid frame set: ${problem}`,
    );
    assert.equal(videoCreate, undefined);
  }
  await page.getByRole("button", { name: "清空標記", exact: true }).click();
  await page.locator(".generation-photo").click({ position: { x: 20, y: 20 } });
  await segment.click();
  await waitIdle();
  assert.equal(await confirm.isEnabled(), false);
  await track.click();
  await waitConfirm();
  assert.equal(await confirm.isEnabled(), true);
  // The native decoded preview and frozen durable selection do not need a
  // live inference pod or additional provider calls to submit a formal job.
  await name.fill("");
  await confirm.click();
  await page.getByText("請填寫模型名稱。", { exact: true }).waitFor();
  assert.equal(videoCreate, undefined);
  assert(await name.evaluate((el) => el === document.activeElement));
  await name.fill("Existing");
  await confirm.click();
  await page
    .getByText("此名稱已存在，請輸入其他名稱。", { exact: true })
    .waitFor();
  assert.equal(videoCreate, undefined);
  await page.getByTestId("masked-propagation-video").waitFor();
  await name.fill("VideoFixture");
  expirePreview = true;
  await page.clock.setFixedTime(new Date(Date.parse(lastExpiresAt) + 1000));
  await page
    .locator('[data-testid="video-draft-expiry"][data-state="ready"]')
    .waitFor();
  assert.match(await expiry.innerText(), /已取得完整結果/);
  await expiryShot("ready");
  assert(await confirm.isEnabled());
  const lastPreviewCalls = previewCalls;
  await confirm.click();
  await page.waitForURL(/\/tasks$/);
  assert.equal(previewCalls, lastPreviewCalls);
  assert.equal(videoCreate.propagationId, lastPropagationId);
  assert.deepEqual(Object.keys(videoCreate).sort(), [
    "frameCount",
    "height",
    "propagationId",
    "views",
    "width",
  ]);
  assert.equal(propagationBodies[2].prompts.length, 2);
  assert.equal(propagationBodies.at(-1).prompts.length, 2);
  assert.equal(
    propagationBodies
      .at(-1)
      .prompts.find((item) => item.frameIndex !== firstFrame).points.length,
    1,
  );
  assert.notEqual(
    propagationBodies[1].requestId,
    propagationBodies[2].requestId,
  );
  assert.notEqual(
    propagationBodies[2].requestId,
    propagationBodies[3].requestId,
  );
  assert.notEqual(
    propagationBodies[3].requestId,
    propagationBodies.at(-1).requestId,
  );
  assert.equal(videoCreate.views.length, 16);
  assert.equal(videoFiles.length, 16);
  const expectedBytes = [...frameBytes.slice(0, 15), frameBytes[14]];
  for (let i = 0; i < 16; i++) {
    const view = videoCreate.views[i];
    assert.deepEqual(Object.keys(view).sort(), [
      "frameIndex",
      "maskBase64",
      "mediaSha256",
      "ptsUs",
    ]);
    assert.deepEqual(view, { ...frame(i), mediaSha256: sha(expectedBytes[i]) });
    assert.deepEqual(videoFiles[i], expectedBytes[i]);
  }
  assert.equal(segmentCalls, 4);
  await page.clock.setFixedTime(new Date());
  // An expired provider session must leave the original local video available
  // for a fresh upload instead of trapping the user in a pending mask state.
  await page.goto(origin + "generate/image");
  await page.getByTestId("media-mode-video").click();
  await page.locator(".generation-page input[type=file]").setInputFiles({
    name: "synthetic.mp4",
    mimeType: "video/mp4",
    buffer: Buffer.from(encoded),
  });
  await page.getByTestId("video-draft-expiry").waitFor();
  await page.getByTestId("source-video").evaluate(async (v) => {
    await v.play();
    await new Promise((r) => setTimeout(r, 150));
    v.pause();
  });
  await page.locator('[data-markable="true"]').waitFor();
  await page.locator(".generation-photo").click();
  expireNext = true;
  await segment.click();
  await prepare().waitFor();
  await waitIdle();
  await prepare().click();
  // Upload deliberately runs in the background without disabling the
  // fieldset. Its observable readiness is the new provider draft, not idle UI.
  await page
    .locator('[data-testid="video-draft-expiry"][data-state="active"]')
    .waitFor();
  await waitIdle();
  assert.equal(videos.length, 3);
  const uploadKey = (body) =>
    body.match(/name="requestId"\r\n\r\n([^\r\n]+)/)?.[1];
  assert(uploadKey(videos[1]) && uploadKey(videos[2]));
  assert.notEqual(uploadKey(videos[1]), uploadKey(videos[2]));
  await page.clock.setFixedTime(new Date(Date.parse(lastExpiresAt) + 1000));
  await page
    .locator('[data-testid="video-draft-expiry"][data-state="expired"]')
    .waitFor();
  assert.equal(await confirm.isEnabled(), false);
  await expiryShot("expired");
  await page
    .getByRole("button", { name: "重新載入原影片", exact: true })
    .click();
  await page.clock.setFixedTime(new Date());
  // Expired source reload starts a new upload automatically, with a new ID.

  await page
    .locator('[data-testid="video-draft-expiry"][data-state="active"]')
    .waitFor();
  assert.equal(videos.length, 4);
  assert.notEqual(uploadKey(videos[2]), uploadKey(videos[3]));
  await page.getByTestId("source-video").evaluate(async (v) => {
    await v.play();
    await new Promise((r) => setTimeout(r, 150));
    v.pause();
  });
  await page.locator('[data-markable="true"]').waitFor();
  await page.locator(".generation-photo").click();
  for (const mode of ["SCHEMA", "DIMENSIONS", "FRAME", "MASK"]) {
    malformedSegment = mode;
    const previous = segmentCalls;
    await segment.click();
    await generationAlert
      .filter({ hasText: "VIDEO_SEGMENT_RESPONSE_" + mode })
      .waitFor();
    await waitIdle();
    assert.equal(segmentCalls, previous + 1);
    assert(await track.isDisabled());
    assert(await confirm.isDisabled());
  }
  await segment.click();
  await page.locator(".generation-mask canvas:not([hidden])").waitFor();
  await waitIdle();
  assert(await track.isEnabled());
  // A genuine portrait H.264 fixture with irregular presentation timestamps
  // exercises seek, direct marking, per-frame history and exact PTS mapping.
  portraitMode = true;
  const portrait = readFileSync(
    new URL("./fixtures/portrait-vfr.mp4", import.meta.url),
  );
  await page.locator(".generation-page input[type=file]").setInputFiles({
    name: "portrait-vfr.mp4",
    mimeType: "application/octet-stream",
    buffer: portrait,
  });
  await page.getByTestId("video-draft-expiry").waitFor();
  const player = page.getByTestId("source-video");
  await page.getByTestId("video-play-pause").waitFor();
  await page
    .getByTestId("current-video-frame")
    .filter({ hasText: "1/6" })
    .waitFor();
  const timeline = page.getByTestId("video-timeline");
  // Use the actual slider and choose an unambiguous position inside the
  // intended PTS interval. Avoid a decoder-dependent mid-point tie.
  await timeline.fill("0.71");
  await page
    .getByTestId("current-video-frame")
    .filter({ hasText: "4/6" })
    .waitFor();
  await page
    .locator(".generation-video-photo")
    .click({ position: { x: 30, y: 50 } });
  assert.equal(await page.locator(".generation-video-photo i").count(), 1);
  await timeline.fill("0.21");
  await page
    .getByTestId("current-video-frame")
    .filter({ hasText: "2/6" })
    .waitFor();
  assert.equal(await page.locator(".generation-video-photo i").count(), 0);
  // Reproduce late DOM seek events after the new compositor sample is
  // already observed. The old handler erased lastPTS and remained stuck
  // until playback because no subsequent frame callback was guaranteed.
  await player.evaluate((el) => {
    el.dispatchEvent(new Event("seeking"));
    el.dispatchEvent(new Event("seeked"));
  });
  await page
    .getByTestId("current-video-frame")
    .filter({ hasText: "2/6" })
    .waitFor();
  // Real slider movement within the same displayed sample must not require a
  // redundant compositor frame; some Chromium versions don't emit one.
  await timeline.fill("0.22");
  await page
    .getByTestId("current-video-frame")
    .filter({ hasText: "2/6" })
    .waitFor();
  await page.locator(".generation-video-photo").click();
  await timeline.fill("0.71");
  await page
    .getByTestId("current-video-frame")
    .filter({ hasText: "4/6" })
    .waitFor();
  assert.equal(await page.locator(".generation-video-photo i").count(), 1);
  await segment.click();
  await page.locator(".generation-mask canvas:not([hidden])").waitFor();
  assert.equal(segmentBodies.at(-1).frameIndex, 3);
  assert.deepEqual(
    segmentBodies.at(-1).prompts.map((p) => p.frameIndex),
    [1, 3],
  );
  const dimensions = await page.evaluate(() => {
    const a = document
      .querySelector(".generation-video-photo")
      .getBoundingClientRect();
    const b = document
      .querySelector(".generation-mask canvas")
      .getBoundingClientRect();
    return {
      source: a.width / a.height,
      mask: b.width / b.height,
      same:
        Math.abs(a.height - b.height) < 1 && Math.abs(a.width - b.width) < 1,
    };
  });
  assert(dimensions.same && Math.abs(dimensions.source - 72 / 128) < 0.01);
  // Preserve the original CI failure case: .25 is a decoder-dependent
  // midpoint. Independently observe the compositor sample and verify that
  // the displayed marker frame AND outgoing segment frame use that PTS.
  await player.evaluate((el) => {
    window.__acceptancePresentation = undefined;
    el.requestVideoFrameCallback((_, meta) => {
      window.__acceptancePresentation = meta.mediaTime;
    });
  });
  await timeline.fill("0.25");
  await page.waitForFunction(() =>
    Number.isFinite(window.__acceptancePresentation),
  );
  const actualPTS = await page.evaluate(() => window.__acceptancePresentation);
  const actualFrame = vfrTimes.findIndex(
    (pts) => Math.abs(pts - Math.round(actualPTS * 1_000_000)) <= 1,
  );
  assert(
    actualFrame === 1 || actualFrame === 2,
    `Unexpected midpoint presentation: ${actualPTS}`,
  );
  await page
    .getByTestId("current-video-frame")
    .filter({ hasText: `${actualFrame + 1}/6` })
    .waitFor();
  const beforeMidpoint = await page
    .locator(".generation-video-photo i")
    .count();
  await page
    .locator(".generation-video-photo")
    .click({ position: { x: 50, y: 70 } });
  assert.equal(
    await page.locator(".generation-video-photo i").count(),
    beforeMidpoint + 1,
  );
  await segment.click();
  await page.locator(".generation-mask canvas:not([hidden])").waitFor();
  assert.equal(segmentBodies.at(-1).frameIndex, actualFrame);
  assert(
    segmentBodies
      .at(-1)
      .prompts.some(
        (p) =>
          p.frameIndex === actualFrame &&
          p.points.length === beforeMidpoint + 1,
      ),
  );
  console.log(
    `Midpoint seek .25: compositor PTS ${actualPTS}; UI and outbound frame ${actualFrame + 1}/6 match.`,
  );
  if (process.env.WORKSHOP_VIDEO_CAPTURE_DIR) {
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({
      path: process.env.WORKSHOP_VIDEO_CAPTURE_DIR + "/video-portrait-vfr.png",
      animations: "disabled",
      fullPage: true,
    });
  }
  console.log(
    "PASS: implicit workspace assertion/refresh, malformed receipt, in-flight navigation, same requestId retry; real Chromium video immutable prompt snapshots, same-request retry, stale selection invalidation, reason feedback, ordering, cursor validation, correct saved selection.",
  );
} finally {
  await browser.close();
  await server.close();
}
