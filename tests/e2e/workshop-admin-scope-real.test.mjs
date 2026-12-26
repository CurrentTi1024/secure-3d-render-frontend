import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import { preview } from "vite";
import { teamTrigger, selectWorkspace } from "./fixtures/workspace-menu.mjs";

// Explicit disposable loopback fixture only. Never run against staging/PROD.
const fixturePath = process.env.WORKSHOP_ADMIN_BROWSER_FIXTURE;
if (!fixturePath)
  throw Error("Disposable admin browser fixture file required.");
const f = JSON.parse(await readFile(fixturePath, "utf8"));
const {
  apiPort,
  webPort,
  adminToken,
  adminNt,
  ownId,
  foreignId,
  foreignAssetId,
} = f;
assert(Number.isInteger(apiPort) && apiPort >= 1024 && apiPort < 65536);
assert(Number.isInteger(webPort) && webPort >= 1024 && webPort < 65536);
assert(
  apiPort !== webPort &&
    adminToken &&
    adminNt &&
    ownId &&
    foreignId &&
    foreignAssetId,
);
assert(
  ownId !== foreignId && f.disposable === true,
  "Explicit isolated two-team fixture required.",
);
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
const elapsed = Date.now();
const calls = [],
  errors = [],
  violations = [];
const scope = teamTrigger;
const step4 = (p) => p.locator(".workbench-step[data-step='04']");
const url = (path, team) =>
  origin +
  path +
  "?lang=en-US" +
  (team ? "&teamId=" + encodeURIComponent(team) : "");
async function authenticate(token) {
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await p.route("**/api/**", async (route) =>
    route.continue({
      headers: {
        ...(await route.request().allHeaders()),
        authorization: "Bearer " + token,
      },
    }),
  );
  p.on("pageerror", (error) => errors.push(error.message));
  p.on("request", (req) => {
    const u = new URL(req.url());
    if (["http:", "https:"].includes(u.protocol) && u.origin !== origin)
      violations.push("external browser traffic");
    if (!u.pathname.startsWith("/api/")) return;
    const h = req.headers();
    calls.push({
      path: u.pathname,
      method: req.method(),
      team: h["x-workspace-id"],
    });
    if (
      req.method() !== "POST" ||
      h.authorization !== undefined ||
      h["x-workshop"] ||
      h["x-role"] ||
      h["x-workshop-role"]
    )
      violations.push("identity/method mismatch");
  });
  p.on("response", (res) => {
    const type = res.headers()["content-type"] || "";
    if (
      /model\/|gltf|octet-stream/i.test(type) &&
      new URL(res.url()).pathname.startsWith("/api/")
    )
      violations.push("private binary returned");
  });
  return p;
}
const response = (p, endpoint, team) =>
  p.waitForResponse(
    (r) =>
      new URL(r.url()).pathname.endsWith(endpoint) &&
      r.request().headers()["x-workspace-id"] === team,
    { timeout: 60000 },
  );
async function success(r) {
  assert.equal(r.status(), 200, "HTTP failure at " + new URL(r.url()).pathname);
  const x = await r.json();
  assert.equal(x.code, 0, x.message);
  return x.data;
}
try {
  const page = await authenticate(adminToken);
  let access = response(page, "/access/context", foreignId);
  await page.goto(url("/", foreignId));
  const permissions = await success(await access);
  assert.equal(permissions.actorNt, adminNt);
  assert.equal(permissions.activeWorkspaceId, foreignId);
  assert.equal(permissions.permissions.canEdit, true);
  assert.equal(permissions.permissions.canSubmitRegistration, false);
  await step4(page).waitFor();
  assert.equal(await step4(page).locator("a").count(), 0);
  assert.equal(await scope(page).getAttribute("data-workspace-id"), foreignId);
  assert.equal(await page.locator(".workspace-actor-nt").innerText(), adminNt);

  // Team switch drops old draft; generation request uses target team but acting admin.
  await page.goto(url("/generate/text", foreignId));
  await page
    .locator(".generation-text textarea")
    .fill("Unsubmitted prior team prompt");
  await selectWorkspace(page, ownId);
  await page.waitForURL((u) => u.searchParams.get("teamId") === ownId);
  await page.locator(".generation-text textarea").waitFor();
  assert.equal(
    await page.locator(".generation-text textarea").inputValue(),
    "",
  );
  await selectWorkspace(page, foreignId);
  await page.waitForURL((u) => u.searchParams.get("teamId") === foreignId);
  const name = "AdminGate-" + Date.now();
  await page
    .locator(".generation-text textarea")
    .fill("Test fixture-ONLY model, no external generation.");
  await page.locator(".generation-text input").first().fill(name);
  const jobResponse = response(page, "/job/text-create", foreignId);
  await page.locator(".generation-text button.primary").click();
  const verdict = await success(await jobResponse);
  assert.equal(verdict.stage, "confirm");
  const finalResponse = response(page, "/job/text-create", foreignId);
  await page.getByTestId("prompt-confirm").click();
  const result = await success(await finalResponse);
  assert.equal(result.stage, "passed");
  const job = result.job;
  assert(job.jobId);
  await page.waitForURL((u) => u.pathname === "/tasks");
  const detailResponse = response(page, "/job/detail", foreignId);
  await page.goto(url("/tasks/" + job.jobId, foreignId));
  const detail = await success(await detailResponse);
  assert.equal(detail.createdBy, adminNt, "Audit retains actual actor");
  assert.equal(detail.jobId, job.jobId);
  await page.locator("dialog[open]").waitFor();
  await page.keyboard.press("Escape");
  await page.locator("dialog[open]").waitFor({ state: "detached" });
  await selectWorkspace(page, ownId);
  await page.waitForURL(
    (u) => u.pathname === "/tasks" && u.searchParams.get("teamId") === ownId,
  );
  assert(
    !calls.some((x) => x.team === ownId && x.path.endsWith("/job/detail")),
  );

  // Rename synthetic foreign asset, then real protected renderer.
  const listed = response(page, "/asset/list", foreignId);
  await page.goto(url("/models", foreignId));
  const modelData = await success(await listed);
  const asset = modelData.items.find((x) => x.id === foreignAssetId);
  assert(asset, "Fixture foreign single asset missing from visible list");
  const card = page
    .locator(".library-result-list li")
    .filter({ hasText: asset.name });
  await card.getByRole("button", { name: "Rename", exact: true }).click();
  const modal = page.getByRole("dialog", { name: "Rename" });
  const renamed = "AdminRenamed-" + Date.now();
  await modal.locator("input").fill(renamed);
  const mutationResponse = response(page, "/asset/rename", foreignId);
  await modal.getByRole("button", { name: "Save", exact: true }).click();
  await success(await mutationResponse);
  await modal.waitFor({ state: "detached" });
  const renamedCard = page
    .locator(".library-result-list li")
    .filter({ hasText: "SINGLE-" + renamed });
  await renamedCard.waitFor();
  const open = response(page, "/editor/open", foreignId);
  const frame = response(page, "/editor/frame", foreignId);
  await renamedCard.getByRole("button", { name: "Edit", exact: true }).click();
  const loaded = await success(await open);
  assert.equal(loaded.asset.id, foreignAssetId);
  assert(loaded.asset.revision > asset.revision);
  const rendered = await success(await frame);
  assert(
    rendered.imageBase64?.startsWith("iVBORw0KGgo"),
    "Expected protected PNG base64",
  );
  const canvas = page.locator("img[data-frame-bitmap=composite]");
  await canvas.waitFor();
  const dimensions = await canvas.evaluate((img) => [
    img.naturalWidth,
    img.naturalHeight,
  ]);
  assert(dimensions.every((n) => n > 0));
  assert(
    (await page.locator(".workspace-admin-badge").innerText()).includes(
      adminNt,
    ),
  );
  await page.goto(url("/models/assemblies", foreignId));
  await page
    .getByRole("button", { name: "Import model", exact: true })
    .waitFor();
  assert.equal(await page.locator("button.assembly-pick").count(), 0);
  await page.goto(url("/registration", foreignId));
  await page
    .getByRole("heading", { name: "Something went wrong. Try again." })
    .waitFor();
  await page.goto(url("/library", foreignId));
  await page.locator(".stage-catalog-heading button.primary").waitFor();
  access = response(page, "/access/context", ownId);
  await page.goto(url("/", ownId));
  const own = await success(await access);
  assert.equal(own.permissions.canSubmitRegistration, true);
  await step4(page).locator("a").waitFor();
  assert.equal(
    new URL(
      await step4(page).locator("a").getAttribute("href"),
      origin,
    ).searchParams.get("teamId"),
    ownId,
  );

  // Verify backend denied a live ordinary read-only actor via UI, if fixture includes it.
  if (f.memberToken) {
    const member = await authenticate(f.memberToken);
    const ownContext = response(member, "/access/context", undefined);
    await member.goto(url("/", undefined));
    const memberData = await success(await ownContext);
    assert.equal(memberData.permissions.canSubmitRegistration, true);
    await step4(member).locator("a").waitFor();
    assert.equal(await member.locator(".workspace-admin-badge").count(), 0);
    await member.close();
  }
  if (f.judgeToken) {
    const judge = await authenticate(f.judgeToken);
    // Unlike the synthetic read-only roster judge, this fixture intentionally
    // provides a judge with no roster membership and no delegated read scope.
    const judgeContext = response(judge, "/access/context", foreignId);
    await judge.goto(url("/models", foreignId));
    const forbidden = await judgeContext;
    assert.equal(forbidden.status(), 200);
    assert.notEqual((await forbidden.json()).code, 0);
    await judge.getByRole("alert").waitFor();
    assert.equal(
      await judge
        .getByRole("button", { name: "Import model", exact: true })
        .count(),
      0,
    );
    const editorContext = response(judge, "/access/context", foreignId);
    await judge.goto(url("/editor/models/" + foreignAssetId, foreignId));
    const editorForbidden = await editorContext;
    assert.equal(editorForbidden.status(), 200);
    assert.notEqual((await editorForbidden.json()).code, 0);
    await judge.getByRole("alert").waitFor();
    await judge.close();
  }
  assert.deepEqual(violations, []);
  assert.deepEqual(errors, []);
  console.log(
    JSON.stringify({
      verified: true,
      elapsedMs: Date.now() - elapsed,
      apiPostCount: calls.length,
      actualActorAudit: true,
      foreignJobQueued: true,
      foreignAssetRevision: [asset.revision, loaded.asset.revision],
      protectedFrame: dimensions,
      foreignRegistrationDenied: true,
      ownRegistrationAllowed: true,
      noPrivateBinary: true,
      memberTested: !!f.memberToken,
      judgeTested: !!f.judgeToken,
    }),
  );
} finally {
  await browser.close();
  await new Promise((resolve) => server.httpServer.close(resolve));
}
