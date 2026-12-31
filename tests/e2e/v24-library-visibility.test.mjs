import {
  fixtureRuntimeLimits,
  fixtureEditorLimits,
} from "./fixtures/media-policy.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { createServer } from "vite";
import { framePng } from "./fixtures/render-frame.mjs";
const server = await createServer({ server: { host: "127.0.0.1", port: 0 } });
await server.listen();
const browser = await chromium.launch(
  process.env.WORKSHOP_CHROMIUM
    ? { executablePath: process.env.WORKSHOP_CHROMIUM, headless: true }
    : { channel: "chrome", headless: true },
);
const calls = [],
  errors = [];
const date = "2026-12-24T00:00:00Z";
const vendor = { id: "vendor1", slug: "maker", displayName: "Maker" };
const category = { id: "category1", slug: "arm", displayName: "Arm" };
const models = [
  { id: "public-arm", name: "Public arm", visible: true, revision: 1 },
  { id: "private-arm", name: "Private arm", visible: false, revision: 0 },
];
let admin = true,
  failVisibility = true,
  attempts = 0;
const assemble = (m, priv) => ({
  id: m.id,
  name: m.name,
  revision: m.revision,
  source: "library",
  kind: "single",
  format: "glb",
  vendorId: vendor.id,
  categoryId: category.id,
  locked: true,
  editable: false,
  calibrated: true,
  createdAt: date,
  updatedAt: date,
  dimensionsMm: [10, 20, 30],
  availableViews: ["front", "back", "left", "right", "top", "bottom", "iso"],
  ...(priv
    ? { visible: m.visible, status: m.visible ? "published" : "unlisted" }
    : {}),
});
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 960 },
  });
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/api/**", async (route) => {
    const req = route.request(),
      path = new URL(req.url()).pathname;
    assert.equal(req.method(), "POST");
    assert.equal(req.headers().authorization, undefined);
    const multipart = path.endsWith("library/upload");
    const body = multipart
      ? req.postDataBuffer().toString("latin1")
      : req.postDataJSON();
    calls.push({ path, body });
    const ok = (data) =>
      route.fulfill({ json: { code: 0, message: "Success", data } });
    const err = (code, message) =>
      route.fulfill({ json: { code, message, data: null } });
    if (path.endsWith("access/context"))
      return ok({
        runtimeLimits: fixtureRuntimeLimits,
        editorLimits: fixtureEditorLimits,
        actorNt: "fixture",
        isAdmin: admin,
        libraryAdmin: admin,
        activeTeamId: "team",
        workspaces: [
          {
            teamId: "team",
            teamName: "Team",
            role: {
              canRead: true,
              canEdit: true,
              canSubmitRegistration: !admin,
            },
          },
        ],
        permissions: {
          canRead: true,
          canEdit: true,
          canSubmitRegistration: !admin,
        },
      });
    if (path.endsWith("asset/list")) {
      if (body.includeUnlisted && !admin) return err(403, "Forbidden");
      const list = models.filter((m) => body.includeUnlisted || m.visible);
      return ok({
        items: list.map((m) => assemble(m, body.includeUnlisted)),
        total: list.length,
        page: body.page,
        pageSize: body.pageSize,
        vendors: [vendor],
        vendorFacets: [vendor],
        categories: [category],
        resourceLinks: [
          {
            id: "link-1",
            key: "new-maker",
            label: "Configured maker",
            url: "https://example.com/catalog",
          },
          {
            id: "link-2",
            key: "unsafe",
            label: "Unsafe",
            url: "javascript:alert(1)",
          },
        ],
      });
    }
    if (path.endsWith("asset/detail")) {
      const m = models.find((m) => m.id === body.assetId);
      if (!m || (!m.visible && !body.includeUnlisted))
        return err(404, "Not found");
      if (body.includeUnlisted && !admin) return err(403, "Forbidden");
      assert.equal(body.source, "library");
      return ok({
        ...assemble(m, body.includeUnlisted),
        controls: [],
        links: [],
        jointPreset: {},
      });
    }
    if (path.endsWith("asset/preview")) {
      const m = models.find((m) => m.id === body.assetId);
      if (!m || (!m.visible && !body.includeUnlisted))
        return err(404, "Not found");
      if (body.includeUnlisted && !admin) return err(403, "Forbidden");
      assert.equal(body.expectedRevision, m.revision);
      assert.equal(body.source, "library");
      return route.fulfill({
        contentType: "image/png",
        body: Buffer.from(framePng, "base64"),
      });
    }
    if (path.endsWith("library/visibility")) {
      assert(admin);
      if (failVisibility) {
        failVisibility = false;
        return route.fulfill({
          status: 503,
          json: { code: 503, message: "Busy", data: null },
        });
      }
      const m = models.find((m) => m.id === body.assetId);
      assert.equal(m.revision, body.expectedRevision);
      m.visible = body.visible;
      m.revision++;
      return ok({
        id: m.id,
        revision: m.revision,
        visible: m.visible,
        status: m.visible ? "published" : "unlisted",
        ready: true,
      });
    }
    if (path.endsWith("config/query"))
      return ok({
        items: body.group === "vendor" ? [vendor] : [category],
        total: 1,
      });
    if (path.endsWith("library/upload")) {
      assert(admin);
      assert.match(body, /name="mediaSha256"\r\n\r\n[0-9a-f]{64}/);
      assert.match(body, /name="name"\r\n\r\nNew arm/);
      attempts++;
      if (attempts === 1)
        return route.fulfill({
          status: 503,
          json: {
            code: 503,
            message: "Rendering capacity is busy.",
            data: null,
          },
        });
      if (attempts === 2) return route.abort("failed");
      if (attempts === 3)
        return err(409, "This upload is already in progress.");
      if (attempts === 4)
        return err(409, "This upload failed; start a new upload.");
      models.push({
        id: "new-arm",
        name: "New arm",
        visible: false,
        revision: 0,
      });
      return ok({
        id: "new-arm",
        revision: 0,
        status: "unlisted",
        ready: true,
      });
    }
    return err(404, "Unexpected " + path);
  });
  const origin = server.resolvedUrls.local[0];
  await page.goto(origin + "library?lang=en-US");
  const filter = page.getByRole("checkbox", {
    name: "Include unpublished models",
  });
  await filter.waitFor();
  await page.getByText("Public arm", { exact: true }).waitFor();
  assert.equal(await page.getByText("Private arm", { exact: true }).count(), 0);
  assert(!calls.some((c) => c.body?.includeUnlisted));
  const publicCard = page
    .locator(".library-result-list li")
    .filter({ hasText: "Public arm" });
  assert.equal(
    await page.getByRole("button", { name: "Download", exact: true }).count(),
    0,
  );
  assert.equal(
    await page
      .getByRole("link", { name: "Configured maker" })
      .getAttribute("href"),
    "https://example.com/catalog",
  );
  assert.equal(await page.getByRole("link", { name: "Unsafe" }).count(), 0);
  assert(
    await page.getByRole("link", { name: "Configured maker" }).isVisible(),
  );
  assert(
    await page.locator(".library-reference-directory").evaluate((el) => {
      const parent = el.parentElement.getBoundingClientRect();
      const rect = el.getBoundingClientRect();
      return (
        Math.abs(parent.width - rect.width) <= 2 &&
        !el.closest(".library-browse-footer")
      );
    }),
  );

  if (process.env.WORKSHOP_LIBRARY_CAPTURE_DIR)
    await page.screenshot({
      path:
        process.env.WORKSHOP_LIBRARY_CAPTURE_DIR +
        "/admin-library-links-expanded.png",
      animations: "disabled",
      fullPage: true,
    });
  if (process.env.WORKSHOP_LIBRARY_CAPTURE_DIR)
    await page.screenshot({
      path: process.env.WORKSHOP_LIBRARY_CAPTURE_DIR + "/admin-library.png",
      animations: "disabled",
      fullPage: true,
    });
  assert(
    calls.some(
      (c) =>
        c.path.endsWith("asset/preview") &&
        c.body.thumbnail === true &&
        c.body.view === "iso",
    ),
  );

  await filter.check();
  const privateCard = page
    .locator(".library-result-list li")
    .filter({ hasText: "Private arm" });
  await privateCard.waitFor();
  await privateCard.getByText("Not published yet", { exact: true }).waitFor();
  await privateCard.locator(".protected-thumbnail img").waitFor();
  // Explicitly authorized hidden-model thumbnail and detail/full view.
  await privateCard.getByRole("button", { name: "View", exact: true }).click();
  const preview = page.getByRole("dialog", { name: "Private arm" });
  await preview.waitFor();
  await preview.locator("img").last().waitFor();
  assert.equal(await preview.locator("img").count(), 7);
  assert(
    calls.some(
      (c) =>
        c.path.endsWith("asset/detail") &&
        c.body.assetId === "private-arm" &&
        c.body.includeUnlisted === true,
    ),
  );
  assert(
    calls.some(
      (c) =>
        c.path.endsWith("asset/preview") &&
        c.body.assetId === "private-arm" &&
        c.body.thumbnail === true &&
        c.body.includeUnlisted === true,
    ),
  );
  assert.equal(
    calls.filter(
      (c) =>
        c.path.endsWith("asset/preview") &&
        c.body.assetId === "private-arm" &&
        !c.body.thumbnail &&
        c.body.includeUnlisted === true,
    ).length,
    7,
  );
  await page.keyboard.press("Escape");
  await privateCard
    .getByRole("button", { name: "Publish", exact: true })
    .click();
  let dialog = page.getByRole("dialog", { name: "Publish" });
  await dialog.getByRole("button", { name: "Publish", exact: true }).click();
  await dialog.getByRole("button", { name: "Publish", exact: true }).click();
  await dialog.waitFor({ state: "detached" });
  await privateCard.getByText("Published", { exact: true }).waitFor();
  const visibilityCalls = calls.filter((c) =>
    c.path.endsWith("library/visibility"),
  );
  assert.equal(visibilityCalls.length, 2);
  assert.equal(
    visibilityCalls[0].body.requestId,
    visibilityCalls[1].body.requestId,
  );
  assert.equal(visibilityCalls[1].body.expectedRevision, 0);
  await privateCard
    .getByRole("button", { name: "Unpublish", exact: true })
    .click();
  dialog = page.getByRole("dialog", { name: "Unpublish" });
  await dialog.getByRole("button", { name: "Unpublish", exact: true }).click();
  await dialog.waitFor({ state: "detached" });
  await privateCard.getByText("Not published yet", { exact: true }).waitFor();
  assert.equal(
    calls.filter((c) => c.path.endsWith("library/visibility")).at(-1).body
      .expectedRevision,
    1,
  );
  await filter.uncheck();
  await privateCard.waitFor({ state: "detached" });
  await filter.check();
  await privateCard.waitFor();
  await privateCard.getByRole("button", { name: "View", exact: true }).click();
  await preview.waitFor();
  // Role loss while privileged view is open: remove modal/card/filter and don't leak old facets.
  admin = false;
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await preview.waitFor({ state: "detached" });
  await filter.waitFor({ state: "detached" });
  await privateCard.waitFor({ state: "detached" });
  await page.getByText("Public arm", { exact: true }).waitFor();
  assert.equal(
    await publicCard
      .getByRole("button", { name: "Download", exact: true })
      .count(),
    0,
  );
  assert.equal(await publicCard.getByTestId("library-delete").count(), 0);
  assert(
    await page.getByRole("link", { name: "Configured maker" }).isVisible(),
  );
  if (process.env.WORKSHOP_LIBRARY_CAPTURE_DIR)
    await page.screenshot({
      path: process.env.WORKSHOP_LIBRARY_CAPTURE_DIR + "/member-library.png",
      animations: "disabled",
      fullPage: true,
    });
  const ordinaryCallsStart = calls.length;
  await page.getByTestId("vendor-facet-trigger").click();
  await page
    .locator(".library-facet-picker-vendor")
    .getByRole("button", { name: "Maker", exact: true })
    .click();
  await page.keyboard.press("Escape");
  await page.getByText("Public arm", { exact: true }).waitFor();
  assert(!calls.slice(ordinaryCallsStart).some((c) => c.body?.includeUnlisted));
  // Reacts to role recovery without inventing admin identity.
  admin = true;
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await filter.waitFor();
  await page.locator(".stage-catalog-heading > button").click();
  await page.locator(".library-admin-form").waitFor();
  const form = page.locator(".library-admin-form");
  await form.locator("input").first().fill("New arm");
  await form.getByRole("combobox").nth(0).fill("Mak");
  await form.getByRole("option", { name: "Maker", exact: true }).click();
  await form.getByRole("combobox").nth(1).fill("Ar");
  await form.getByRole("option", { name: "Arm", exact: true }).click();
  await form.locator('input[type="file"]').setInputFiles({
    name: "sample.glb",
    mimeType: "model/gltf-binary",
    buffer: Buffer.from("glTFfixture"),
  });
  const uploadButton = form.locator("button[type=submit]");
  for (const message of [
    "Request failed with status code 503",
    "Network Error",
    "This upload is already in progress.",
    "This upload failed; start a new upload.",
  ]) {
    await uploadButton.click();
    await form
      .locator(".model-import-error")
      .filter({ hasText: message })
      .waitFor();
    assert.equal(await form.locator("input").first().inputValue(), "New arm");
  }
  await uploadButton.click();
  await page.getByText("Not published yet", { exact: true }).waitFor();
  const draftPanel = page.locator(".workspace-panel").filter({
    has: page.getByText("Not published yet", { exact: true }),
  });
  await draftPanel.waitFor();
  if (process.env.WORKSHOP_DRAFT_SCREENSHOT)
    await page.screenshot({ path: process.env.WORKSHOP_DRAFT_SCREENSHOT });
  const draftGeometry = await draftPanel.evaluate((panel) => {
    const bounds = panel.getBoundingClientRect();
    const heading = panel.querySelector("h2").getBoundingClientRect();
    const actions = panel
      .querySelector(".stage-visibility-confirm")
      .getBoundingClientRect();
    return { height: bounds.height, actionGap: actions.top - heading.bottom };
  });
  assert(
    draftGeometry.height < 400,
    `Draft panel unexpectedly tall: ${draftGeometry.height}`,
  );
  assert(
    draftGeometry.actionGap >= 12,
    `Draft actions must follow heading: ${draftGeometry.actionGap}`,
  );
  await page.setViewportSize({ width: 390, height: 844 });
  const narrowGeometry = await draftPanel.evaluate((panel) => ({
    panel: panel.getBoundingClientRect().width,
    content: panel.scrollWidth,
    page: document.documentElement.scrollWidth,
    viewport: innerWidth,
  }));
  assert(
    narrowGeometry.content <= narrowGeometry.panel + 1,
    "Draft must not clip its actions on mobile",
  );
  assert(
    narrowGeometry.page <= narrowGeometry.viewport + 1,
    "Draft must not overflow the page on mobile",
  );
  await page.setViewportSize({ width: 1440, height: 960 });
  const uploads = calls.filter((c) => c.path.endsWith("library/upload"));
  assert.equal(uploads.length, 5);
  const uploadId = (s) => s.match(/name="requestId"\r\n\r\n([^\r]+)/)[1];
  const uploadIds = uploads.map((c) => uploadId(c.body));
  assert.equal(new Set(uploadIds.slice(0, 4)).size, 1);
  assert.notEqual(uploadIds[0], uploadIds[4]);
  assert.equal(models.filter((m) => m.id === "new-arm").length, 1);
  await page.getByRole("button", { name: "View", exact: true }).click();
  const created = page.getByRole("dialog", { name: "New arm" });
  await created.waitFor();
  await created.locator("img").last().waitFor();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await page.waitForURL(/\/library\?lang=en-US$/);
  await page.getByText("New arm", { exact: true }).waitFor();
  assert.equal(errors.length, 0);
  assert(!calls.some((c) => /registration|signup/i.test(c.path)));
  console.log(
    "PASS Stage4: actual Chromium privileged scope, seven views, publication CAS + idempotent retries and post-upload inspection, role loss/gain and ordinary isolation.",
  );
} finally {
  await browser.close();
  await server.close();
}
