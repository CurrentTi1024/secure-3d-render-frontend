import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { deflateSync } from "node:zlib";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright-core";
import { createServer } from "vite";

const server = await createServer({ server: { host: "127.0.0.1", port: 0 } });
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
function png(pixel) {
  const width = 64,
    height = 64,
    header = Buffer.alloc(13),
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
const photos = [
  png((x, y) => 60 + x + y),
  png((x, y) => 160 + x - y),
  png((x, y) => 230 - y),
];
const mask = png((x, y) => (x < 32 && y < 32 ? 255 : 0));
const cap = {
  multiImageGeneration: true,
  multiImageMaxImages: 3,
  multiImageMaxBytes: 100 * 1024 * 1024,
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
let capability = false,
  firstBusy = true,
  holdSegment = false;
let releaseSegment;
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
        actorNt: "fixture",
        isAdmin: false,
        libraryAdmin: false,
        activeTeamId: "team",
        workspaces: [{ teamId: "team", teamName: "Team", role: perms }],
        permissions: perms,
        features: capability ? cap : { multiImageGeneration: false },
      });
    if (path.endsWith("asset/list")) return ok(route, { items: [], total: 0 });
    if (path.endsWith("job/list"))
      return ok(route, {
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
    if (path.endsWith("image/segment")) {
      const data = parts(req),
        byName = Object.fromEntries(data.map((item) => [item.name, item]));
      segmentCalls.push({
        filename: byName.file.filename,
        digest: hash(byName.file.value),
        points: JSON.parse(byName.points.value),
        id: byName.requestId.value.toString(),
      });
      if (firstBusy) {
        firstBusy = false;
        return route.fulfill({
          json: { code: 429, message: "Image2CAD busy.", data: null },
        });
      }
      if (holdSegment) {
        holdSegment = false;
        await new Promise((resolve) => (releaseSegment = resolve));
      }
      return ok(route, {
        width: 64,
        height: 64,
        maskBase64: mask.toString("base64"),
      }).catch(() => {});
    }
    if (path.endsWith("job/create")) {
      jobCalls.push(parts(req));
      if (jobCalls.length === 1)
        return route.fulfill({ status: 503, body: "Temporary network issue" });
      return ok(route, { jobId: "multi-job", attemptNo: 1, phase: "queued" });
    }
    return route.fulfill({ status: 404, body: "Unexpected " + path });
  });
  const url = server.resolvedUrls.local[0] + "generate/image";
  await page.goto(url);
  const initialInput = page.locator(".generation-page input[type=file]");
  assert.equal(await initialInput.getAttribute("multiple"), null);
  capability = true;
  await page.reload();
  await initialInput.waitFor({ state: "attached" });
  assert.equal(await initialInput.getAttribute("multiple"), "");
  await initialInput.setInputFiles([
    file(0),
    { name: "bad.webm", mimeType: "video/webm", buffer: Buffer.from("bad") },
  ]);
  await page
    .getByRole("alert")
    .filter({ hasText: "僅接受 JPG 或 PNG 照片。" })
    .waitFor();
  assert.equal(await page.locator(".multi-image-page").count(), 0);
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
  const annotate = page.getByTestId("multi-photo-annotate");
  const segment = panel.getByRole("button", { name: "分割預覽", exact: true });
  const confirm = page.getByTestId("multi-confirm-mask");
  const submit = panel.locator(".generation-submit");
  const name = panel.locator(".model-name-control input");
  await page
    .getByTestId("multi-photo-add")
    .setInputFiles([file(2), file(2, "fourth.png")]);
  await panel
    .getByRole("alert")
    .filter({ hasText: "照片數量或檔案大小超過限制。" })
    .waitFor();
  assert.equal(await select.count(), 2);

  const markAndConfirm = async () => {
    await annotate.waitFor();
    await annotate.focus();
    await annotate.press("Enter");
    await segment.click();
    await panel.locator(".generation-mask canvas:not([hidden])").waitFor();
    assert.equal(await submit.isEnabled(), false);
    await confirm.click();
  };
  assert.equal(await submit.isEnabled(), false);
  await markAndConfirm();
  assert.equal(segmentCalls.length, 2);
  assert.equal(segmentCalls[0].id, segmentCalls[1].id);
  assert.match(await select.nth(0).innerText(), /已確認/);
  await markAndConfirm();
  await submit.waitFor();
  assert(await submit.isEnabled());
  // Edit a formerly confirmed photo. Its original independent mask becomes stale.
  await select.nth(0).click();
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
  await page
    .getByTestId("multi-photo-add")
    .setInputFiles([file(0, "duplicate.png")]);
  await select.nth(2).click();
  await markAndConfirm();
  await name.fill("Multi fixture");
  await submit.click();
  await panel
    .getByRole("alert")
    .filter({ hasText: "請移除重複照片" })
    .waitFor();
  assert.equal(jobCalls.length, 0);
  await page.getByRole("button", { name: "移除照片", exact: true }).click();
  assert.equal(await select.count(), 2);
  // Replace second photo, preserving first reviewed view.
  await select.nth(1).click();
  await page.getByTestId("multi-photo-replace").setInputFiles(file(2));
  assert.equal(await submit.isEnabled(), false);
  await markAndConfirm();
  assert(await submit.isEnabled());
  // Order in rail is authoritative for both metadata array and repeated files.
  await select.nth(1).click();
  await page.getByRole("button", { name: "向前移動", exact: true }).click();
  assert.match(await select.nth(0).getAttribute("aria-label"), /angle-3\.png/);
  assert.match(await select.nth(1).getAttribute("aria-label"), /angle-1\.png/);
  await name.fill("");
  await submit.click();
  await panel.locator("#multi-name-issue").waitFor();
  assert.equal(jobCalls.length, 0);
  assert(await name.evaluate((el) => el === document.activeElement));
  await name.fill("Multi fixture");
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
    }
    assert(
      await panel.evaluate(
        (el) =>
          el.getBoundingClientRect().right <= innerWidth + 1 &&
          document.documentElement.scrollWidth <= innerWidth + 1,
      ),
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
    .filter({ hasText: /status code 503/ })
    .waitFor();
  assert.equal(jobCalls.length, 1);
  await submit.click();
  await page.waitForURL(/\/tasks$/);
  assert.equal(jobCalls.length, 2);
  for (const call of jobCalls) {
    assert.deepEqual(
      call.map((part) => part.name),
      ["requestId", "name", "sourceType", "selection", "file", "file"],
    );
    assert.equal(call[2].value.toString(), "image");
    const selection = JSON.parse(call[3].value);
    assert.deepEqual(Object.keys(selection), ["views"]);
    assert.deepEqual(
      selection.views.map((view) => view.mediaSha256),
      [hash(photos[2]), hash(photos[0])],
    );
    assert.deepEqual(
      selection.views.map((view) => [view.width, view.height, view.maskBase64]),
      [
        [64, 64, mask.toString("base64")],
        [64, 64, mask.toString("base64")],
      ],
    );
    assert.deepEqual(
      call.slice(4).map((part) => part.filename),
      ["angle-3.png", "angle-1.png"],
    );
    assert.deepEqual(
      call.slice(4).map((part) => hash(part.value)),
      [hash(photos[2]), hash(photos[0])],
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
  assert.deepEqual(errors, []);
  console.log(
    "PASS multi-angle browser: capability, mixed inputs, independent annotation/masks, BUSY/retry, cancel/stale, duplicate bytes, replace/reorder, name and stable ordered multipart retry; no premature job.",
  );
} finally {
  await browser.close();
  await server.close();
}
