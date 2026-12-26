import assert from "node:assert/strict";
import { basename } from "node:path";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { chromium } from "playwright-core";

// Only an explicit, disposable gateway fixture. Never use real company tokens.
assert.equal(process.env.WORKSHOP_COMPOSE_FIXTURE, "1");
const origin = new URL(process.env.WORKSHOP_E2E_ORIGIN);
assert.equal(origin.protocol, "http:");
assert.match(origin.hostname, /^192\.168\.|^10\.|^172\.(1[6-9]|2\d|3[01])\./u);
assert.equal(origin.pathname, "/");
const token = process.env.WORKSHOP_FIXTURE_TOKEN;
assert(typeof token === "string" && token.length >= 32);
const archive = process.env.WORKSHOP_VENDOR_ARCHIVE;
assert(archive && /\.(zip|7z)$/iu.test(archive));
const filename = basename(archive);
const raw = await readFile(archive);
assert(raw.length <= 32 * 1024 * 1024);
const unique =
  process.env.WORKSHOP_VENDOR_EXISTING_NAME ||
  `Vendor-${Date.now()}-${filename.replace(/\.[^.]+$/u, "")}`;
const browser = await chromium.launch({
  ...(process.env.WORKSHOP_CHROMIUM
    ? { executablePath: process.env.WORKSHOP_CHROMIUM }
    : { channel: "chrome" }),
  headless: true,
  args: ["--no-proxy-server"],
});
const timeout = 90000;
const calls = [],
  errors = [],
  leaked = [];
const status = (p, endpoint, predicate = () => true) =>
  p.waitForResponse(
    (r) => {
      if (!r.url().endsWith(`/api/v1/${endpoint}`)) return false;
      try {
        return predicate(r.request().postDataJSON());
      } catch {
        return predicate();
      }
    },
    { timeout },
  );
async function success(r) {
  const val = await r.json();
  assert.equal(r.status(), 200);
  assert.equal(val.code, 0, val.message);
  return val.data;
}
async function gallery(page, name, hq = false) {
  const dialog = page.getByRole("dialog", { name, exact: true });
  await dialog.waitFor({ timeout });
  await page.waitForFunction(
    () =>
      [...document.querySelectorAll(".asset-six-modal img")].filter(
        (i) => i.complete && i.naturalWidth > 0,
      ).length === 7,
    undefined,
    { timeout },
  );
  const checks = await dialog.locator("img").evaluateAll((images) =>
    images.map((img) => {
      const c = document.createElement("canvas");
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      const ctx = c.getContext("2d");
      ctx.drawImage(img, 0, 0);
      const data = ctx.getImageData(0, 0, c.width, c.height).data;
      let opaque = 0,
        partial = 0;
      for (let i = 3; i < data.length; i += 4) {
        if (data[i] > 0) opaque++;
        if (data[i] > 0 && data[i] < 255) partial++;
      }
      return {
        width: c.width,
        height: c.height,
        opaque,
        partial,
        data: c.toDataURL(),
      };
    }),
  );
  assert.equal(checks.length, 7);
  assert(
    checks.every(
      (x) =>
        x.opaque > 100 &&
        (hq
          ? x.width === 768 && x.height === 540
          : x.width > 0 && x.height > 0),
    ),
  );
  assert(
    new Set(
      checks.map((x) => createHash("sha256").update(x.data).digest("hex")),
    ).size >= 3,
    "vendor seven views should include distinct actual renderings",
  );
  if (hq)
    assert(
      checks.some((x) => x.partial > 100),
      "HQ PNG should have antialiased edges",
    );
  if (process.env.WORKSHOP_VENDOR_SCREENSHOT)
    await page.screenshot({ path: process.env.WORKSHOP_VENDOR_SCREENSHOT });
  const views = checks.map(({ data, ...x }) => x);
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "detached" });
  return views;
}
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 960 },
  });
  await page.route("**/api/**", async (route) =>
    route.continue({
      headers: {
        ...(await route.request().allHeaders()),
        authorization: "Bearer " + token,
      },
    }),
  );
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => {
    const u = new URL(r.url());
    if (u.pathname.startsWith("/api/"))
      calls.push({
        path: u.pathname,
        method: r.method(),
        auth: r.headers().authorization === undefined,
      });
  });
  page.on("response", (r) => {
    if (
      /model\/|application\/(octet-stream|zip)/iu.test(
        r.headers()["content-type"] || "",
      )
    )
      leaked.push(r.url());
  });
  const access = status(page, "access/context");
  await page.goto(new URL("/models?lang=en-US", origin).href);
  const actor = await success(await access);
  assert.equal(actor.isAdmin, false);
  assert(actor.activeWorkspaceId);
  let imported;
  if (process.env.WORKSHOP_VENDOR_EXISTING_NAME) {
    const listed = status(
      page,
      "asset/list",
      (b) => b?.keyword === "SINGLE-" + unique,
    );
    await page.locator(".stage-catalog-search input").fill("SINGLE-" + unique);
    await page.locator(".stage-catalog-search button[type=submit]").click();
    const list = await success(await listed);
    assert.equal(list.total, 1);
    imported = list.items[0];
  } else {
    await page
      .getByRole("button", { name: "Import model", exact: true })
      .click();
    const form = page.locator(".model-import-modal");
    await form.locator('input[type="file"]').setInputFiles({
      name: filename,
      mimeType: /\.zip$/iu.test(filename)
        ? "application/zip"
        : "application/x-7z-compressed",
      buffer: raw,
    });
    await form.locator(".model-name-control input").fill(unique);
    const importedResponse = status(page, "asset/import");
    await form.locator("form button[type=submit]").click();
    imported = await success(await importedResponse);
  }
  console.log("PASS real vendor asset", imported.id);
  const card = page
    .locator(".library-result-list li")
    .filter({ hasText: "SINGLE-" + unique });
  await card.waitFor({ timeout });
  await card.getByRole("button", { name: "View", exact: true }).click();
  const views = await gallery(page, "SINGLE-" + unique);
  console.log("PASS seven native views", JSON.stringify(views));
  await page.goto(new URL("/editor/new?lang=en-US", origin).href);
  const source = page
    .locator(".stage-left details button")
    .filter({ hasText: "SINGLE-" + unique })
    .first();
  await source.click({ timeout: 30000 });
  console.log("PASS source selected");
  const pop = page.locator(".stage-source-preview");
  await pop.locator("img").waitFor({ timeout });
  assert.equal(
    await pop.locator(".stage-source-preview-views button").count(),
    7,
  );
  const frame = status(page, "editor/frame", (b) =>
    b?.scene?.instances?.some((i) => i.assetId === imported.id),
  );
  await pop.locator(".stage-source-add").click();
  const neutral = await success(await frame);
  console.log("PASS native frame", neutral.renderedTriangles);
  await page
    .locator('.stage-assembly-canvas img[data-frame-bitmap="composite"]')
    .waitFor({ timeout });
  assert(!neutral.approximate, "vendor fixture should fit exact scene budget");
  const slider = page.getByRole("slider").first();
  await slider.waitFor({ timeout });
  const joint = await slider.getAttribute("aria-label");
  const start = Number(await slider.inputValue());
  const min = Number(await slider.getAttribute("min"));
  const max = Number(await slider.getAttribute("max"));
  assert(joint && max > min);
  console.log("PASS joint exists", joint, start, min, max);
  // End/Home may be geometrically equivalent 2π poses: assert transmitted native
  // limits, then move to an interior value for distinct-raster verification.
  for (const [key, expected] of [
    ["Home", min],
    ["End", max],
  ]) {
    const endpoint = status(page, "editor/frame", (b) =>
      b?.scene?.instances?.some(
        (i) => i.assetId === imported.id && i.joints?.[joint] === expected,
      ),
    );
    await slider.focus();
    await slider.press(key);
    await success(await endpoint);
    await page
      .locator(".stage-assembly-canvas[aria-busy=false]")
      .waitFor({ timeout });
    console.log("PASS exact native joint endpoint", key, expected);
  }
  const target = "ArrowLeft";
  const moved = status(page, "editor/frame", (b) =>
    b?.scene?.instances?.some(
      (i) =>
        i.assetId === imported.id &&
        i.joints?.[joint] > min &&
        i.joints?.[joint] < max &&
        Math.abs(i.joints[joint] - start) > 1e-5,
    ),
  );
  await slider.focus();
  await slider.press(target);
  console.log("joint key pressed");
  const movedResponse = await moved,
    articulated = await success(movedResponse);
  assert.notEqual(
    articulated.imageBase64,
    neutral.imageBase64,
    "articulation must change real rendered frame",
  );
  const persisted = movedResponse
    .request()
    .postDataJSON()
    .scene.instances.find((i) => i.assetId === imported.id).joints[joint];
  await page
    .locator(".stage-assembly-canvas[aria-busy=false]")
    .waitFor({ timeout });
  await page.locator(".stage-editor-footer input").fill(unique + "-scene");
  const saving = status(page, "editor/save");
  await page.locator(".stage-editor-footer button.primary").click({ timeout });
  const saved = await success(await saving);
  await page.waitForURL(/\/models\/assemblies/, { timeout });
  const assembly = page
    .locator(".library-result-list li")
    .filter({ hasText: "ASSEMBLY-" + unique + "-scene" });
  await assembly.waitFor({ timeout });
  const opening = status(page, "editor/open");
  await assembly.getByRole("button", { name: "Edit", exact: true }).click();
  const reopened = await success(await opening);
  assert.equal(reopened.asset.id, saved.id);
  const pinned = reopened.scene.instances.find(
    (i) => i.assetId === imported.id,
  );
  assert(pinned?.pin);
  assert.equal(pinned.joints[joint], persisted);
  assert.deepEqual(errors, []);
  assert.deepEqual(leaked, []);
  assert(calls.every((c) => c.method === "POST" && c.auth));
  console.log(
    JSON.stringify(
      {
        archive: filename,
        bytes: raw.length,
        views,
        joint,
        start,
        persisted,
        renderTriangles: articulated.renderedTriangles,
        pinned: true,
        apiCalls: calls.length,
        fixture: "member synthetic identity; actual PG/MinIO/VTK",
      },
      null,
      2,
    ),
  );
} catch (error) {
  console.error(
    "Vendor acceptance failed",
    await browser
      .contexts()[0]
      ?.pages()[0]
      ?.evaluate(() => ({
        url: location.pathname,
        text: document.body.innerText.slice(-1800),
        sliders: [...document.querySelectorAll("input[type=range]")].map(
          (x) => [x.getAttribute("aria-label"), x.value],
        ),
        busy: document
          .querySelector(".stage-assembly-canvas")
          ?.getAttribute("aria-busy"),
      }))
      .catch(() => null),
  );
  throw error;
} finally {
  await browser.close();
}
