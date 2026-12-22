import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { createServer } from "vite";
process.env.VITE_WORKSHOP_STAGE_LIBRARY_ADMIN_UI = "1";
const server = await createServer({
  mode: "queue-stage",
  server: { port: 0, host: "127.0.0.1" },
});
await server.listen();
const browser = await chromium.launch({
  executablePath: process.env.WORKSHOP_CHROMIUM || undefined,
  headless: true,
});
try {
  const page = await browser.newPage();
  await page.addInitScript(() => {
    window.previewTracker = { created: [], revoked: [] };
    const create = URL.createObjectURL;
    const revoke = URL.revokeObjectURL;
    URL.createObjectURL = (blob) => {
      const url = create(blob);
      window.previewTracker.created.push(url);
      return url;
    };
    URL.revokeObjectURL = (url) => {
      window.previewTracker.revoked.push(url);
      revoke(url);
    };
  });
  const previewCalls = [];
  let previewError = false;
  let blockPreview = false;
  let unblockPreview;
  const previewWait = new Promise((resolve) => {
    unblockPreview = resolve;
  });
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aCd0AAAAASUVORK5CYII=",
    "base64",
  );
  const catalog = [];
  let posted,
    created,
    published = false,
    admin = true;
  const vendor = {
    id: "8c7b86a2-caef-4270-b868-b08d002f6bae",
    display_name: "Maker",
    slug: "maker",
  };
  const other = {
    id: "55fd80bc-07bc-43ba-9a27-48d2ee1db359",
    display_name: "Other Maker",
    slug: "other-maker",
  };
  const arm = {
    id: "37403218-1265-402c-8308-e3467efba869",
    display_name: "機械臂",
    slug: "arm",
  };
  const tool = {
    id: "a4bb287f-9e98-4ab4-a07f-a8ef3845491a",
    display_name: "治具",
    slug: "tool",
  };
  const assetId = "3081ceda-30b0-407f-a27c-ad93c7bce59e";
  await page.route("**/api/**", (route) => {
    const req = route.request();
    const json = (data, code = 0, message = "") =>
      route.fulfill({ json: { code, message, data } });
    assert.equal(req.method(), "POST");
    assert.equal(req.headers()["x-workshop"], "1");
    const path = new URL(req.url()).pathname;
    if (path === "/api/robot-library/v1/preview") {
      const body = req.postDataJSON();
      assert.equal(body.assetId, assetId);
      previewCalls.push(body.view);
      if (previewError) return json(null, 404, "Render view not found.");
      if (blockPreview)
        return previewWait
          .then(() => route.fulfill({ contentType: "image/png", body: png }))
          .catch(() => {});
      return route.fulfill({ contentType: "image/png", body: png });
    }
    if (path === "/api/robot-library/v1/list") {
      const body = req.postDataJSON();
      catalog.push(body);
      return json({
        items: [
          {
            id: assetId,
            model_name: published ? "Draft Arm" : "Bench Arm",
            format: "urdf",
            reference_url: "https://example.org/robot",
            vendor,
            category: arm,
          },
        ],
        next_after: null,
        vendors: body.category_id === arm.id ? [vendor] : [vendor, other],
        categories: body.vendor_ids.includes(other.id) ? [tool] : [arm, tool],
      });
    }
    if (path === "/api/common-config/v1/list") {
      const body = req.postDataJSON();
      if (body.include_hidden && !admin) return route.fulfill({ status: 403 });
      const options = body.group.endsWith(".vendor") ? [vendor] : [arm];
      return json({
        items: options.filter((option) =>
          option.display_name
            .toLowerCase()
            .includes((body.query ?? "").toLowerCase()),
        ),
        next_offset: null,
      });
    }
    if (path === "/api/common-config/v1/create") {
      created = req.postDataJSON();
      return json({ id: arm.id });
    }
    if (path.endsWith("/upload")) {
      posted = req.postDataBuffer().toString();
      assert.match(
        req.headers()["content-type"],
        /^multipart\/form-data; boundary=/u,
      );
      return json({ id: assetId, status: "draft", ready: true });
    }
    if (path.endsWith("/publish")) {
      assert.deepEqual(req.postDataJSON(), { id: assetId });
      published = true;
      return json({ id: assetId, status: "published", ready: true });
    }
    return route.fulfill({ status: 500 });
  });
  const root = server.resolvedUrls.local[0];
  await page.goto(root + "library");
  await page.getByText("Bench Arm", { exact: true }).waitFor();
  const viewButton = page.getByRole("button", { name: "檢視", exact: true });
  await viewButton.click();
  const dialog = page.getByRole("dialog", { name: "Bench Arm" });
  await dialog.waitFor();
  await page.waitForFunction(
    () =>
      [...document.querySelectorAll("dialog img")].filter(
        (img) => img.complete && img.naturalWidth > 0,
      ).length === 6,
  );
  assert.deepEqual(
    new Set(previewCalls),
    new Set(["front", "back", "left", "right", "top", "bottom"]),
  );
  const ratio = await dialog.evaluate(
    (el) => el.getBoundingClientRect().width / window.innerWidth,
  );
  assert(Math.abs(ratio - 0.8) < 0.02);
  await dialog.getByRole("button", { name: "放大正面", exact: true }).click();
  assert.equal(
    await dialog.getByRole("button", { name: "顯示全部六視角" }).count(),
    0,
  );
  assert.equal(await dialog.locator(".six-gallery-focused button").count(), 6);
  await dialog
    .locator(".six-gallery-focused")
    .dispatchEvent("wheel", { deltaY: 90, cancelable: true });
  await dialog
    .getByRole("button", { name: "目前視角：背面", exact: true })
    .waitFor();
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "detached" });
  assert(await viewButton.evaluate((node) => node === document.activeElement));
  const tracker = await page.evaluate(() => window.previewTracker);
  assert.equal(tracker.revoked.length, 6);
  assert.deepEqual(new Set(tracker.created), new Set(tracker.revoked));
  previewError = true;
  await viewButton.click();
  await dialog.getByText("Render view not found.").waitFor();
  assert.equal(await dialog.locator("img").count(), 0);
  await page.keyboard.press("Escape");
  previewError = false;
  blockPreview = true;
  const before = previewCalls.length;
  await Promise.all([
    page.waitForRequest("**/api/robot-library/v1/preview"),
    viewButton.click(),
  ]);
  await page.keyboard.press("Escape");
  unblockPreview();
  assert(previewCalls.length - before <= 2);
  await dialog.waitFor({ state: "detached" });

  assert.equal(
    await page
      .locator('a[href="https://example.org/robot"]')
      .getAttribute("rel"),
    "noopener noreferrer",
  );
  await Promise.all([
    page.waitForResponse(
      (response) =>
        response.url().includes("/api/robot-library/v1/list") &&
        response.request().postDataJSON().vendor_ids.includes(other.id),
    ),
    page.getByRole("button", { name: "Other Maker", exact: true }).click(),
  ]);
  await page.getByRole("radio", { name: "機械臂", exact: true }).click();
  await page.waitForFunction(
    () =>
      ![...document.querySelectorAll("button")].some(
        (el) => el.innerText === "Other Maker",
      ),
  );
  assert.equal(catalog.at(-1).category_id, arm.id);
  assert.deepEqual(catalog.at(-1).vendor_ids, []);
  await page.getByRole("button", { name: "匯入模型", exact: true }).click();
  await page.getByRole("heading", { name: "上傳標準模型" }).waitFor();
  await page.getByLabel("模型名稱").fill("Draft Arm");
  await page.getByRole("combobox").nth(0).fill("Mak");
  await page.getByRole("option", { name: "Maker", exact: true }).click();
  await page.getByRole("combobox").nth(1).fill("New fixture");
  await Promise.all([
    page.waitForResponse("**/api/common-config/v1/create"),
    page.getByRole("button", { name: /New fixture/ }).click(),
  ]);
  assert.deepEqual(created, {
    group: "robot_library.category",
    key: "new-fixture",
    display_name: "New fixture",
  });
  await page.locator('input[type="url"]').fill("https://example.org/arm");
  await page.locator('input[type="file"]').setInputFiles({
    name: "fixture.7z",
    mimeType: "application/x-7z-compressed",
    buffer: Buffer.from("browser fixture payload; not a real archive"),
  });
  await page.getByRole("button", { name: "上傳標準模型", exact: true }).click();
  await page.getByText("尚未公開", { exact: true }).waitFor();
  assert(!published);
  assert.match(posted, /name="request_id"\r\n\r\n[a-f0-9]{32}/u);
  for (const pair of [
    ["vendor_id", vendor.id],
    ["category_id", arm.id],
    ["model_name", "Draft Arm"],
    ["reference_url", "https://example.org/arm"],
  ])
    assert(posted.includes('name="' + pair[0] + '"\r\n\r\n' + pair[1]));
  assert.match(posted, /name="model"; filename="fixture\.7z"/u);
  await page.getByRole("button", { name: "公開", exact: true }).click();
  await page.getByText("Draft Arm", { exact: true }).waitFor();
  admin = false;
  await page.goto(root + "library/upload");
  await page.getByText("Request failed with status code 403").waitFor();
  assert.equal(await page.locator('input[type="file"]').count(), 0);
  console.log(
    "Robot Library stage preview, linked facets, UUID taxonomy, draft/upload/publish and denial passed",
  );
} finally {
  await browser.close();
  await server.close();
}
