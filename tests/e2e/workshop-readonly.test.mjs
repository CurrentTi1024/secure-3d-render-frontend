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
let frozenGlobal = false;
let frozenTeam = "foreign-one";
let largeMenu = true;
let noOwn = false;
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
const workspaces = () => {
  const base =
    actor === "admin"
      ? [
          { teamId: "foreign-one", teamName: "Foreign team", role: delegated },
          ...(!noOwn
            ? [{ teamId: "owned-two", teamName: "Owned team", role: own }]
            : []),
          ...(largeMenu
            ? Array.from({ length: 73 }, (_, i) => ({
                teamId: "team-" + (i + 3),
                teamName: "Workshop Team " + String(i + 3).padStart(2, "0"),
                role: delegated,
              }))
            : []),
        ]
      : actor === "none"
        ? []
        : [{ teamId: "owned-two", teamName: "Owned team", role: own }];
  return base.map((w) => {
    const readOnly =
      actor !== "admin" && (frozenGlobal || w.teamId === frozenTeam);
    return {
      ...w,
      readOnly,
      role: readOnly
        ? { canRead: true, canEdit: false, canSubmitRegistration: false }
        : w.role,
    };
  });
};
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
        ? noOwn
          ? "foreign-one"
          : "owned-two"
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
      const selectedTeam = list.find((w) => w.teamId === active);
      const permission = selectedTeam?.role;
      const readOnly = selectedTeam?.readOnly ?? false;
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
            ? "Alexandria Very Long Department Administrator Name"
            : actor === "member"
              ? "王小明"
              : actor === "multi"
                ? "Multi Member"
                : null,
        isAdmin: actor === "admin",
        workspaces: list,
        activeTeamId: active || null,
        permissions:
          noOwn && !selected && !readOnly
            ? { ...permission, canEdit: false, canSubmitRegistration: false }
            : permission || denied,
        readOnly,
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
  const countMutations = () =>
    calls.filter(
      (c) =>
        !/access\/context|asset\/list|job\/list|job\/detail|asset\/preview|library|config\/list/u.test(
          c.path,
        ),
    ).length;
  await page.goto(home("owned-two", "zh-TW"));
  await step4.waitFor();
  await page.screenshot({ path: ".local/normal-workbench-zh-TW.png" });
  await scope.click();
  const menu = page.getByTestId("workspace-team-popover");
  await menu.waitFor();
  assert.equal(await menu.getByRole("option").count(), 75);
  assert.equal(await menu.locator(".workspace-person").count(), 0);
  const search = menu.locator("input[type=search]");
  await search.fill("Workshop Team 75");
  assert.equal(await menu.getByRole("option").count(), 1);
  await search.fill("");
  assert.equal(await menu.getByRole("option").count(), 75);
  await page.keyboard.press("Escape");
  const name = page.locator(".workspace-actor-name");
  const ab = await badge.boundingBox();
  const nb = await name.boundingBox();
  assert(
    ab && nb && nb.x + nb.width <= ab.x + 1,
    "name must not overlap admin badge",
  );
  await scope.click();
  await menu.waitFor();
  await page.waitForTimeout(180);
  await page.screenshot({ path: ".local/readonly-team-dropdown-zh-TW.png" });
  await menu.locator('[data-workspace-id="foreign-one"]').click();
  await page.waitForURL(/teamId=foreign-one/);
  await step4.waitFor();
  assert.equal(await page.getByTestId("workspace-readonly-home").count(), 0);
  assert.equal(await page.getByTestId("workspace-readonly-badge").count(), 0);
  assert.equal(await page.locator("a.workbench-registration-link").count(), 0);
  // A selected foreign frozen team remains writable for admins, but may not submit.
  await goto("/generate/text", "foreign-one", "zh-TW");
  await page.locator(".generation-submit").waitFor();
  frozenGlobal = true;
  await goto("/library/upload", "foreign-one", "zh-TW");
  await page.locator(".library-admin-form").waitFor();
  assert.equal(await page.getByTestId("workspace-readonly-badge").count(), 0);
  await goto("/", "foreign-one", "zh-TW");
  await step4.waitFor();
  assert.equal(await page.locator("a.workbench-registration-link").count(), 0);
  assert.equal(await page.getByTestId("workspace-readonly-home").count(), 0);
  await goto("/", "owned-two", "zh-TW");
  await page.locator("a.workbench-registration-link").waitFor();
  assert.equal(await page.getByTestId("workspace-readonly-badge").count(), 0);
  await page.screenshot({
    path: ".local/admin-global-frozen-writable-zh-TW.png",
  });
  // Test real member's frozen workspace, using the server's effective flags.
  actor = "member";
  frozenGlobal = false;
  frozenTeam = "owned-two";
  await goto("/", "owned-two", "zh-TW");
  await page.getByTestId("workspace-readonly-home").waitFor();
  await page.getByTestId("workspace-readonly-badge").waitFor();
  assert.equal(await page.locator(".readonly-recent").count(), 0);
  const readonlyHome = page.getByTestId("workspace-readonly-home");
  assert.equal(await readonlyHome.locator(".workbench-step").count(), 4);
  const blocked = readonlyHome.locator("button[aria-disabled=true]");
  assert.equal(await blocked.count(), 6);
  // Inspect the actual computed colors, not just CSS classes or a static screenshot.
  const browse = readonlyHome.locator("button[data-browse-entry=true]");
  assert.equal(await browse.count(), 3);
  const mode = readonlyHome.locator(".readonly-home-mode");
  const count = readonlyHome.locator(".workbench-step-count");
  const checkBadges = async () => {
    const [a, b] = await Promise.all([mode.boundingBox(), count.boundingBox()]);
    assert(
      a && b && Math.abs(a.y - b.y) <= 1 && Math.abs(a.height - b.height) <= 1,
      "Read-only and four-step badges must share the same alignment and height",
    );
  };
  const ink = async (button, pseudo) =>
    button.evaluate((el, pseudo) => {
      const style = getComputedStyle(el, pseudo || null);
      const lum = (rgb) => {
        const channels = rgb
          .match(/[\d.]+/g)
          .slice(0, 3)
          .map(Number)
          .map((v) => {
            v /= 255;
            return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
          });
        return (
          channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722
        );
      };
      const values = [lum(style.color), lum(style.backgroundColor)].sort(
        (a, b) => a - b,
      );
      return {
        ratio: (values[1] + 0.05) / (values[0] + 0.05),
        color: style.color,
        background: style.backgroundColor,
        content: style.content,
      };
    }, pseudo);
  await checkBadges();
  const checkContrast = async (button, label, pseudo) => {
    const result = await ink(button, pseudo);
    assert(result.ratio >= 4.5, label + " contrast " + JSON.stringify(result));
    return result;
  };
  for (const [group, name] of [
    [blocked, "locked"],
    [browse, "browse"],
  ]) {
    for (let i = 0; i < (await group.count()); i++) {
      const button = group.nth(i);
      await page.mouse.move(0, 0);
      await page.locator(".workbench-heading h1").click();
      await page.waitForTimeout(220);
      const rest = await checkContrast(button, name + " rest " + i);
      await button.hover();
      await page.waitForTimeout(220);
      const hover = await checkContrast(button, name + " hover " + i);
      if (name === "locked") {
        assert.equal(
          await button.getAttribute("data-blocked-reason"),
          "僅供瀏覽，無法操作。",
        );
        const tip = await checkContrast(button, "hover tooltip", "::after");
        assert(tip.content.includes("僅供瀏覽，無法操作。"));
        assert.notEqual(hover.color, "rgb(255, 255, 255)");
      } else {
        assert.equal(rest.color, "rgb(255, 255, 255)");
        assert.equal(rest.background, "rgb(19, 87, 172)");
        assert.equal(hover.color, "rgb(255, 255, 255)");
        assert.equal(hover.background, "rgb(13, 67, 142)");
      }
      await page.mouse.down();
      await page.waitForTimeout(180);
      await checkContrast(button, name + " active " + i);
      await page.mouse.move(0, 0);
      await page.mouse.up();
      await button.focus();
      await page.keyboard.press("Shift+Tab");
      await page.keyboard.press("Tab");
      assert(
        await button.evaluate((el) => el.matches(":focus-visible")),
        name + " keyboard focus",
      );
      await page.waitForTimeout(220);
      await checkContrast(button, name + " focus " + i);
    }
  }
  await page.locator(".workbench-heading h1").click();
  await blocked.nth(2).hover();
  await page.waitForTimeout(220);
  await page.screenshot({ path: ".local/readonly-hover-contrast-zh-TW.png" });
  await page.mouse.move(0, 0);

  const currentUrl = page.url();
  const beforeMutations = countMutations();
  await blocked.first().focus();
  await blocked.first().press("Enter");
  await page.locator(".workshop-api-toast.warning").waitFor();
  assert(
    (await page.locator(".workshop-api-toast.warning").innerText()).includes(
      "僅供瀏覽，無法操作。",
    ),
  );
  assert.equal(page.url(), currentUrl);
  await page.screenshot({ path: ".local/readonly-disabled-toast-zh-TW.png" });
  await page.locator(".workshop-api-toast button").click();
  await blocked.nth(1).press("Space");
  await blocked.last().click({ force: true });
  assert.equal(page.url(), currentUrl);
  assert.equal(countMutations(), beforeMutations);
  await readonlyHome.locator("button[data-tool-tone=library]").first().click();
  await page.locator(".stage-catalog").waitFor();
  await goto("/", "owned-two", "zh-TW");
  await page.getByTestId("workspace-readonly-home").waitFor();
  assert.equal(
    await page.locator(".rail-links button[title='Text to CAD']").count(),
    0,
  );
  await page.waitForTimeout(200);
  await page.screenshot({ path: ".local/readonly-home-zh-TW.png" });
  await goto("/models", "owned-two", "zh-TW");
  await page.getByTestId("workspace-readonly-badge").waitFor();
  await page.locator(".stage-catalog").waitFor();
  assert.equal(
    await page
      .locator(".stage-card-delete,.assembly-pick,.stage-catalog-actions")
      .count(),
    0,
  );
  await page.waitForTimeout(200);
  await page.screenshot({ path: ".local/readonly-models-zh-TW.png" });
  await goto("/tasks", "owned-two", "zh-TW");
  await page.getByTestId("workspace-readonly-badge").waitFor();
  await page.waitForTimeout(200);
  await page.screenshot({ path: ".local/readonly-tasks-zh-TW.png" });
  for (const route of [
    "/generate/text",
    "/generate/image",
    "/editor/new",
    "/registration",
    "/workshop-live-demo.html",
  ]) {
    await goto(route, "owned-two", "zh-TW");
    await page.getByTestId("workspace-readonly-home").waitFor();
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator(".rail-brand button[aria-expanded=true]").click();
  await page.waitForTimeout(200);
  await checkBadges();
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await page.screenshot({ path: ".local/readonly-mobile-zh-TW.png" });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForLoadState("networkidle");
  frozenGlobal = true;
  await goto("/library/upload", "owned-two", "zh-TW");
  await page.locator(".stage-catalog").waitFor();
  assert.equal(
    await page
      .locator(".library-admin-form,.stage-catalog-heading button.primary")
      .count(),
    0,
  );
  await page.getByTestId("workspace-readonly-badge").waitFor();
  await page.waitForLoadState("networkidle");
  actor = "none";
  await goto("/", "", "zh-TW");
  await page.getByTestId("workspace-eligibility-page").waitFor();
  await goto("/library", "", "zh-TW");
  await page.getByTestId("workspace-eligibility-page").waitFor();
  assert.equal(await page.locator(".rail-links").count(), 0);
  actor = "admin";
  frozenGlobal = false;
  frozenTeam = "none";
  noOwn = true;
  largeMenu = false;
  await page.goto(home(undefined, "en-US"));
  await page.getByTestId("workspace-readonly-home").waitFor();
  assert.equal(await page.getByTestId("workspace-readonly-badge").count(), 0);
  await scope.click();
  await menu.locator('[data-workspace-id="foreign-one"]').click();
  await page.waitForURL(/teamId=foreign-one/);
  await step4.waitFor();
  assert.equal(await page.getByTestId("workspace-readonly-home").count(), 0);
  // Writable home must satisfy the same paint checks, including the final submit CTA.
  noOwn = false;
  await page.goto(home("owned-two", "zh-TW"));
  await page.locator("a.workbench-registration-link").waitFor();
  const enabled = page.locator(
    ".workbench-steps .step-actions :is(button:not(:disabled),a)",
  );
  for (let i = 0; i < (await enabled.count()); i++) {
    const button = enabled.nth(i);
    await page.mouse.move(0, 0);
    await page.locator(".workbench-heading h1").click();
    await page.waitForTimeout(220);
    await checkContrast(button, "normal default " + i);
    await button.hover();
    await page.waitForTimeout(220);
    await checkContrast(button, "normal hover " + i);
    await page.mouse.down();
    await page.waitForTimeout(180);
    await checkContrast(button, "normal active " + i);
    await page.mouse.move(0, 0);
    await page.mouse.up();
    await button.focus();
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Tab");
    assert(
      await button.evaluate((el) => el.matches(":focus-visible")),
      "normal keyboard focus",
    );
    await page.waitForTimeout(220);
    await checkContrast(button, "normal focus " + i);
  }
  console.log(
    "PASS readonly scope, direct-route safety, 75-team dropdown, admin explicit selection",
  );
} finally {
  await browser.close();
  await new Promise((resolve) => server.httpServer.close(resolve));
}
