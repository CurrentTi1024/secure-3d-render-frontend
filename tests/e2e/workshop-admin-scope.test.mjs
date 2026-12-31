import {
  fixtureRuntimeLimits,
  fixtureEditorLimits,
} from "./fixtures/media-policy.mjs";
import { framePngFor } from "./fixtures/render-frame.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { preview } from "vite";
import { mkdirSync } from "node:fs";
import { teamTrigger, selectWorkspace } from "./fixtures/workspace-menu.mjs";

// Built production UI; all HTTP responses in this fixture are synthetic.
const server = await preview({ preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch(
  process.env.WORKSHOP_CHROMIUM
    ? { executablePath: process.env.WORKSHOP_CHROMIUM, headless: true }
    : { channel: "chrome", headless: true },
);
const origin = "http://127.0.0.1:" + server.httpServer.address().port;
const png64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAAAAABX3VL4AAAADElEQVR4nGP4zwAEAAUBAQC7GRCuAAAAAElFTkSuQmCC";
const calls = [],
  errors = [];
let actor = "admin";
const denied = { canRead: false, canEdit: false, canSubmitRegistration: false };
const own = { canRead: true, canEdit: true, canSubmitRegistration: true };
const delegated = {
  canRead: true,
  canEdit: true,
  canSubmitRegistration: false,
};
const judge = { canRead: true, canEdit: false, canSubmitRegistration: false };
const summary = {
  uploading: 0,
  upload_failed: 0,
  queued: 0,
  running: 0,
  pending_review: 0,
  failed: 0,
  saved: 0,
  discarded: 0,
};
const date = "2026-12-23T01:25:00Z";
const workspaces = () =>
  actor === "admin"
    ? [
        { teamId: "foreign-one", teamName: "Foreign team", role: delegated },
        { teamId: "owned-two", teamName: "Owned team", role: own },
      ]
    : actor === "member"
      ? [{ teamId: "owned-two", teamName: "Owned team", role: own }]
      : actor === "multi"
        ? [
            { teamId: "owned-one", teamName: "First team", role: own },
            { teamId: "owned-two", teamName: "Owned team", role: own },
          ]
        : actor === "none"
          ? []
          : [{ teamId: "foreign-one", teamName: "Foreign team", role: judge }];
const model = (team, kind = "single", revision = 0, name) => ({
  id: kind + "-" + team,
  kind,
  source: kind === "assembly" ? "assembly" : "upload",
  name:
    name ||
    (kind === "assembly" ? "ASSEMBLY-" : "SINGLE-") +
      (team === "foreign-one"
        ? "Foreign assembly asset"
        : "Own assembly asset"),
  format: kind === "assembly" ? "scene" : "glb",
  revision,
  dimensionsMm: [100, 100, 100],
  locked: false,
  editable: true,
  calibrated: true,
  createdAt: date,
  updatedAt: date,
  controls: [],
  links: [],
});
let renamed = false;
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("**/api/**", async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    const headers = await req.allHeaders();
    const selected = headers["x-team-id"];
    const active =
      selected ||
      (actor === "member" || actor === "admin"
        ? "owned-two"
        : actor === "multi"
          ? "owned-one"
          : actor === "judge"
            ? "foreign-one"
            : undefined);
    const data = req.postDataJSON() ?? {};
    calls.push({ path, selected, actor, data });
    assert.equal(req.method(), "POST");
    assert.equal(headers.authorization, undefined);
    assert(
      !headers["x-workshop"] &&
        !headers["x-role"] &&
        !headers["x-workshop-role"],
    );
    const ok = (value) =>
      route.fulfill({
        json: { code: 0, message: "OK", data: value },
      });
    if (path.endsWith("access/context")) {
      const list = workspaces();
      const permission = list.find((w) => w.teamId === active)?.role;
      if (selected && !permission)
        return route.fulfill({
          status: 403,
          json: { code: 403, message: "Forbidden.", data: null },
        });
      return ok({
        runtimeLimits: fixtureRuntimeLimits,
        editorLimits: fixtureEditorLimits,
        actorNt:
          actor === "admin"
            ? "ADMIN001"
            : actor === "member"
              ? "MEMBER002"
              : actor === "multi"
                ? "MULTI004"
                : actor === "none"
                  ? "UNQUALIFIED005"
                  : "JUDGE003",
        actorName:
          actor === "admin"
            ? "Alex Admin"
            : actor === "member"
              ? "王小明"
              : actor === "multi"
                ? "Multi Member"
                : null,
        isAdmin: actor === "admin",
        workspaces: list,
        activeTeamId: active || null,
        permissions: permission || denied,
        libraryAdmin: actor === "admin",
      });
    }
    if (
      path.endsWith("robot-library/list") ||
      (path.endsWith("asset/list") && data.scope === "library")
    )
      return ok({
        items: [],
        total: 0,
        categories: [],
        vendors: [],
        vendorFacets: [],
      });
    assert(active, "No implicit admin workspace request");
    assert(
      workspaces().some((w) => w.teamId === active),
      "Target must be an authorized workspace",
    );
    if (actor === "admin")
      assert.equal(
        selected ?? headers["x-expected-team-id"],
        active,
        "Admin operations require selected or expected workspace header",
      );
    if (path.endsWith("asset/list")) {
      if (data.scope !== "single" && data.scope !== "assembly")
        return ok({ items: [], total: 0 });
      const item =
        active === "foreign-one" && data.scope === "single" && renamed
          ? model(active, data.scope, 1, "SINGLE-Renamed by admin")
          : model(active, data.scope);
      return ok({ items: [item], total: 1 });
    }
    if (path.endsWith("asset/preview"))
      return route.fulfill({
        contentType: "image/png",
        body: Buffer.from(png64, "base64"),
      });
    if (path.endsWith("asset/rename")) {
      assert.equal(actor, "admin");
      assert.equal(selected, "foreign-one");
      assert.equal(data.assetId, "single-foreign-one");
      assert.equal(data.expectedRevision, 0);
      assert.equal(data.name, "Renamed by admin");
      renamed = true;
      return ok({ id: data.assetId, revision: 1 });
    }
    if (path.endsWith("job/list")) return ok({ items: [], total: 0, summary });
    if (path.endsWith("job/text-create") && typeof data.prompt === "string") {
      assert.equal(actor, "admin");
      assert.equal(selected, "foreign-one");
      assert.equal(data.name, "Admin generated");
      assert.equal(data.prompt, "## Build a test support");
      return ok({ jobId: "job-foreign", attemptNo: 1, phase: "queued" });
    }
    if (path.endsWith("job/text-create")) {
      assert.equal(actor, "admin");
      assert.equal(selected, "foreign-one");
      assert.equal(data.messages[0].content, "Build a test support");
      return ok(
        data.messages.at(-1).content === "y"
          ? {
              stage: "passed",
              passed: true,
              feedback: "",
            }
          : {
              stage: "confirm",
              passed: false,
              feedback: "## Build a test support",
            },
      );
    }
    if (path.endsWith("job/detail")) {
      assert.equal(selected, "foreign-one");
      assert.equal(data.jobId, "job-foreign");
      return ok({
        jobId: data.jobId,
        sourceType: "text",
        name: "SINGLE-Admin generated",
        phase: "running",
        attemptNo: 1,
        createdBy: "ADMIN001",
        createdAt: date,
        updatedAt: date,
      });
    }
    if (path.endsWith("editor/open")) {
      assert.equal(selected, "foreign-one");
      assert.equal(data.assetId, "single-foreign-one");
      const asset = model(
        active,
        "single",
        renamed ? 1 : 0,
        renamed ? "SINGLE-Renamed by admin" : undefined,
      );
      return ok({
        asset,
        editable: true,
        sources: [asset],
        scene: {
          schemaVersion: 1,
          instances: [
            {
              id: "fixture-instance",
              assetId: asset.id,
              assetRevision: asset.revision,
              name: asset.name,
              dimensionsMm: [100, 100, 100],
              positionMm: [0, 0, 0],
              rotationDeg: [0, 0, 0],
              joints: {},
            },
          ],
        },
      });
    }
    if (path.endsWith("editor/frame"))
      return ok({
        frameSeq: data.frameSeq,
        imageBase64: framePngFor(data.viewport),
        view: data.view,
        originalTriangles: 10,
        renderedTriangles: 10,
        approximate: false,
        spanMm: 500,
        centerMm: [0, 0, 0],
        azimuth: 45,
        elevation: 30,
        selected: data.selected,
      });
    throw Error("Unexpected fixture request " + path);
  });

  const home = (team, lang = "en-US") =>
    origin + "/?lang=" + lang + (team ? "&teamId=" + team : "");
  const goto = (path, team, lang = "en-US") =>
    page.goto(
      origin + path + "?lang=" + lang + (team ? "&teamId=" + team : ""),
    );
  const scope = teamTrigger(page);
  mkdirSync(".local", { recursive: true });
  const step4 = page.locator(".workbench-step[data-step='04']");
  const badge = page.locator(".workspace-admin-badge");
  const waitForApi = (name, team) =>
    page.waitForResponse(
      (r) =>
        new URL(r.url()).pathname.endsWith(name) &&
        r.request().headers()["x-team-id"] === team,
    );
  await page.goto(home());
  await step4.locator("a").waitFor();
  assert.equal(await scope.getAttribute("data-workspace-id"), "owned-two");
  assert.match(
    await page.getByTestId("workspace-current-badge").innerText(),
    /Owned team/u,
  );
  await scope.focus();
  await scope.press("ArrowDown");
  await page
    .getByRole("option", { name: "Foreign team", exact: true })
    .waitFor();
  await page
    .getByRole("option", { name: "Foreign team", exact: true })
    .press("Enter");
  // The admin badge already exists before switching. Wait for the selected
  // workspace to be committed to the rendered UI, not just the key event.
  await scope.and(page.locator('[data-workspace-id="foreign-one"]')).waitFor();
  await badge.waitFor();
  assert.equal(await scope.getAttribute("data-workspace-id"), "foreign-one");
  assert.equal(
    await page.locator(".workspace-actor-nt").innerText(),
    "ADMIN001",
  );
  assert.equal(
    await page.locator(".workspace-actor-name").innerText(),
    "Alex Admin",
  );
  assert.equal(await badge.innerText(), "Admin");
  await step4.locator("a").waitFor({ state: "detached" });
  assert.equal(await step4.locator("a").count(), 0);
  assert.match(await step4.innerText(), /Only team members can register/u);

  await page.waitForTimeout(200);
  await page.screenshot({ path: ".local/roster-admin-desktop.png" });
  await scope.click();
  await page.getByTestId("workspace-team-popover").waitFor();
  await page.waitForTimeout(200);
  await page.screenshot({ path: ".local/roster-admin-menu-desktop.png" });
  await page
    .getByRole("option", { name: "Foreign team", exact: true })
    .press("Escape");
  await page
    .getByTestId("workspace-team-popover")
    .waitFor({ state: "detached" });
  assert.equal(await page.getByTestId("workspace-team-popover").count(), 0);
  // The administrative context stays readable on a compact touchscreen.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator(".rail-brand button[aria-expanded=true]").click();
  const selectorBounds = await scope.boundingBox();
  const badgeBounds = await badge.boundingBox();
  const languageBounds = await page
    .locator(".workshop-locale-select")
    .boundingBox();
  for (const [label, box] of [
    ["team selector", selectorBounds],
    ["admin badge", badgeBounds],
    ["language selector", languageBounds],
  ]) {
    assert(
      box &&
        box.x >= 0 &&
        box.x + box.width <= 390 &&
        box.y >= 0 &&
        box.y + box.height <= 844,
      label + " must remain in viewport",
    );
  }
  await scope.click();
  const menuBox = await page
    .getByTestId("workspace-team-popover")
    .boundingBox();
  assert(
    menuBox &&
      menuBox.x >= 0 &&
      menuBox.x + menuBox.width <= 390 &&
      menuBox.y >= 0 &&
      menuBox.y + menuBox.height <= 844,
  );
  await page.waitForTimeout(200);
  await page.screenshot({ path: ".local/roster-admin-mobile.png" });
  await page
    .getByRole("option", { name: "Foreign team", exact: true })
    .press("Escape");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.locator(".rail-brand button[aria-expanded=false]").click();
  // Confirm the desktop text occupies two readable lines, and capture the default locale.
  const nameBox = await page.locator(".workspace-actor-name").boundingBox();
  const ntBox = await page.locator(".workspace-actor-nt").boundingBox();
  const cardBox = await page
    .getByTestId("workspace-rail-identity")
    .boundingBox();
  assert(
    nameBox.height < 20 && ntBox.height < 20 && cardBox.height < 150,
    "Compact identity lines must not wrap vertically",
  );
  await page.goto(home("foreign-one", "zh-TW"));
  await scope.waitFor();
  await page.waitForTimeout(200);
  await page.screenshot({ path: ".local/roster-admin-zh-TW-desktop.png" });
  await scope.click();
  await page.waitForTimeout(200);
  await page.screenshot({ path: ".local/roster-admin-menu-zh-TW-desktop.png" });
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator(".rail-brand button[aria-expanded=true]").click();
  await scope.click();
  await page.waitForTimeout(200);
  await page.screenshot({ path: ".local/roster-admin-zh-TW-mobile.png" });
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(home("foreign-one"));
  await scope.waitFor();
  // Switching while drafting clears the old team's draft and intent state.
  await page
    .locator(".rail-links")
    .getByRole("button", { name: "Text to CAD", exact: true })
    .click();
  await page
    .locator(".generation-text textarea")
    .fill("Old team unsaved prompt");
  await page.locator(".generation-text input").first().fill("Unsaved");
  await selectWorkspace(page, "owned-two");
  await page.waitForURL(/teamId=owned-two/);
  await page.locator(".generation-text textarea").waitFor();
  assert.equal(
    await page.locator(".generation-text textarea").inputValue(),
    "",
  );
  assert.equal(
    await page.locator(".generation-text input").first().inputValue(),
    "",
  );

  // Actual acting admin bearer plus explicit workspace on the submitted job.
  await selectWorkspace(page, "foreign-one");
  await page.waitForURL(/teamId=foreign-one/);
  await page.locator(".generation-text textarea").fill("Build a test support");
  await page.locator(".generation-text input").first().fill("Admin generated");
  const job = waitForApi("job/text-create", "foreign-one");
  await page.locator(".generation-text button.primary").click();
  await job;
  await page.getByTestId("prompt-confirm").click();
  await page.waitForURL(/\/tasks\?/u);

  const status = waitForApi("job/detail", "foreign-one");
  await goto("/tasks/job-foreign", "foreign-one");
  await status;
  await page.locator("dialog[open]").waitFor();
  await page.keyboard.press("Escape");
  await page.locator("dialog[open]").waitFor({ state: "detached" });
  await selectWorkspace(page, "owned-two");
  await page.waitForURL(
    (url) =>
      url.pathname === "/tasks" &&
      url.searchParams.get("teamId") === "owned-two",
  );
  assert(
    !calls.some(
      (c) => c.path.endsWith("job/detail") && c.selected === "owned-two",
    ),
  );

  // The foreign workspace can be edited, not submitted on behalf.
  await goto("/models", "foreign-one");
  await page.getByRole("button", { name: "Rename", exact: true }).click();
  const rename = page.getByRole("dialog", { name: "Rename" });
  await rename.locator("input").fill("Renamed by admin");
  const renamedResponse = waitForApi("asset/rename", "foreign-one");
  await rename.getByRole("button", { name: "Save", exact: true }).click();
  await renamedResponse;
  await rename.waitFor({ state: "detached" });
  await page.getByText("SINGLE-Renamed by admin", { exact: true }).waitFor();

  const open = waitForApi("editor/open", "foreign-one");
  await goto("/editor/models/single-foreign-one", "foreign-one");
  await open;
  await page.locator('[data-frame-bitmap="composite"]').waitFor();
  assert.match(await badge.innerText(), /ADMIN001/u);
  assert.match(
    await page.locator(".workspace-scope-target").innerText(),
    /Foreign team/u,
  );
  await goto("/models/assemblies", "foreign-one");
  await page
    .getByRole("button", { name: "Import model", exact: true })
    .waitFor();
  assert.equal(await page.locator("button.assembly-pick").count(), 0);

  await goto("/registration", "foreign-one");
  await page
    .getByRole("heading", { name: "Something went wrong. Try again." })
    .waitFor();

  await goto("/library", "foreign-one");
  await page
    .getByRole("heading", { name: "Robot Library", exact: true })
    .waitFor();
  // The heading may render before the authenticated catalog capability resolves.
  await page.locator(".stage-catalog-heading button.primary").waitFor();

  // An admin who is actually a member of this team can submit their own entry.
  await page.goto(home("owned-two"));
  await step4.locator("a").waitFor();
  assert.equal(
    new URL(
      await step4.locator("a").getAttribute("href"),
      origin,
    ).searchParams.get("teamId"),
    "owned-two",
  );
  await goto("/models/assemblies", "owned-two");
  await page.locator("button.assembly-pick").click();
  const ownEntry = page.locator("a.assembly-pick");
  await ownEntry.waitFor();
  assert.equal(
    new URL(await ownEntry.getAttribute("href"), origin).searchParams.get(
      "teamId",
    ),
    "owned-two",
  );
  await page.goto(home("foreign-one", "zh-TW"));
  await step4.waitFor();
  assert.match(await step4.innerText(), /僅隊伍成員可報名/u);

  // The synthetic identity changes synchronously; finish the previous page's
  // requests before switching this fixture to a different logged-in actor.
  await page.waitForLoadState("networkidle");
  actor = "member";
  // Force a document navigation, not a same-URL/hash SPA cache transition.
  await page.goto("about:blank");
  await page.goto(home());
  await step4.locator("a").waitFor();
  assert.equal(await badge.count(), 0);
  assert.equal(await scope.count(), 0);
  assert.equal(
    await page.locator(".workspace-actor-name").innerText(),
    "王小明",
  );
  assert.equal(
    await page.locator(".workspace-actor-nt").innerText(),
    "MEMBER002",
  );
  assert.equal(
    await page
      .getByTestId("workspace-team-static")
      .getAttribute("data-workspace-id"),
    "owned-two",
  );
  await page.waitForTimeout(200);
  await page.screenshot({ path: ".local/roster-member-desktop.png" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator(".rail-brand button[aria-expanded=true]").click();
  await page.waitForTimeout(200);
  await page.screenshot({ path: ".local/roster-member-mobile.png" });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForLoadState("networkidle");
  actor = "multi";
  await page.goto(home());
  await step4.locator("a").waitFor();
  assert.equal(await scope.getAttribute("data-workspace-id"), "owned-one");
  assert.match(
    await page.getByTestId("workspace-current-badge").innerText(),
    /First team/u,
  );
  assert.equal(
    await page.locator(".workspace-actor-nt").innerText(),
    "MULTI004",
  );
  await scope.click();
  await page.getByRole("option", { name: "First team", exact: true }).waitFor();
  await page.waitForTimeout(200);
  await page.screenshot({ path: ".local/roster-multi-desktop.png" });
  await page
    .getByRole("option", { name: "First team", exact: true })
    .press("End");
  assert.equal(
    await page
      .getByRole("option", { name: "Owned team", exact: true })
      .evaluate((el) => el === document.activeElement),
    true,
  );
  await page
    .getByRole("option", { name: "Owned team", exact: true })
    .press("Enter");
  await page.waitForURL(/teamId=owned-two/);
  await scope.and(page.locator('[data-workspace-id="owned-two"]')).waitFor();
  await step4.locator("a").waitFor();
  assert.equal(await scope.getAttribute("data-workspace-id"), "owned-two");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator(".rail-brand button[aria-expanded=true]").click();
  await scope.click();
  await page.getByTestId("workspace-team-popover").waitFor();
  await page.waitForTimeout(200);
  await page.screenshot({ path: ".local/roster-multi-mobile.png" });
  await page
    .getByRole("option", { name: "Owned team", exact: true })
    .press("Escape");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForLoadState("networkidle");
  actor = "none";
  const beforeNone = calls.length;
  await goto("/generate/text");
  await page
    .getByRole("heading", {
      name: "No current competition eligibility",
      exact: true,
    })
    .waitFor();
  assert.equal(await page.getByTestId("workspace-team-trigger").count(), 0);
  assert.equal(await page.locator(".workspace-actor-name").count(), 0);
  assert.equal(
    await page.locator(".workspace-actor-nt").innerText(),
    "UNQUALIFIED005",
  );
  assert.equal(await page.locator(".generation-text").count(), 0);
  assert.equal(
    await page.locator("nav, .workspace-crumb, .rail, a, button").count(),
    0,
  );
  assert(
    calls.slice(beforeNone).every((c) => c.path.endsWith("access/context")),
  );
  await page.screenshot({ path: ".local/roster-none-desktop.png" });
  assert(
    (await page.locator(".workspace-unavailable").boundingBox()).height < 510,
    "Eligibility card must remain compact",
  );
  for (const route of [
    "/library",
    "/library/upload",
    "/tasks",
    "/editor/new",
    "/models",
    "/registration",
    "/workshop-live-demo.html",
  ]) {
    await goto(route);
    await page.getByTestId("workspace-eligibility-page").waitFor();
    assert.equal(
      await page.locator("nav, .workspace-crumb, .rail, a, button").count(),
      0,
    );
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: ".local/roster-none-mobile.png" });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForLoadState("networkidle");
  actor = "judge";
  await goto("/models", "foreign-one");
  await page.getByRole("heading", { name: "My models" }).waitFor();
  assert.equal(
    await page
      .getByRole("button", { name: "Import model", exact: true })
      .count(),
    0,
  );
  await goto("/editor/models/single-foreign-one", "foreign-one");
  await page
    .getByRole("heading", { name: "Something went wrong. Try again." })
    .waitFor();
  await goto("/generate/text", "foreign-one");
  await page
    .getByRole("heading", { name: "Something went wrong. Try again." })
    .waitFor();
  await goto("/registration", "foreign-one");
  await page
    .getByRole("heading", { name: "Something went wrong. Try again." })
    .waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "PASS built Chromium: explicit admin team select, actual actor and headers, reset across scopes, foreign generation/asset/editor and global library, denied cross-team registration, own member permission and read-only judge.",
  );
} finally {
  await browser.close();
  await new Promise((resolve) => server.httpServer.close(resolve));
}
