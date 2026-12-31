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
let frozen = false,
  failEdit = true,
  duplicate = true,
  lostDelete = true;
const accepted = new Map();
let holdContext = false,
  releaseContext;
let admin = true,
  failVisibility = true,
  failUpload = true;
const assemble = (m, priv) => ({
  id: m.id,
  name: m.name,
  revision: m.revision,
  source: "library",
  kind: "single",
  format: "glb",
  vendorId: m.vendorId ?? vendor.id,
  categoryId: m.categoryId ?? category.id,
  referenceUrl: m.referenceUrl ?? null,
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
    if (path.endsWith("access/context")) {
      // Selected-scope authority is the source of truth; a redundant implicit
      // context request would not represent this workspace and fails the test.
      assert.equal(req.headers()["x-team-id"], "team");
      if (holdContext) {
        holdContext = false;
        await new Promise((resolve) => (releaseContext = resolve));
      }
      return ok({
        runtimeLimits: fixtureRuntimeLimits,
        editorLimits: fixtureEditorLimits,
        actorNt: "fixture",
        isAdmin: admin,
        libraryAdmin: admin,
        readOnly: frozen && !admin,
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
    }
    if (path.endsWith("asset/list")) {
      if (body.includeUnlisted && !admin) return err(403, "Forbidden");
      const list = models.filter(
        (m) => !m.deleted && (body.includeUnlisted || m.visible),
      );
      return ok({
        items: list.map((m) => assemble(m, body.includeUnlisted)),
        total: list.length,
        page: body.page,
        pageSize: body.pageSize,
        vendors: [vendor],
        vendorFacets: [vendor],
        categories: [category],
      });
    }
    if (path.endsWith("asset/detail")) {
      const m = models.find((m) => m.id === body.assetId);
      if (!m || m.deleted || (!m.visible && !body.includeUnlisted))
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
      if (!m || m.deleted || (!m.visible && !body.includeUnlisted))
        return err(404, "Not found");
      if (body.includeUnlisted && !admin) return err(403, "Forbidden");
      assert.equal(body.expectedRevision, m.revision);
      assert.equal(body.source, "library");
      return route.fulfill({
        contentType: "image/png",
        body: Buffer.from(framePng, "base64"),
      });
    }
    if (path.endsWith("library/update") || path.endsWith("library/delete")) {
      if (!admin) return err(403, "Forbidden");
      const model = models.find((m) => m.id === body.assetId);
      const prior = accepted.get(body.requestId);
      if (prior) return ok(prior);
      if (!model || model.deleted) return err(404, "Model not found.");
      if (model.revision !== body.expectedRevision)
        return err(409, "The object has changed. Refresh before saving.");
      if (path.endsWith("library/update")) {
        if (duplicate) {
          duplicate = false;
          return err(
            409,
            "This model name is already in use in this vendor and category.",
          );
        }
        if (failEdit) {
          failEdit = false;
          return route.fulfill({
            status: 503,
            json: { code: 503, message: "Busy", data: null },
          });
        }
        Object.assign(model, {
          name: body.name,
          vendorId: body.vendorId,
          categoryId: body.categoryId,
          referenceUrl: body.referenceUrl,
          revision: model.revision + 1,
        });
        const receipt = {
          id: model.id,
          revision: model.revision,
          name: model.name,
          vendorId: model.vendorId,
          categoryId: model.categoryId,
          referenceUrl: model.referenceUrl,
        };
        accepted.set(body.requestId, receipt);
        return ok(receipt);
      }
      model.deleted = true;
      model.revision++;
      const receipt = { id: model.id, revision: model.revision, deleted: true };
      accepted.set(body.requestId, receipt);
      if (lostDelete) {
        lostDelete = false;
        return route.abort("timedout");
      }
      return ok(receipt);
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
      if (failUpload) {
        failUpload = false;
        return err(503, "Upload retry");
      }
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
  await page.goto(origin + "library?lang=zh-TW&teamId=team");
  const card = page
    .locator(".library-result-list li")
    .filter({ has: page.getByText("Public arm", { exact: true }) });
  await card.getByTestId("library-edit").waitFor();
  // While the authoritative root rechecks on focus, already-authorized public
  // card buttons stay visible and the metadata form is not discarded.
  holdContext = true;
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  for (let i = 0; i < 100 && !releaseContext; i++)
    await page.waitForTimeout(20);
  assert(releaseContext, "expected root access context revalidation");
  assert(await card.getByTestId("library-edit").isVisible());
  assert(await card.getByTestId("library-delete").isVisible());
  releaseContext();
  releaseContext = undefined;

  await page.waitForTimeout(240);
  await page.screenshot({ path: ".local/library-admin-maintenance-zh-TW.png" });
  await card.getByTestId("library-edit").click();
  const edit = page.getByTestId("library-edit-dialog");
  await edit.waitFor();
  const dialog = page.locator("dialog.library-metadata-modal");
  const checkModal = async () => {
    const metrics = await dialog.evaluate((el) => {
      const rect = el.getBoundingClientRect(),
        title = el.querySelector(".modal-heading h2").getBoundingClientRect(),
        close = el.querySelector(".modal-close").getBoundingClientRect(),
        body = el
          .querySelector(".library-metadata-form")
          .getBoundingClientRect(),
        footer = el
          .querySelector(".library-metadata-actions")
          .getBoundingClientRect();
      return {
        left: rect.left,
        right: rect.right,
        top: rect.top,
        bottom: rect.bottom,
        width: innerWidth,
        height: innerHeight,
        gap: body.top - title.bottom,
        overlap: title.right > close.left,
        padding: title.left - rect.left,
        footerGap:
          footer.top -
          el.querySelector(".library-admin-fields").getBoundingClientRect()
            .bottom,
        scroll: el.scrollWidth - el.clientWidth,
      };
    });
    assert(
      metrics.left >= 0 &&
        metrics.right <= metrics.width + 1 &&
        metrics.top >= 0 &&
        metrics.bottom <= metrics.height + 1 &&
        !metrics.overlap &&
        metrics.gap >= 12 &&
        metrics.padding >= 12 &&
        metrics.footerGap >= 12 &&
        metrics.scroll <= 1,
      JSON.stringify(metrics),
    );
  };
  await checkModal();
  await page.setViewportSize({ width: 390, height: 700 });
  await checkModal();
  await page.screenshot({ path: ".local/library-admin-edit-mobile.png" });
  await page.setViewportSize({ width: 1440, height: 960 });
  holdContext = true;
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  for (let i = 0; i < 100 && !releaseContext; i++)
    await page.waitForTimeout(20);
  assert(releaseContext);
  assert(await edit.isVisible());
  releaseContext();
  releaseContext = undefined;

  await page.waitForTimeout(200);
  await page.screenshot({ path: ".local/library-admin-edit-zh-TW.png" });
  assert.equal(
    await edit.getByTestId("library-edit-name").inputValue(),
    "Public arm",
  );
  assert.equal(await edit.getByRole("combobox").count(), 2);
  await edit.getByTestId("library-edit-name").fill("");
  await edit.getByTestId("library-edit-save").click();
  await edit.getByText("請填寫模型名稱。", { exact: true }).waitFor();
  assert(
    await edit
      .getByTestId("library-edit-name")
      .evaluate((el) => el === document.activeElement),
  );
  await edit.getByTestId("library-edit-name").fill("Duplicate name");
  await edit.getByTestId("library-edit-save").click();
  await edit.getByText("此名稱已存在，請輸入其他名稱。").waitFor();
  assert.equal(await edit.isVisible(), true);
  await edit.getByTestId("library-edit-name").fill("Updated arm");
  assert.equal(
    await edit.getByText("此名稱已存在，請輸入其他名稱。").count(),
    0,
  );
  await edit
    .getByTestId("library-edit-reference")
    .fill("https://example.test/robot");
  await edit
    .getByTestId("library-edit-vendor")
    .getByRole("combobox")
    .fill("Mak");
  await edit.getByRole("option", { name: "Maker", exact: true }).click();
  await edit
    .getByTestId("library-edit-category")
    .getByRole("combobox")
    .fill("Ar");
  await edit.getByRole("option", { name: "Arm", exact: true }).click();
  await page.waitForTimeout(240);
  // Initial edit screenshot captured before exercising errors.
  await edit.getByTestId("library-edit-save").click();
  await edit.getByTestId("library-edit-save").waitFor();
  await page.waitForTimeout(250);
  await edit.getByTestId("library-edit-save").click();
  await edit.waitFor({ state: "detached" });
  await page.getByText("Updated arm", { exact: true }).waitFor();
  const updates = calls.filter((c) => c.path.endsWith("library/update"));
  assert.equal(updates.length, 3);
  assert.notEqual(updates[0].body.requestId, updates[1].body.requestId);
  assert.equal(updates[1].body.requestId, updates[2].body.requestId);
  const updated = page
    .locator(".library-result-list li")
    .filter({ has: page.getByText("Updated arm", { exact: true }) });
  await updated.locator(".stage-card-media").click();
  await page.locator("dialog.asset-six-modal img").last().waitFor();
  await page.keyboard.press("Escape");
  if (await page.locator(".workshop-api-toast button").count())
    await page.locator(".workshop-api-toast button").click();
  await updated.getByTestId("library-delete").click();
  const deletion = page.getByTestId("library-delete-dialog");
  await deletion.waitFor();
  assert(
    await deletion
      .locator("[data-modal-cancel]")
      .evaluate((e) => e === document.activeElement),
  );
  await page.waitForTimeout(240);
  await page.screenshot({ path: ".local/library-admin-delete-zh-TW.png" });
  await deletion.locator("[data-modal-cancel]").click();
  assert.equal(
    calls.filter((c) => c.path.endsWith("library/delete")).length,
    0,
  );
  await updated.getByTestId("library-delete").click();
  await deletion.getByTestId("library-delete-confirm").click();
  await page.waitForTimeout(250);
  await deletion.getByTestId("library-delete-confirm").click();
  await deletion.waitFor({ state: "detached" });
  await updated.waitFor({ state: "detached" });
  const deletes = calls.filter((c) => c.path.endsWith("library/delete"));
  assert.equal(deletes.length, 2);
  assert.equal(deletes[0].body.requestId, deletes[1].body.requestId);
  // Restore synthetic model for the regular member and global readonly visual evidence.
  models[0].deleted = false;
  admin = false;
  await page.reload();
  await page.getByText("Updated arm", { exact: true }).waitFor();
  assert.equal(await page.getByTestId("library-edit").count(), 0);
  assert.equal(await page.getByTestId("library-delete").count(), 0);
  await page.waitForTimeout(240);
  await page.screenshot({ path: ".local/library-member-zh-TW.png" });
  admin = true;
  frozen = true;
  await page.reload();
  await page.getByText("Updated arm", { exact: true }).waitFor();
  assert(await page.getByTestId("library-edit").first().isVisible());
  assert(await page.getByTestId("library-delete").first().isVisible());
  assert.equal(errors.length, 0);
  console.log(
    "PASS library metadata edit/delete: duplicate, retry idempotency, preview, confirm cancel focus, lost receipt, member/admin global freeze bypass",
  );
} finally {
  await browser.close();
  await server.close();
}
