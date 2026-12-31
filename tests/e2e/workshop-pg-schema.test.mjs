import {
  fixtureRuntimeLimits,
  fixtureEditorLimits,
} from "./fixtures/media-policy.mjs";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright-core";
import { createServer } from "vite";
const server = await createServer({
  server: { host: "127.0.0.1", port: 0, hmr: false },
});
await server.listen();
const browser = await chromium.launch(
  process.env.WORKSHOP_CHROMIUM
    ? { executablePath: process.env.WORKSHOP_CHROMIUM, headless: true }
    : { channel: "chrome", headless: true },
);
const team = "TWN-TEAM-001";
const old = "00000000-0000-4000-8000-000000000001";
const registered = "00000000-0000-4000-8000-000000000002";
const deleted = "00000000-0000-4000-8000-000000000003";
const date = "2026-12-28T00:00:00Z";
const model = (id, name, flags = {}) => ({
  id,
  kind: "single",
  source: "upload",
  name,
  format: "glb",
  revision: 1,
  calibrated: true,
  locked: false,
  editable: true,
  createdAt: date,
  updatedAt: date,
  updatedBy: "OTHER-MEMBER",
  isDeleted: false,
  isCompetitionRegistered: false,
  availableViews: [],
  ...flags,
});
const rows = [
  model(old, "SINGLE-Other member"),
  model(registered, "SINGLE-Frozen", {
    isCompetitionRegistered: true,
    editable: false,
  }),
  model(deleted, "SINGLE-Deleted", { isDeleted: true, editable: false }),
];
let admin = false,
  removed = false,
  calls = [],
  importIds = [],
  imported = false;
const summary = {
  uploading: 0,
  upload_failed: 0,
  queued: 1,
  running: 2,
  pending_review: 0,
  failed: 0,
  saved: 0,
  discarded: 0,
};
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    acceptDownloads: true,
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/api/**", async (route) => {
    const req = route.request(),
      path = new URL(req.url()).pathname;
    const body = path.endsWith("asset/import")
        ? req.postDataBuffer().toString("latin1")
        : (req.postDataJSON() ?? {}),
      headers = await req.allHeaders();
    calls.push({ path, body });
    assert.equal(req.method(), "POST");
    assert.equal(headers["x-workspace-id"], undefined);
    assert.equal(headers["x-team-id"], team);
    const ok = (data) =>
      route.fulfill({ json: { code: 0, message: "Success", data } });
    if (path.endsWith("access/context"))
      return ok({
        runtimeLimits: fixtureRuntimeLimits,
        editorLimits: fixtureEditorLimits,
        actorNt: admin ? "ADMIN" : "MEMBER",
        isAdmin: admin,
        libraryAdmin: admin,
        role: admin ? 1 : null,
        workspaces: [
          {
            teamId: team,
            teamName: "Official ID team",
            members: [],
            role: {
              canRead: true,
              canEdit: true,
              canSubmitRegistration: !admin,
            },
          },
        ],
        activeTeamId: team,
        permissions: {
          canRead: true,
          canEdit: true,
          canSubmitRegistration: !admin,
        },
        readOnly: false,
      });
    if (path.endsWith("asset/list")) {
      assert(!body.includeDeleted || admin);
      const items = rows
        .map((r) =>
          r.id === old && removed ? { ...r, isDeleted: true, revision: 2 } : r,
        )
        .filter((r) => body.includeDeleted || !r.isDeleted);
      return ok({ items, total: items.length });
    }
    if (path.endsWith("asset/import")) {
      const id = body.match(/name="requestId"\r\n\r\n([^\r]+)/)[1];
      if (body.includes('name="name"\r\n\r\nExisting\r\n'))
        return route.fulfill({
          json: {
            code: 409,
            message: "This model name is already in use in the workspace.",
            data: null,
          },
        });
      importIds.push(id);
      const err = (code, message, status = 200) =>
        route.fulfill({ status, json: { code, message, data: null } });
      if (importIds.length === 1)
        return err(503, "Rendering capacity is busy.", 503);
      if (importIds.length === 2) return route.abort("failed");
      if (importIds.length === 3)
        return err(409, "This upload is already in progress.");
      if (importIds.length === 4)
        return err(409, "This upload failed; start a new upload.");
      assert.equal(imported, false);
      imported = true;
      return ok({ id: "00000000-0000-4000-8000-000000000004", revision: 0 });
    }
    if (path.endsWith("asset/rename")) {
      assert.equal(body.name, "Existing");
      return route.fulfill({
        json: {
          code: 409,
          message: "This model name is already in use in the workspace.",
          data: null,
        },
      });
    }
    if (path.endsWith("asset/delete")) {
      assert.equal(admin, false);
      assert.equal(body.assetId, old);
      assert.equal(body.expectedRevision, 1);
      removed = true;
      return ok({ id: old, revision: 2, deleted: true });
    }
    if (path.endsWith("asset/download")) {
      assert(admin);
      assert.equal(body.assetId, deleted);
      assert.equal(body.expectedRevision, 1);
      // Local fixture signature only, backend archive contents are tested separately.
      return route.fulfill({
        contentType: "application/zip",
        body: Buffer.from([80, 75, 3, 4, 0, 0, 0, 0]),
      });
    }
    if (path.endsWith("job/list"))
      return ok({
        items: [
          {
            jobId: "paused",
            name: "SINGLE-Paused",
            sourceType: "text",
            phase: "queued",
            executionState: "queued",
            paused: true,
            attemptNo: 1,
            createdBy: "MEMBER",
            updatedBy: "MEMBER",
            createdAt: date,
            updatedAt: date,
            canRetry: false,
            availableViews: [],
          },
          {
            jobId: "dispatch",
            name: "SINGLE-Dispatch",
            sourceType: "text",
            phase: "running",
            executionState: "dispatching",
            attemptNo: 1,
            createdBy: "MEMBER",
            updatedBy: "worker",
            createdAt: date,
            updatedAt: date,
            canRetry: false,
            availableViews: [],
          },
          {
            jobId: "verify",
            name: "SINGLE-Verify",
            sourceType: "text",
            phase: "running",
            executionState: "verifying",
            attemptNo: 1,
            createdBy: "MEMBER",
            updatedBy: "worker",
            createdAt: date,
            updatedAt: date,
            canRetry: false,
            availableViews: [],
          },
        ],
        total: 3,
        summary,
      });
    return route.fulfill({ status: 404 });
  });
  const base = server.resolvedUrls.local[0],
    go = (path) => page.goto(base + path + "?teamId=" + team + "&lang=zh-TW");
  await go("models");
  const item = (name) =>
    page
      .locator(".library-result-list li")
      .filter({ has: page.getByText(name, { exact: true }) });
  await item("SINGLE-Other member").waitFor();
  await page.getByRole("button", { name: "匯入模型", exact: true }).click();
  const modal = page.locator(".model-import-modal");
  await modal.locator("input[type=file]").setInputFiles({
    name: "sample.glb",
    mimeType: "model/gltf-binary",
    buffer: Buffer.from("glTFfixture"),
  });
  const importName = modal.locator(".model-name-control input");
  assert.equal(await importName.inputValue(), "sample");
  const submit = modal.locator("button[type=submit]");
  await importName.fill("");
  assert(await submit.isEnabled());
  await submit.click();
  await modal
    .getByRole("alert")
    .filter({ hasText: "請填寫模型名稱。" })
    .waitFor();
  assert.equal(importIds.length, 0);
  assert(await importName.evaluate((el) => el === document.activeElement));
  await importName.fill("Existing");
  await submit.click();
  await modal
    .getByRole("alert")
    .filter({ hasText: "此名稱已存在，請輸入其他名稱。" })
    .waitFor();
  assert(await importName.evaluate((el) => el === document.activeElement));
  await importName.fill("Retry fixture");
  for (const message of [
    "Request failed with status code 503",
    "Network Error",
    "This upload is already in progress.",
    "This upload failed; start a new upload.",
  ]) {
    await submit.click();
    await modal
      .locator(".model-import-error")
      .filter({ hasText: message })
      .waitFor();
    const severity = message.startsWith("This upload") ? "warning" : "error";
    assert.equal(
      await modal.locator(".model-import-error").getAttribute("data-severity"),
      severity,
    );
    assert.equal(
      await modal.locator(".model-name-control input").inputValue(),
      "Retry fixture",
    );
  }
  await submit.click();
  await modal.waitFor({ state: "detached" });
  assert(imported);
  assert.equal(importIds.length, 5);
  assert.equal(new Set(importIds.slice(0, 4)).size, 1);
  assert.notEqual(importIds[0], importIds[4]);
  await item("SINGLE-Other member")
    .getByRole("button", { name: "重命名", exact: true })
    .click();
  const rename = page.locator(".workspace-model-action-modal");
  const renameName = rename.locator(".model-name-control input");
  await renameName.fill("");
  await rename.getByRole("button", { name: "儲存", exact: true }).click();
  await rename
    .getByRole("alert")
    .filter({ hasText: "請填寫模型名稱。" })
    .waitFor();
  assert(await renameName.evaluate((el) => el === document.activeElement));
  await renameName.fill("Existing");
  await rename.getByRole("button", { name: "儲存", exact: true }).click();
  await rename
    .getByRole("alert")
    .filter({ hasText: "此名稱已存在，請輸入其他名稱。" })
    .waitFor();
  assert(await renameName.evaluate((el) => el === document.activeElement));
  await rename.getByRole("button", { name: "取消", exact: true }).click();
  assert.equal(await item("SINGLE-Deleted").count(), 0);
  assert.equal(await page.getByText("包含已刪除").count(), 0);
  assert.equal(
    await page.getByRole("button", { name: "下載", exact: true }).count(),
    0,
  );
  assert.equal(
    await item("SINGLE-Frozen").locator(".stage-card-delete").count(),
    0,
  );
  assert.equal(
    await item("SINGLE-Frozen")
      .getByRole("button", { name: "編輯", exact: true })
      .count(),
    0,
  );
  await item("SINGLE-Frozen").getByText("已報名").waitFor();
  await item("SINGLE-Other member").locator(".stage-card-delete").click();
  await page.getByTestId("workspace-asset-delete-confirm").click();
  await item("SINGLE-Other member").waitFor({ state: "detached" });
  assert(removed);
  admin = true;
  await go("models");
  await item("SINGLE-Frozen").waitFor();
  assert.equal(await item("SINGLE-Deleted").count(), 0);
  await page.getByLabel("包含已刪除").check();
  await item("SINGLE-Deleted").waitFor();
  await item("SINGLE-Deleted").getByText("已刪除", { exact: true }).waitFor();
  assert.equal(
    await item("SINGLE-Deleted").locator(".stage-card-delete").count(),
    0,
  );
  assert.equal(
    await item("SINGLE-Deleted")
      .getByRole("button", { name: "編輯", exact: true })
      .count(),
    0,
  );
  assert.equal(
    await page.getByRole("button", { name: "下載", exact: true }).count(),
    0,
  );
  mkdirSync(".local", { recursive: true });
  await page.screenshot({ path: ".local/pg-schema-admin-deleted.png" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator(".rail-brand button[aria-expanded=true]").click();
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    true,
  );
  await page.screenshot({ path: ".local/pg-schema-admin-mobile.png" });
  await page.setViewportSize({ width: 1440, height: 900 });
  await go("tasks");
  for (const status of ["暫停", "派送中", "驗證中"])
    await page.getByText(status, { exact: true }).waitFor();
  assert.equal(await page.locator(".queue-status-progress").count(), 0);
  assert.deepEqual(errors, []);
  console.log(
    "PASS: official textual team ID, member delete of other member model, frozen/removed guard, admin deleted scope and explicit ZIP, dispatching/verifying/paused states, desktop and mobile.",
  );
} finally {
  await browser.close();
  await server.close();
}
