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
const extraVendor = {
  id: "vendor2",
  slug: "other",
  displayName: "Other Robotics",
};
const extraCategory = {
  id: "category2",
  slug: "gripper",
  displayName: "Gripper",
};
const vendors = [vendor, extraVendor],
  categories = [category, extraCategory];
for (let i = 0; i < 12; i++)
  models.push({
    id: "extra-" + i,
    name: "Fixture arm " + i,
    visible: true,
    revision: 1,
    format: ["glb", "urdf", "zip", "7z"][i % 4],
    vendorId: i < 8 ? vendor.id : extraVendor.id,
    categoryId: i < 6 ? category.id : extraCategory.id,
  });

const upserts = [];
let collision = true;
let admin = true,
  failVisibility = true,
  failUpload = false;
const assemble = (m, priv) => ({
  id: m.id,
  name: m.name,
  revision: m.revision,
  source: "library",
  kind: "single",
  format: m.format ?? "glb",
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
      const base = models.filter(
        (m) =>
          (body.includeUnlisted || m.visible) &&
          (!body.keyword ||
            m.name.toLowerCase().includes(body.keyword.toLowerCase())),
      );
      const matchesVendor = (m) =>
        !body.vendorIds?.length ||
        body.vendorIds.includes(m.vendorId ?? vendor.id);
      const matchesCategory = (m) =>
        !body.categoryId || body.categoryId === (m.categoryId ?? category.id);
      const catCounts = categories.map((c) => ({
        ...c,
        count: base.filter(
          (m) => matchesVendor(m) && (m.categoryId ?? category.id) === c.id,
        ).length,
      }));
      const vendorCounts = vendors.map((v) => ({
        ...v,
        count: base.filter(
          (m) => matchesCategory(m) && (m.vendorId ?? vendor.id) === v.id,
        ).length,
      }));
      const list = base.filter((m) => matchesVendor(m) && matchesCategory(m));
      const offset = ((body.page ?? 1) - 1) * (body.pageSize ?? 9);
      return ok({
        items: list
          .slice(offset, offset + (body.pageSize ?? 9))
          .map((m) => assemble(m, body.includeUnlisted)),
        total: list.length,
        page: body.page,
        pageSize: body.pageSize,
        categories: catCounts,
        vendors: vendorCounts,
        vendorFacets: vendorCounts.filter((v) => v.count > 0),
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
    if (path.endsWith("config/query")) {
      const options = body.group === "vendor" ? vendors : categories;
      const keyword = (body.keyword ?? "").toLowerCase();
      if (keyword === "delayed")
        await new Promise((resolve) => setTimeout(resolve, 420));
      try {
        return await ok({
          items:
            keyword === "delayed"
              ? [{ id: "obsolete", displayName: "Obsolete", slug: "obsolete" }]
              : options.filter(
                  (o) =>
                    o.displayName.toLowerCase().includes(keyword) ||
                    o.slug.includes(keyword),
                ),
          total: options.length,
        });
      } catch {
        return;
      }
    }
    if (path.endsWith("config/upsert")) {
      assert(admin);
      upserts.push(body);
      const options = body.group === "vendor" ? vendors : categories;
      // Simulate an existing distinct key, then verify safe fallback suffix.
      if (collision && body.value === "Upload Vendor") {
        collision = false;
        return err(409, "This configuration key already exists.");
      }
      const item = {
        id: body.group + "-" + upserts.length,
        slug: body.key,
        displayName: body.value,
      };
      options.push(item);
      return ok({ id: item.id, displayName: item.displayName });
    }
    if (path.endsWith("library/update")) {
      const model = models.find((m) => m.id === body.assetId);
      assert(model && admin);
      assert.equal(model.revision, body.expectedRevision);
      Object.assign(model, {
        name: body.name,
        vendorId: body.vendorId,
        categoryId: body.categoryId,
        referenceUrl: body.referenceUrl,
        revision: model.revision + 1,
      });
      return ok({
        id: model.id,
        revision: model.revision,
        name: model.name,
        vendorId: model.vendorId,
        categoryId: model.categoryId,
        referenceUrl: model.referenceUrl,
      });
    }
    if (path.endsWith("library/upload")) {
      assert(admin);
      assert.match(body, /name="mediaSha256"\r\n\r\n[0-9a-f]{64}/);
      assert.match(body, /name="name"\r\n\r\nNew arm/);
      const get = (key) =>
        body.match(new RegExp('name="' + key + '"\\r\\n\\r\\n([^\\r]+)'))?.[1];
      assert.equal(
        get("vendorId"),
        vendors.find((v) => v.displayName === "Upload Vendor").id,
      );
      assert.equal(
        get("categoryId"),
        categories.find((v) => v.displayName === "Upload Category").id,
      );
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
  await page.goto(origin + "library?lang=zh-TW");
  const cats = page.locator(".library-facet-counts");
  const vend = page.locator(
    ".library-facet-picker-vendor .vendor-filter-options",
  );
  const vendorTrigger = page.getByTestId("vendor-facet-trigger");
  const openVendor = async () => {
    if (!(await vend.isVisible())) await vendorTrigger.click();
    await vend.waitFor();
  };
  const closeVendor = async () => {
    if (await vend.isVisible()) await page.keyboard.press("Escape");
  };
  const categoryCount = async (name, value) => {
    const target = cats
      .getByRole("radio")
      .filter({ hasText: name })
      .locator(".segmented-count");
    await target.getByText(String(value), { exact: true }).waitFor();
  };
  const vendorCount = async (name, value) => {
    await openVendor();
    const target = vend
      .getByRole("button")
      .filter({ hasText: name })
      .locator(".vendor-count");
    await target.getByText(String(value), { exact: true }).waitFor();
  };
  await categoryCount("Arm", 7);
  // Category first, vendor left and search right; preserve natural tab order.
  const categoryRow = page.locator(".library-browse-category");
  const searchRow = page.locator(".library-browse-primary");
  const keyword = page.locator(".stage-catalog-search");
  const [categoryBox, primaryBox, vendorBox, searchBox] = await Promise.all([
    categoryRow.boundingBox(),
    searchRow.boundingBox(),
    vendorTrigger.boundingBox(),
    keyword.boundingBox(),
  ]);
  assert(
    categoryBox &&
      primaryBox &&
      vendorBox &&
      searchBox &&
      categoryBox.y + categoryBox.height <= primaryBox.y &&
      vendorBox.x + vendorBox.width <= searchBox.x &&
      Math.abs(vendorBox.y - searchBox.y) <= 1,
    "category row above same-height vendor/search",
  );

  await categoryCount("Gripper", 6);
  await vendorCount("Maker", 9);
  await vendorCount("Other Robotics", 4);
  assert.equal(
    await vendorTrigger.locator(".library-facet-number").innerText(),
    "13",
  );
  assert.equal(await page.locator(".library-result-list li").count(), 9);
  // Compact card: model type tag follows taxonomy, actual archive type remains available.
  for (const [i, format] of ["glb", "urdf", "zip", "7z"].entries()) {
    const card = page
      .locator(".library-result-list li")
      .filter({ has: page.getByText("Fixture arm " + i, { exact: true }) });
    const formatTag = card.locator(".library-card-format");
    assert.equal(
      await formatTag.innerText(),
      format === "glb" ? "GLB" : "URDF",
    );
    assert.equal(
      await formatTag.getAttribute("title"),
      format === "zip"
        ? "URDF · ZIP"
        : format === "7z"
          ? "URDF · 7Z"
          : format.toUpperCase(),
    );
    assert.equal(
      await card
        .locator(".stage-library-tags > :last-child")
        .getAttribute("class"),
      "library-card-format",
    );
    const view = card.getByRole("button", { name: "檢視", exact: true });
    assert.equal(await view.innerText(), "");
    assert.equal(await view.locator("svg").count(), 1);
    const [buttonBox, titleBox] = await Promise.all([
      view.boundingBox(),
      card.locator(".stage-library-card-title").boundingBox(),
    ]);
    assert(
      buttonBox &&
        titleBox &&
        Math.abs(buttonBox.x + buttonBox.width - titleBox.x - titleBox.width) <=
          1 &&
        Math.abs(
          buttonBox.y + buttonBox.height / 2 - titleBox.y - titleBox.height / 2,
        ) <= 1,
    );
    await view.hover();
    const tooltip = await view.evaluate(
      (el) => getComputedStyle(el, "::after").content,
    );
    assert(tooltip.includes("檢視"));
  }
  const view = page
    .locator(".library-result-list li")
    .first()
    .getByRole("button", { name: "檢視", exact: true });
  await view.click();
  await page
    .locator("dialog.asset-six-modal .six-gallery-view")
    .last()
    .waitFor();
  assert.equal(
    await page.locator("dialog.asset-six-modal .six-gallery-view").count(),
    7,
  );
  await page.keyboard.press("Escape");
  await page.locator("dialog.asset-six-modal").waitFor({ state: "detached" });
  const [footerTools, footerResults] = await Promise.all([
    page.locator(".library-browse-secondary").boundingBox(),
    page.locator(".library-browse-summary").boundingBox(),
  ]);
  assert(
    footerTools &&
      footerResults &&
      footerTools.x + footerTools.width <= footerResults.x &&
      Math.abs(
        footerTools.y +
          footerTools.height / 2 -
          footerResults.y -
          footerResults.height / 2,
      ) <= 1,
    "footer tools left and result count right",
  );

  await page.locator(".paging-controls button").last().click();
  await page.getByText("Fixture arm 8", { exact: true }).waitFor();
  await categoryCount("Arm", 7);
  await vendorCount("Maker", 9);
  assert.equal(await page.locator(".library-result-list li").count(), 4);
  await page.locator(".paging-controls button").first().click();
  await page.getByText("Public arm", { exact: true }).waitFor();
  await closeVendor();
  await page.screenshot({ path: ".local/library-counts-desktop-zh-TW.png" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator(".rail-brand button[aria-expanded=true]").click();
  await page.waitForTimeout(250);
  const [mobileCategory, mobileVendor, mobileSearch] = await Promise.all([
    categoryRow.boundingBox(),
    vendorTrigger.boundingBox(),
    keyword.boundingBox(),
  ]);
  assert(
    mobileCategory &&
      mobileVendor &&
      mobileSearch &&
      mobileCategory.y + mobileCategory.height <= mobileVendor.y &&
      mobileVendor.y + mobileVendor.height <= mobileSearch.y,
    "mobile order category > vendor > search",
  );
  await page.screenshot({ path: ".local/library-counts-mobile-zh-TW.png" });
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.locator(".rail-brand button[aria-expanded=false]").click();
  await openVendor();
  await vend.getByRole("button").filter({ hasText: "Other Robotics" }).click();
  await categoryCount("Arm", 0);
  await categoryCount("Gripper", 4);
  assert.equal(
    await vendorTrigger.locator(".library-facet-number").innerText(),
    "4",
  );
  await vendorCount("Maker", 9);
  await cats.getByRole("radio").filter({ hasText: "Arm" }).click();
  await categoryCount("Arm", 7);
  await vendorCount("Maker", 7);
  assert.equal(
    await vend
      .getByRole("button")
      .filter({ hasText: "Other Robotics" })
      .count(),
    0,
  );
  await page.locator(".stage-catalog-search input").fill("no result");
  await page.locator(".stage-catalog-search button").click();
  await categoryCount("Arm", 0);
  await categoryCount("Gripper", 0);
  await page.locator(".stage-catalog-search input").fill("");
  await page.locator(".stage-catalog-search button").click();
  await categoryCount("Arm", 7);
  // Many vendor/category choices never enlarge the page or move the search row.
  const brandNames = [
    "ABB",
    "FANUC",
    "KUKA",
    "Yaskawa",
    "Universal Robots",
    "Kawasaki",
    "DENSO",
    "Omron",
    "Epson",
    "Stäubli",
    "Doosan",
    "Techman",
    "Nachi",
    "Mitsubishi Electric",
    "Franka Robotics",
    "Kinova",
    "Dobot",
    "Agile Robots",
    "Unitree",
    "Robotiq",
  ];
  for (const [i, name] of brandNames.entries()) {
    const v = { id: "brand-" + i, slug: "brand-" + i, displayName: name };
    vendors.push(v);
    models.push({
      id: "brand-model-" + i,
      name: name + " model",
      visible: true,
      revision: 1,
      vendorId: v.id,
      categoryId: i % 2 ? category.id : extraCategory.id,
    });
  }
  for (let i = 0; i < 10; i++)
    categories.push({
      id: "long-cat-" + i,
      slug: "cat-" + i,
      displayName: "Long international category " + i,
    });
  await page.reload();
  await page.getByText("Public arm", { exact: true }).waitFor();
  await openVendor();
  await page.locator(".library-facet-picker-vendor input").waitFor();
  await page.waitForTimeout(200);
  const filters = page.locator(".stage-library-filter-panel");
  assert(
    await vend.evaluate(
      (e) =>
        e.scrollHeight > e.clientHeight &&
        e.clientHeight <= 310 &&
        e.scrollWidth <= e.clientWidth + 2,
    ),
  );
  assert(await filters.evaluate((e) => e.scrollWidth <= e.clientWidth + 2));
  assert.equal(await cats.getByRole("radio").count(), 3);
  assert(await page.getByTestId("category-facet-trigger").isVisible());
  const [segmentBounds, moreBounds, labelBounds] = await Promise.all([
    cats.boundingBox(),
    page.getByTestId("category-facet-trigger").boundingBox(),
    page.locator(".library-browse-category-label").boundingBox(),
  ]);
  assert(
    segmentBounds &&
      moreBounds &&
      labelBounds &&
      Math.abs(
        segmentBounds.y +
          segmentBounds.height / 2 -
          moreBounds.y -
          moreBounds.height / 2,
      ) <= 1 &&
      Math.abs(
        segmentBounds.y +
          segmentBounds.height / 2 -
          labelBounds.y -
          labelBounds.height / 2,
      ) <= 1,
    "category label, segmented control and more button vertically centered",
  );

  assert((await page.locator(".library-card-tag svg").count()) >= 18);
  await page.screenshot({ path: ".local/library-browse-vendors-desktop.png" });
  await closeVendor();
  await page.locator(".stage-catalog h1").click();
  await page.waitForTimeout(180);
  await page.screenshot({ path: ".local/library-redesign-desktop-zh-TW.png" });
  await openVendor();
  const vendorSearch = page.locator(".library-facet-picker-vendor input");
  await vendorSearch.fill("Universal Robots");
  assert.equal(await vend.getByRole("button").count(), 2);
  await vend
    .getByRole("button")
    .filter({ hasText: "Universal Robots" })
    .click();
  await page.getByText("Universal Robots model", { exact: true }).waitFor();
  await vendorSearch.fill("");
  // Keyword and already chosen vendor combine, rather than silently reset.
  await closeVendor();
  await page.locator(".stage-catalog-search input").fill("Universal");
  await page.locator(".stage-catalog-search button").click();
  await page.getByText("Universal Robots model", { exact: true }).waitFor();
  assert(
    calls.some(
      (c) =>
        c.body?.keyword === "Universal" &&
        c.body.vendorIds?.includes("brand-4"),
    ),
  );
  await page.locator(".library-browse-reset").click();
  await page.getByText("Public arm", { exact: true }).waitFor();
  // Rare categorical choices remain searchable even when not in quick tabs.
  const more = page.getByTestId("category-facet-trigger");
  await more.click();
  const categorySearch = page.locator(".library-facet-picker-category input");
  await categorySearch.fill("category 9");
  await page
    .locator(".category-filter-options")
    .getByRole("button")
    .filter({ hasText: "Long international category 9" })
    .click();
  await page.getByText("沒有匹配的模型", { exact: true }).waitFor();
  assert(calls.some((c) => c.body?.categoryId === "long-cat-9"));
  await page.locator(".library-browse-reset").click();
  await page.getByText("Public arm", { exact: true }).waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator(".rail-brand button[aria-expanded=true]").click();
  await page.waitForTimeout(250);
  assert(await filters.evaluate((e) => e.scrollWidth <= e.clientWidth + 2));
  await page.screenshot({ path: ".local/library-redesign-mobile-zh-TW.png" });
  await openVendor();
  const menuBox = await page
    .locator(".library-facet-picker-vendor .library-facet-popover")
    .boundingBox();
  assert(menuBox && menuBox.x >= 0 && menuBox.x + menuBox.width <= 391);
  await page.screenshot({ path: ".local/library-browse-vendors-mobile.png" });
  await closeVendor();
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.locator(".rail-brand button[aria-expanded=false]").click();

  await page.locator(".stage-catalog-heading button.primary").click();
  const upload = page.locator(".library-admin-form");
  await upload.waitFor();
  async function assertFullWidthUpload() {
    const fields = await upload.locator(".library-admin-fields").boundingBox();
    const file = await upload.getByTestId("library-upload-file").boundingBox();
    assert(fields && file);
    const target = await upload
      .locator(".library-admin-file-zone")
      .boundingBox();
    assert(
      target && target.height >= (page.viewportSize().width > 620 ? 192 : 160),
    );

    assert(
      file.y >= fields.y + fields.height + 12,
      "file row follows metadata",
    );
    assert(
      Math.abs(file.x - fields.x) < 2 &&
        Math.abs(file.width - fields.width) < 2,
      "file row spans metadata width",
    );
  }
  await assertFullWidthUpload();
  await page.screenshot({ path: ".local/library-upload-full-width-zh-TW.png" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator(".rail-brand button[aria-expanded=true]").click();
  await page.waitForTimeout(250);
  await assertFullWidthUpload();
  await page.screenshot({
    path: ".local/library-upload-full-width-mobile-zh-TW.png",
  });
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.locator(".rail-brand button[aria-expanded=false]").click();

  const uploadName = upload.locator("input").first();
  const autoFile = upload.locator("input[type=file]");
  await autoFile.setInputFiles({
    name: "FANUC-M20iA.ZIP",
    mimeType: "application/zip",
    buffer: Buffer.from("fixture"),
  });
  assert.equal(await uploadName.inputValue(), "FANUC-M20iA");
  await autoFile.setInputFiles({
    name: "ABB IRB 1200.urdf",
    mimeType: "application/xml",
    buffer: Buffer.from("fixture"),
  });
  assert.equal(await uploadName.inputValue(), "ABB IRB 1200");
  await uploadName.fill("New arm");
  const uploadVendor = upload.getByRole("combobox").nth(0),
    uploadCategory = upload.getByRole("combobox").nth(1);
  // Fullwidth / collapsed spaces resolve the existing option without Add.
  await uploadVendor.fill("Ｍａｋｅｒ");
  await upload.getByRole("option", { name: "Maker", exact: true }).waitFor();
  assert.equal(await upload.locator(".library-taxonomy-add").count(), 0);
  await upload.getByRole("option", { name: "Maker", exact: true }).click();
  // An in-flight older response cannot replace the current term or offer stale Add.
  await uploadVendor.fill("Delayed");
  await page.waitForTimeout(220);
  await uploadVendor.fill("  Upload   Vendor  ");
  const vendorAdd = upload
    .locator(".library-taxonomy-add")
    .filter({ hasText: "Upload Vendor" });
  await vendorAdd.waitFor();
  await page.waitForTimeout(280);
  assert.equal(
    await upload.getByRole("option", { name: "Obsolete" }).count(),
    0,
  );
  await page.screenshot({
    path: ".local/library-upload-vendor-create-zh-TW.png",
  });
  await vendorAdd.click();
  await vendorAdd.waitFor({ state: "detached" });
  assert.equal(await uploadVendor.inputValue(), "Upload Vendor");
  await uploadCategory.fill("Upload Category");
  const categoryAdd = upload
    .locator(".library-taxonomy-add")
    .filter({ hasText: "Upload Category" });
  await categoryAdd.waitFor();
  await page.screenshot({
    path: ".local/library-upload-category-create-zh-TW.png",
  });
  await categoryAdd.click();
  await categoryAdd.waitFor({ state: "detached" });
  assert.equal(await uploadCategory.inputValue(), "Upload Category");
  assert.equal(await upload.locator("input").first().inputValue(), "New arm");
  const zone = upload.locator(".library-admin-file-zone");
  await zone.focus();
  const chooserPromise = page.waitForEvent("filechooser");
  await zone.press("Enter");
  const chooser = await chooserPromise;
  await chooser.setFiles({
    name: "keyboard.glb",
    mimeType: "model/gltf-binary",
    buffer: Buffer.from("glTFfixture"),
  });
  await zone.getByText("keyboard.glb").waitFor();
  async function drop(names) {
    const dataTransfer = await page.evaluateHandle((names) => {
      const dt = new DataTransfer();
      for (const name of names) dt.items.add(new File(["glTFfixture"], name));
      return dt;
    }, names);
    await zone.dispatchEvent("dragenter", { dataTransfer });
    await zone.dispatchEvent("dragover", { dataTransfer });
    // React commits synthetic drag events asynchronously; assert the settled highlight.
    const highlighted = upload.locator(
      ".library-admin-file-zone[data-drag-over=true]",
    );
    await highlighted.waitFor({ state: "visible" });
    assert.equal(await zone.getAttribute("data-drag-over"), "true");
    await zone.dispatchEvent("drop", { dataTransfer });
    await highlighted.waitFor({ state: "detached" });
    assert.equal(await zone.getAttribute("data-drag-over"), null);
    await dataTransfer.dispose();
  }
  await drop(["first.glb", "second.glb"]);
  await upload.getByRole("alert").waitFor();
  assert.equal(await upload.locator("button[type=submit]").isEnabled(), false);
  await drop(["unsupported.exe"]);
  await upload.getByRole("alert").waitFor();
  assert.equal(await upload.locator("button[type=submit]").isEnabled(), false);
  await drop(["sample.glb"]);
  await zone.getByText("sample.glb").waitFor();
  assert.equal(await upload.getByRole("alert").count(), 0);
  assert.equal(await upload.locator("input").first().inputValue(), "New arm");
  await upload.locator("input").first().fill("");
  await upload.locator("button[type=submit]").click();
  await upload.getByText("請填寫模型名稱。", { exact: true }).waitFor();
  assert(
    await upload
      .locator("input")
      .first()
      .evaluate((el) => el === document.activeElement),
  );
  await upload.locator("input").first().fill("New arm");
  await upload.locator("button[type=submit]").click();
  await page.locator(".stage-library-draft").waitFor();
  await page.goto(origin + "library?lang=zh-TW");
  const card = page
    .locator(".library-result-list li")
    .filter({ has: page.getByText("Public arm", { exact: true }) });
  await card.getByTestId("library-edit").click();
  const edit = page.getByTestId("library-edit-dialog");
  await edit.waitFor();
  assert.equal(await edit.locator("input[type=file]").count(), 0);
  await edit.getByTestId("library-edit-name").fill("Updated taxonomy arm");
  await edit
    .getByTestId("library-edit-reference")
    .fill("https://example.test/ref");
  const editVendor = edit
      .getByTestId("library-edit-vendor")
      .getByRole("combobox"),
    editCategory = edit
      .getByTestId("library-edit-category")
      .getByRole("combobox");
  await editVendor.fill("Edit Vendor");
  const ev = edit
    .locator(".library-taxonomy-add")
    .filter({ hasText: "Edit Vendor" });
  await ev.waitFor();
  await page.screenshot({
    path: ".local/library-edit-vendor-create-zh-TW.png",
  });
  await ev.click();
  await ev.waitFor({ state: "detached" });
  assert.equal(await editVendor.inputValue(), "Edit Vendor");
  await editCategory.fill("Edit Category");
  const ec = edit
    .locator(".library-taxonomy-add")
    .filter({ hasText: "Edit Category" });
  await ec.waitFor();
  await page.screenshot({
    path: ".local/library-edit-category-create-zh-TW.png",
  });
  await ec.click();
  await ec.waitFor({ state: "detached" });
  assert.equal(await editCategory.inputValue(), "Edit Category");
  assert.equal(
    await edit.getByTestId("library-edit-name").inputValue(),
    "Updated taxonomy arm",
  );
  assert.equal(
    await edit.getByTestId("library-edit-reference").inputValue(),
    "https://example.test/ref",
  );
  await edit.getByTestId("library-edit-save").click();
  await edit.waitFor({ state: "detached" });
  await page.getByText("Updated taxonomy arm", { exact: true }).waitFor();
  const update = calls.find((c) => c.path.endsWith("library/update"));
  assert.equal(
    update.body.vendorId,
    vendors.find((v) => v.displayName === "Edit Vendor").id,
  );
  assert.equal(
    update.body.categoryId,
    categories.find((v) => v.displayName === "Edit Category").id,
  );
  assert.equal(upserts.length, 5);
  assert.notEqual(upserts[0].key, upserts[1].key);
  assert.notEqual(upserts[0].requestId, upserts[1].requestId);
  assert(upserts.every((u) => u.value === u.value.trim()));
  assert.equal(errors.length, 0);
  console.log(
    "PASS both upload/edit remote taxonomy search plus four inline creations, canonical duplicates, stale request, slug collision, preserved form and correct submitted IDs",
  );
} finally {
  await browser.close();
  await server.close();
}
