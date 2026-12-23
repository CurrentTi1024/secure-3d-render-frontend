import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import { preview } from "vite";

// Explicitly isolated fixture only: this test creates, publishes, unpublishes,
// renames and deletes synthetic objects. Never run against a shared environment.
const fixturePath = process.env.WORKSHOP_V24_STAGE4_BROWSER_FIXTURE;
if (!fixturePath)
  throw Error("Explicit disposable Stage4 real-browser fixture required.");
const fixture = JSON.parse(await readFile(fixturePath, "utf8"));
const { apiPort, webPort, adminToken, memberToken } = fixture;
assert.equal(fixture.disposable, true);
for (const port of [apiPort, webPort])
  assert(Number.isInteger(port) && port >= 1024 && port < 65536);
assert.notEqual(apiPort, webPort);
for (const token of [adminToken, memberToken])
  assert(typeof token === "string" && token.length > 0);
assert.notEqual(adminToken, memberToken);
const origin = "http://127.0.0.1:" + webPort;
const server = await preview({
  preview: {
    host: "127.0.0.1",
    port: webPort,
    strictPort: true,
    proxy: {
      "/api": { target: "http://127.0.0.1:" + apiPort, changeOrigin: true },
    },
  },
});
const browser = await chromium.launch(
  process.env.WORKSHOP_CHROMIUM
    ? { executablePath: process.env.WORKSHOP_CHROMIUM, headless: true }
    : { channel: "chrome", headless: true },
);
const elapsed = Date.now(),
  calls = [],
  pageErrors = [],
  violations = [];
const unique = "Stage4Browser-" + Date.now();
const libraryName = unique + "-Robot";
const memberName = unique + "-Model";
const vendorName = unique + "-Vendor",
  categoryName = unique + "-Category";
const urdf = Buffer.from(
  '<?xml version="1.0"?><robot name="stage4_browser_fixture"><link name="base"><visual><geometry><box size="0.12 0.08 0.1"/></geometry></visual></link><link name="tool"><visual><origin xyz="0.08 0 0"/><geometry><box size="0.1 0.03 0.04"/></geometry></visual></link><joint name="hinge" type="revolute"><parent link="base"/><child link="tool"/><origin xyz="0.05 0 0.05"/><axis xyz="0 0 1"/><limit lower="-1.57" upper="1.57" effort="10" velocity="1"/></joint></robot>',
);
const requestBody = (req) => {
  try {
    return req.postDataJSON();
  } catch {
    return undefined;
  }
};
const response = (p, endpoint, predicate = () => true, timeout = 120000) =>
  p.waitForResponse(
    (r) =>
      new URL(r.url()).pathname === "/api/v1/" + endpoint &&
      predicate(requestBody(r.request())),
    { timeout },
  );
async function success(res) {
  assert.equal(
    res.status(),
    200,
    "Unexpected HTTP " + res.status() + " on " + new URL(res.url()).pathname,
  );
  const value = await res.json();
  assert.equal(value.code, 0, value.message);
  return value.data;
}
async function actor(token, expectAdmin) {
  const p = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  await p.addInitScript((token) => {
    window.workshopIdentity = { getToken: () => token };
  }, token);
  p.on("pageerror", (error) => pageErrors.push(error.message));
  p.on("request", (req) => {
    const u = new URL(req.url());
    if (["http:", "https:"].includes(u.protocol) && u.origin !== origin)
      violations.push("external browser traffic");
    if (!u.pathname.startsWith("/api/")) return;
    const headers = req.headers(),
      body = requestBody(req);
    calls.push({
      path: u.pathname,
      method: req.method(),
      admin: expectAdmin,
      includeUnlisted: body?.includeUnlisted === true,
    });
    if (
      req.method() !== "POST" ||
      headers.authorization !== "Bearer " + token ||
      headers["x-workshop"] ||
      headers["x-role"] ||
      headers["x-workshop-role"]
    )
      violations.push("unexpected method/identity");
  });
  p.on("response", (res) => {
    const contentType = res.headers()["content-type"] || "";
    if (
      new URL(res.url()).pathname.startsWith("/api/") &&
      /model\/|gltf|octet-stream/i.test(contentType)
    )
      violations.push("private binary response");
  });
  const observed = response(p, "access/context");
  await p.goto(origin + "/library?lang=en-US");
  const data = await success(await observed);
  assert.equal(
    data.libraryAdmin,
    expectAdmin,
    "synthetic SSO must confer expected real server role",
  );
  return p;
}
const filter = (p) =>
  p.getByRole("checkbox", { name: "Include unpublished models", exact: true });
const card = (p, name) =>
  p.locator(".library-result-list li").filter({ hasText: name });
async function findModel(p, name, scope = "library", priv = false) {
  const list = response(
    p,
    "asset/list",
    (body) =>
      body?.scope === scope &&
      body.keyword === name &&
      (body.includeUnlisted === true) === priv,
  );
  await p.locator(".stage-catalog-search input").fill(name);
  await p.locator(".stage-catalog-search button[type=submit]").click();
  return success(await list);
}
async function setPrivate(p, enabled) {
  const list = response(
    p,
    "asset/list",
    (body) =>
      body?.scope === "library" && (body.includeUnlisted === true) === enabled,
  );
  await filter(p).setChecked(enabled);
  return success(await list);
}
async function seven(p, name, privateScope) {
  const dialog = p.getByRole("dialog", { name, exact: true });
  await dialog.waitFor({ timeout: 60000 });
  await p.waitForFunction(
    () =>
      [...document.querySelectorAll("dialog.asset-six-modal img")].filter(
        (i) => i.complete && i.naturalWidth > 0,
      ).length === 7,
    undefined,
    { timeout: 120000 },
  );
  const dimensions = await dialog
    .locator("img")
    .evaluateAll((images) =>
      images.map((img) => [img.naturalWidth, img.naturalHeight]),
    );
  assert.equal(dimensions.length, 7);
  assert(
    dimensions.every(([w, h]) => w === 512 && h === 360),
    "new library assets must contain real 512×360 PNG views",
  );
  const previewRequests = calls.filter(
    (x) =>
      x.path.endsWith("/asset/preview") && x.includeUnlisted === privateScope,
  );
  assert(previewRequests.length >= 7);
  await p.keyboard.press("Escape");
  await dialog.waitFor({ state: "detached" });
}
async function taxonomy(form, index, name) {
  const input = form.getByRole("combobox").nth(index);
  await input.fill(name);
  const created = response(
    form.page(),
    "config/upsert",
    (body) => body?.displayName === name,
  );
  await form
    .locator(".library-taxonomy-add")
    .filter({ hasText: name })
    .click({ timeout: 30000 });
  await success(await created);
  await input.waitFor();
  assert.equal(await input.inputValue(), name);
}
async function direct(p, endpoint, data) {
  // Same browser and real server authentication, deliberately exercising denial.
  return p.evaluate(
    async ({ endpoint, data }) => {
      const token = await window.workshopIdentity.getToken();
      const r = await fetch("/api/v1/" + endpoint, {
        method: "POST",
        headers: {
          Authorization: "Bearer " + token,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(data),
      });
      return {
        http: r.status,
        type: r.headers.get("content-type"),
        value: (r.headers.get("content-type") || "").includes("json")
          ? await r.json()
          : null,
      };
    },
    { endpoint, data },
  );
}
const denied = (r, code) => {
  assert.equal(r.http, 200);
  assert.equal(r.value?.code, code);
  assert.equal(r.value?.data, null);
};
try {
  const admin = await actor(adminToken, true);
  await filter(admin).waitFor();
  await admin.locator(".stage-catalog-heading > button.primary").click();
  await admin.locator(".library-admin-form").waitFor();
  const form = admin.locator(".library-admin-form");
  await form.locator("input").first().fill(libraryName);
  await taxonomy(form, 0, vendorName);
  await taxonomy(form, 1, categoryName);
  await form
    .locator('input[type="url"]')
    .fill("https://example.org/robot-library-fixture");
  await form.locator('input[type="file"]').setInputFiles({
    name: "stage4-fixture.urdf",
    mimeType: "application/xml",
    buffer: urdf,
  });
  const receipt = response(admin, "library/upload", () => true, 240000);
  await form.locator("button[type=submit]").click();
  const draft = await success(await receipt);
  assert.equal(draft.status, "unlisted");
  assert.equal(draft.ready, true);
  assert.equal(draft.revision, 0);
  // Uploaded draft directly previews real native images under explicit admin scope.
  await admin.getByRole("button", { name: "View", exact: true }).click();
  await seven(admin, libraryName, true);
  await admin.getByRole("button", { name: "Back", exact: true }).click();
  await admin.waitForURL(/\/library\?lang=en-US$/);
  await filter(admin).waitFor();
  const defaultAdmin = await findModel(admin, libraryName);
  assert.equal(defaultAdmin.total, 0);
  assert.equal(await card(admin, libraryName).count(), 0);
  const included = await setPrivate(admin, true);
  assert.equal(included.total, 1);
  const item = included.items[0];
  assert.equal(item.id, draft.id);
  assert.equal(item.visible, false);
  assert.equal(item.status, "unlisted");
  const hidden = card(admin, libraryName);
  await hidden.getByText("Not published yet", { exact: true }).waitFor();
  await hidden.getByRole("button", { name: "View", exact: true }).click();
  await seven(admin, libraryName, true);
  const member = await actor(memberToken, false);
  assert.equal(await filter(member).count(), 0);
  assert.equal((await findModel(member, libraryName)).total, 0);
  denied(
    await direct(member, "asset/list", {
      scope: "library",
      page: 1,
      pageSize: 9,
      keyword: libraryName,
      includeUnlisted: true,
    }),
    403,
  );
  denied(
    await direct(member, "asset/detail", {
      assetId: draft.id,
      source: "library",
      includeUnlisted: true,
    }),
    403,
  );
  denied(
    await direct(member, "asset/preview", {
      assetId: draft.id,
      source: "library",
      expectedRevision: 0,
      view: "front",
      includeUnlisted: true,
    }),
    403,
  );
  // Explicit publish using CAS, then normal user sees only actual published metadata.
  await hidden.getByRole("button", { name: "Publish", exact: true }).click();
  const publishedResponse = response(
    admin,
    "library/visibility",
    (b) => b.assetId === draft.id && b.visible === true,
  );
  await admin
    .getByRole("dialog", { name: "Publish", exact: true })
    .getByRole("button", { name: "Publish", exact: true })
    .click();
  const published = await success(await publishedResponse);
  assert.equal(published.visible, true);
  assert.equal(published.status, "published");
  assert.equal(published.revision, 1);
  await hidden.getByText("Published", { exact: true }).waitFor();
  const memberList = await findModel(member, libraryName);
  assert.equal(memberList.total, 1);
  assert(
    !("visible" in memberList.items[0]) && !("status" in memberList.items[0]),
    "ordinary response must not expose admin visibility markers",
  );
  const publicCard = card(member, libraryName);
  await publicCard.getByRole("button", { name: "View", exact: true }).click();
  await seven(member, libraryName, false);
  assert.equal(
    await publicCard
      .getByRole("button", { name: "Unpublish", exact: true })
      .count(),
    0,
  );
  // Revoke publication and prove default visibility is gone for both roles.
  await hidden.getByRole("button", { name: "Unpublish", exact: true }).click();
  const unpublishedResponse = response(
    admin,
    "library/visibility",
    (b) => b.assetId === draft.id && b.visible === false,
  );
  await admin
    .getByRole("dialog", { name: "Unpublish", exact: true })
    .getByRole("button", { name: "Unpublish", exact: true })
    .click();
  const unpublished = await success(await unpublishedResponse);
  assert.equal(unpublished.revision, 2);
  assert.equal(unpublished.visible, false);
  assert.equal(unpublished.status, "unlisted");
  await hidden.getByText("Not published yet", { exact: true }).waitFor();
  assert.equal((await setPrivate(admin, false)).total, 0);
  assert.equal((await findModel(member, libraryName)).total, 0);
  const inaccessible = await direct(member, "asset/detail", {
    assetId: draft.id,
    source: "library",
  });
  assert.equal(inaccessible.http, 200);
  assert.equal(inaccessible.value.code, 404);
  assert.equal(inaccessible.value.data, null);
  // Soft-delete path through ordinary real API/PG/MinIO and current list refresh.
  await member.goto(origin + "/models?lang=en-US");
  await member
    .getByRole("button", { name: "Import model", exact: true })
    .click();
  const modal = member.locator(".model-import-modal");
  await modal.locator('input[type="file"]').setInputFiles({
    name: "stage4-user.urdf",
    mimeType: "application/xml",
    buffer: urdf,
  });
  await modal.locator(".model-name-control input").fill(memberName);
  const importedResponse = response(member, "asset/import", () => true, 240000);
  await modal.locator("form button[type=submit]").click();
  const imported = await success(await importedResponse);
  assert.equal(imported.revision, 0);
  const model = card(member, "SINGLE-" + memberName);
  await model.waitFor({ timeout: 120000 });
  await model.getByRole("button", { name: "Rename", exact: true }).click();
  const rename = member.getByRole("dialog", { name: "Rename", exact: true });
  await rename.locator("input").fill(memberName + "-Edited");
  const renamedResponse = response(
    member,
    "asset/rename",
    (b) => b.assetId === imported.id,
  );
  await rename.getByRole("button", { name: "Save", exact: true }).click();
  const renamed = await success(await renamedResponse);
  assert.equal(renamed.revision, 1);
  const renamedCard = card(member, "SINGLE-" + memberName + "-Edited");
  await renamedCard.waitFor();
  member.once("dialog", (dialog) => void dialog.accept());
  const deletion = response(
    member,
    "asset/delete",
    (b) => b.assetId === imported.id,
  );
  await renamedCard.locator(".stage-card-delete").click();
  const removed = await success(await deletion);
  assert.equal(removed.deleted, true);
  assert.equal(removed.revision, 2);
  await renamedCard.waitFor({ state: "detached" });
  const deleted = await direct(member, "asset/detail", {
    assetId: imported.id,
    source: "workspace",
  });
  assert.equal(deleted.http, 200);
  assert.equal(deleted.value.code, 404);
  assert.equal(deleted.value.data, null);
  assert.deepEqual(pageErrors, []);
  assert.deepEqual(violations, []);
  assert(
    !calls.some(
      (c) => c.path.includes("registration") || c.path.includes("signup"),
    ),
  );
  console.log(
    JSON.stringify({
      verified: true,
      elapsedMs: Date.now() - elapsed,
      apiPostCount: calls.length,
      adminUnlistedPreview: true,
      sevenNativeViews: true,
      memberPrivateDenied: true,
      publishUnpublishRevisions: [0, 1, 2],
      softDeleteRevisions: [0, 1, 2],
      noPrivateModelBytes: true,
      identity: "synthetic SSO; live API/PG/MinIO/Render",
    }),
  );
} finally {
  await browser.close();
  await new Promise((resolve) => server.httpServer.close(resolve));
}
