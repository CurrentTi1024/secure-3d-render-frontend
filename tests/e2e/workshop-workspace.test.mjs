import {
  fixtureRuntimeLimits,
  fixtureEditorLimits,
} from "./fixtures/media-policy.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { createServer } from "vite";
import { selectWorkspace } from "./fixtures/workspace-menu.mjs";
const server = await createServer({ server: { host: "127.0.0.1", port: 0 } });
await server.listen();
const browser = await chromium.launch(
  process.env.WORKSHOP_CHROMIUM
    ? { executablePath: process.env.WORKSHOP_CHROMIUM, headless: true }
    : { channel: "chrome", headless: true },
);
try {
  const page = await browser.newPage();
  const calls = [],
    errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const own = { canRead: true, canEdit: true, canSubmitRegistration: true },
    foreign = { canRead: true, canEdit: false, canSubmitRegistration: false },
    none = { canRead: false, canEdit: false, canSubmitRegistration: false };
  const workspaces = [
    { teamId: "owned-one", teamName: "Owned One", role: own },
    { teamId: "owned-two", teamName: "Owned Two", role: own },
    { teamId: "foreign-one", teamName: "Foreign", role: foreign },
  ];
  await page.route("**/api/**", async (route) => {
    const req = route.request(),
      path = new URL(req.url()).pathname,
      headers = await req.allHeaders();
    const selected = headers["x-team-id"];
    assert.equal(req.method(), "POST");
    assert.equal(headers.authorization, undefined);
    assert(!headers["x-workshop"]);
    calls.push({ path, selected });
    if (!path.endsWith("access/context"))
      assert(
        selected || headers["x-expected-team-id"] === "owned-one",
        "scope is chosen before any scoped request",
      );
    const data = path.endsWith("access/context")
      ? {
          runtimeLimits: fixtureRuntimeLimits,
          editorLimits: fixtureEditorLimits,
          actorNt: "test-admin",
          isAdmin: true,
          workspaces,
          activeTeamId: selected ?? "owned-one",
          permissions: selected === "foreign-one" ? foreign : own,
          libraryAdmin: true,
        }
      : path.endsWith("job/list")
        ? {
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
          }
        : { items: [], total: 0 };
    await route.fulfill({ json: { code: 0, message: "OK", data } });
  });
  const origin = server.resolvedUrls.local[0];
  await page.goto(origin + "models?lang=en-US");
  await page.getByRole("heading", { name: "My models" }).waitFor();
  assert.equal(
    await page
      .getByTestId("workspace-team-trigger")
      .getAttribute("data-workspace-id"),
    "owned-one",
  );
  const assetListFor = (team) =>
    page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname.endsWith("asset/list") &&
        response.request().headers()["x-team-id"] === team,
    );
  const foreignAssets = assetListFor("foreign-one");
  await selectWorkspace(page, "foreign-one");
  await page.waitForURL(/teamId=foreign-one/);
  await foreignAssets;
  await page.getByRole("heading", { name: "My models" }).waitFor();
  assert.equal(
    await page
      .getByRole("button", { name: "Import model", exact: true })
      .count(),
    0,
  );
  assert(
    await page
      .getByRole("button", { name: "3D editor", exact: true })
      .isDisabled(),
  );
  assert(
    calls.some(
      (c) => c.path.endsWith("asset/list") && c.selected === "foreign-one",
    ),
  );
  const ownedAssets = assetListFor("owned-two");
  await selectWorkspace(page, "owned-two");
  await page.waitForURL(/teamId=owned-two/);
  await ownedAssets;
  await page
    .getByRole("button", { name: "Import model", exact: true })
    .waitFor();
  assert(
    calls.some(
      (c) => c.path.endsWith("asset/list") && c.selected === "owned-two",
    ),
  );
  await page.goto(origin + "?teamId=owned-two&lang=en-US");
  await page
    .getByRole("button", { name: "Import a work area model", exact: true })
    .click();
  await page.waitForURL(/\/models\?import=1&lang=en-US&teamId=owned-two/);
  await page.locator(".model-import-modal").waitFor();
  await page
    .locator(".model-import-modal")
    .getByRole("button", { name: "Cancel", exact: true })
    .click();
  await page.waitForURL(/\/models\?lang=en-US&teamId=owned-two/);
  await page.goto(origin + "editor/new?teamId=foreign-one&lang=en-US");
  await page
    .getByRole("heading", { name: "Something went wrong. Try again." })
    .waitFor();
  assert.equal(await page.locator(".stage-assembly-editor").count(), 0);
  assert.deepEqual(errors, []);
  console.log(
    "PASS: multi-team chooser defaults first authorized team; admin foreign team read-only, own team editable, editor route denied across teams.",
  );
} finally {
  await browser.close();
  await server.close();
}
