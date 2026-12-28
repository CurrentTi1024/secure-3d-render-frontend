import assert from "node:assert/strict";
import { deflateSync } from "node:zlib";
import { readFileSync } from "node:fs";
const maskedMp4 = readFileSync(
  new URL("./fixtures/masked-preview.mp4", import.meta.url),
);
import { chromium } from "playwright-core";
import { createServer } from "vite";

const server = await createServer({ server: { host: "127.0.0.1", port: 0 } });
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
let accessCalls = 0;
let textCalls = [];
let videos = [];
let segmentCalls = 0;
let propagationCalls = 0;
let videoCreate;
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
const pixels = Buffer.alloc(65 * 64, 255);
for (let y = 0; y < 64; y++) pixels[65 * y] = 0;
const mask = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  chunk("IHDR", header),
  chunk("IDAT", deflateSync(pixels)),
  chunk("IEND", Buffer.alloc(0)),
]).toString("base64");
const frame = (i) => ({ frameIndex: i, ptsUs: times[i], maskBase64: mask });
const ok = (r, data) =>
  r.fulfill({ json: { code: 0, message: "Success", data } });
const err = (r, code, message) =>
  r.fulfill({ json: { code, message, data: null } });
const origin = server.resolvedUrls.local[0];
const perms = { canRead: true, canEdit: true, canSubmitRegistration: true };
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
        actorNt: "member",
        mediaLimits: {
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
        videos.push(q.postDataBuffer().toString("latin1"));
        return ok(r, {
          videoId: "synthetic-session-" + String(uploadId).padStart(8, "0"),
          width: 64,
          height: 64,
          frameCount,
          framePtsUs: times,
          durationUs: 1800000,
          expiresAt: "2027-01-01T00:00:00Z",
          frameRateMode: "constant",
          averageFps: 10,
        });
      }
      const body = q.postDataJSON();
      if (route.endsWith("segment")) {
        segmentCalls++;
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
        return ok(r, {
          width: 64,
          height: 64,
          mask: frame(body.frameIndex),
        });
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
            selected: Array.from({ length: 16 }, (_, i) => frame(15 - i)),
          });
        return ok(r, {
          propagationId: lastPropagationId,
          frameCount,
          validFrameCount: 16,
          canGenerate: true,
          selected: Array.from({ length: 16 }, (_, i) => frame(i)),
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
  await page.locator(".generation-page input[type=file]").setInputFiles({
    name: "synthetic.mp4",
    mimeType: "video/mp4",
    buffer: Buffer.from(encoded),
  });
  await name.fill("VideoFixture");
  const prepare = () =>
    page.getByRole("button", { name: "準備影片", exact: true });
  await page.getByRole("alert").filter({ hasText: "影片超過 1 秒" }).waitFor();
  assert(await prepare().isDisabled());
  assert.equal(uploadId, 0);
  videoMaxSeconds = 2;
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await prepare().click({ trial: true, timeout: 15000 });
  await prepare().click();
  await page.locator("video").evaluate(async (v) => {
    await v.play();
    await new Promise((r) => setTimeout(r, 150));
    v.pause();
  });
  await page.getByRole("button", { name: "截取當前幀", exact: true }).click();
  await page.locator(".generation-photo").click();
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
      const labels = [
        ...document.querySelectorAll(".generation-video-controls span"),
      ];
      const marked = labels.find((label) =>
        label.textContent.includes("已標記"),
      );
      const rect = marked.getBoundingClientRect();
      const controls = marked
        .closest(".generation-video-controls")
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
  await page
    .getByRole("button", { name: "選擇其他影片幀", exact: true })
    .click();
  await page.locator("video").evaluate(async (video) => {
    await video.play();
    await new Promise((resolve) => setTimeout(resolve, 950));
    video.pause();
  });
  await page.getByRole("button", { name: "截取當前幀", exact: true }).click();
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
  const lastPreviewCalls = previewCalls;
  await confirm.click();
  await page.waitForURL(/\/tasks$/);
  assert.equal(previewCalls, lastPreviewCalls);
  assert.equal(videoCreate.propagationId, lastPropagationId);
  assert.deepEqual(Object.keys(videoCreate).sort(), [
    "frameCount",
    "height",
    "masks",
    "propagationId",
    "width",
  ]);
  assert.equal(propagationBodies[2].prompts.length, 2);
  assert.equal(propagationBodies[4].prompts.length, 2);
  assert.equal(
    propagationBodies[4].prompts.find((item) => item.frameIndex !== firstFrame)
      .points.length,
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
    propagationBodies[4].requestId,
  );
  assert.equal(videoCreate.masks.length, 16);
  assert.equal(segmentCalls, 4);
  // An expired provider session must leave the original local video available
  // for a fresh upload instead of trapping the user in a pending mask state.
  await page.goto(origin + "generate/image");
  await page.getByTestId("media-mode-video").click();
  await page.locator(".generation-page input[type=file]").setInputFiles({
    name: "synthetic.mp4",
    mimeType: "video/mp4",
    buffer: Buffer.from(encoded),
  });
  await prepare().click();
  await page.locator("video").evaluate(async (v) => {
    await v.play();
    await new Promise((r) => setTimeout(r, 150));
    v.pause();
  });
  await page.getByRole("button", { name: "截取當前幀", exact: true }).click();
  await page.locator(".generation-photo").click();
  expireNext = true;
  await segment.click();
  await prepare().waitFor();
  await waitIdle();
  await prepare().click();
  await waitIdle();
  assert.equal(videos.length, 3);
  const uploadKey = (body) =>
    body.match(/name="requestId"\r\n\r\n([^\r\n]+)/)?.[1];
  assert(uploadKey(videos[1]) && uploadKey(videos[2]));
  assert.notEqual(uploadKey(videos[1]), uploadKey(videos[2]));
  console.log(
    "PASS: implicit workspace assertion/refresh, malformed receipt, in-flight navigation, same requestId retry; real Chromium video immutable prompt snapshots, same-request retry, stale selection invalidation, reason feedback, ordering, cursor validation, correct saved selection.",
  );
} finally {
  await browser.close();
  await server.close();
}
