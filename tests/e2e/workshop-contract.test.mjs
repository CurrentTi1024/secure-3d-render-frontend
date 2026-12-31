import {
  fixtureMediaTypes,
  fixtureRuntimeLimits,
  fixtureEditorLimits,
} from "./fixtures/media-policy.mjs";
import { framePngFor } from "./fixtures/render-frame.mjs";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { chromium } from "playwright-core";
import { createServer } from "vite";
// Synthetic same-origin fixture. Deliberately not a claim about the official provider/SSO.
const server = await createServer({ server: { host: "127.0.0.1", port: 0 } });
await server.listen();
const browser = await chromium.launch(
  process.env.WORKSHOP_CHROMIUM
    ? { executablePath: process.env.WORKSHOP_CHROMIUM, headless: true }
    : { channel: "chrome", headless: true },
);
const png64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAAAAABX3VL4AAAADElEQVR4nGP4zwAEAAUBAQC7GRCuAAAAAElFTkSuQmCC";
const png = Buffer.from(png64, "base64");
const calls = [];
const decisions = [];
const discards = [];
let discarded = false;
const previews = [];
let decided = false;
let failList = false;
const date = "2026-12-23T01:25:00Z";
const job = {
  jobId: "job-1",
  name: "SINGLE-Test",
  sourceType: "image",
  phase: "pending_review",
  attemptNo: 1,
  createdBy: "NT001",
  createdAt: date,
  updatedAt: date,
  canRetry: false,
};
try {
  const page = await browser.newPage();
  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const headers = await request.allHeaders();
    calls.push(path);
    assert.equal(request.method(), "POST");
    assert(
      path.startsWith("/api/workbench/v1/") ||
        path.startsWith("/api/image2cad/v1/"),
    );
    assert(!headers["x-workshop"]);
    const a =
      path.startsWith("/api/image2cad/v1/image/") ||
      path.startsWith("/api/image2cad/v1/video/");
    if (a) {
      assert.equal(headers["x-api-key"], "test-browser");
      assert(!headers.authorization);
      assert(!headers["x-team-id"]);
    } else {
      assert.equal(headers["x-api-key"], undefined);
      assert.equal(headers.authorization, undefined);
      assert.equal(headers["x-team-id"], "team-1");
    }
    const ok = (data) =>
      route.fulfill({ json: { code: 0, message: "Success", data } });
    const body = () => request.postDataJSON();
    if (path.endsWith("access/context"))
      return ok({
        runtimeLimits: fixtureRuntimeLimits,
        editorLimits: fixtureEditorLimits,
        actorNt: "NT001",
        mediaLimits: {
          ...fixtureMediaTypes,
          interactiveRetryBaseSeconds: 10,
          imageMaxBytes: 10000000,
          videoMaxBytes: 200000000,
          videoMaxSeconds: 180,
        },
        isAdmin: false,
        workspaces: [
          {
            teamId: "team-1",
            teamName: "Test",
            role: { canRead: true, canEdit: true, canSubmitRegistration: true },
          },
        ],
        activeTeamId: "team-1",
        permissions: {
          canRead: true,
          canEdit: true,
          canSubmitRegistration: true,
        },
        libraryAdmin: false,
      });
    if (path.endsWith("asset/list")) return ok({ items: [], total: 0 });
    if (path.endsWith("editor/open")) {
      assert.equal(body().assetId, "asset-1");
      const asset = {
        id: "asset-1",
        name: "SINGLE-Test",
        kind: "single",
        source: "ai",
        format: "glb",
        revision: 0,
        dimensionsMm: [120, 200, 250],
        locked: false,
        editable: true,
        controls: [],
        links: [],
      };
      return ok({
        asset,
        sources: [asset],
        editable: true,
        scene: {
          schemaVersion: 1,
          instances: [
            {
              id: "test-instance",
              assetId: "asset-1",
              assetRevision: 0,
              name: "SINGLE-Test",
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
        frameSeq: body().frameSeq,
        imageBase64: framePngFor(body.viewport),
        view: body().view,
        originalTriangles: 10,
        renderedTriangles: 10,
        approximate: false,
        spanMm: 500,
        centerMm: [0, 0, 0],
        azimuth: 45,
        elevation: 30,
      });
    if (path.endsWith("image/segment")) {
      const bytes = request.postDataBuffer();
      const raw = bytes.toString("latin1");
      assert(raw.includes('name="requestId"'));
      assert(raw.includes('name="points"'));
      const pointPart = raw.match(/name="points"\r\n\r\n([^\r\n]+)\r\n/);
      assert(
        pointPart,
        "points must be a plain multipart string, not a JSON file",
      );
      const points = JSON.parse(pointPart[1]);
      assert(Array.isArray(points) && points.length > 0);
      assert(bytes.includes(png));
      return ok({ width: 2, height: 2, maskBase64: png64 });
    }
    if (path.endsWith("job/create")) {
      const bytes = request.postDataBuffer();
      const raw = bytes.toString("latin1");
      assert(raw.includes('name="selection"'));
      assert(raw.includes('name="mediaSha256"'));
      assert(raw.includes(createHash("sha256").update(png).digest("hex")));
      assert(bytes.includes(png));
      assert(raw.includes('name="name"\r\n\r\nTest'));
      return ok({ jobId: "job-1", attemptNo: 1, phase: "queued" });
    }
    if (path.endsWith("job/list")) {
      assert([9, 18, 36].includes(body().pageSize));
      if (failList)
        return route.fulfill({
          json: { code: 409, message: "English conflict message.", data: null },
        });
      return ok({
        items: [
          {
            ...job,
            phase: discarded
              ? "discarded"
              : decided
                ? "saved"
                : "pending_review",
          },
        ],
        total: 1,
        summary: {
          uploading: 0,
          upload_failed: 0,
          queued: 0,
          running: 0,
          pending_review: decided || discarded ? 0 : 1,
          failed: 0,
          saved: decided ? 1 : 0,
          discarded: discarded ? 1 : 0,
        },
      });
    }
    if (path.endsWith("job/detail"))
      return ok({
        ...job,
        phase: discarded ? "discarded" : decided ? "saved" : "pending_review",
      });
    if (path.endsWith("job/preview")) {
      const data = body();
      assert.equal(data.jobId, "job-1");
      assert.equal(data.attemptNo, 1);
      previews.push(data.view);
      return route.fulfill({ contentType: "image/png", body: png });
    }
    if (path.endsWith("job/decide")) {
      const data = body();
      assert.equal(data.jobId, "job-1");
      assert.equal(data.attemptNo, 1);
      if (data.action === "discard") {
        assert.equal(data.name, undefined);
        discards.push(data.requestId);
        if (discards.length === 1)
          return route.fulfill({
            status: 503,
            body: "Synthetic discard timeout",
          });
        discarded = true;
        return ok({
          assetId: "asset-1",
          state: "discarded",
          name: "SINGLE-Test",
        });
      }
      assert.equal(data.action, "save");
      if (data.name === "Existing")
        return route.fulfill({
          json: {
            code: 409,
            message: "This model name is already in use in the workspace.",
            data: null,
          },
        });
      assert.equal(data.name, "Test");
      decisions.push(data.requestId);
      if (decisions.length === 1)
        return route.fulfill({
          status: 503,
          body: "Synthetic network failure",
        });
      decided = true;
      return ok({ assetId: "asset-1", state: "saved", name: "SINGLE-Test" });
    }
    return route.fulfill({ status: 404, body: "Unexpected endpoint " + path });
  });
  const origin = server.resolvedUrls.local[0];
  await page.goto(origin + "generate/image?teamId=team-1");
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: "tiny.png", mimeType: "image/png", buffer: png });
  await page.locator(".generation-photo").click();
  await page.locator(".generation-controls button").last().click();
  await page.locator(".generation-mask canvas").last().waitFor();
  await page.locator(".model-name-control input").fill("Test");
  await page.locator(".generation-panel button.generation-submit").click();
  await page.waitForURL(/\/tasks\?teamId=team-1/);
  await page.locator(".task-center-review").click();
  await page.waitForURL(/\/tasks\/job-1\?teamId=team-1/);
  await page
    .locator(".asset-six-modal .generation-controls .primary")
    .waitFor();
  assert.deepEqual([...new Set(previews)].sort(), [
    "back",
    "bottom",
    "front",
    "left",
    "right",
    "top",
  ]);
  const reviewName = page.locator(".asset-six-modal .model-name-control input");
  await reviewName.fill("");
  await page.locator(".asset-six-modal .generation-controls .primary").click();
  await page.getByText("請填寫模型名稱。", { exact: true }).waitFor();
  assert.equal(decisions.length, 0);
  assert(await reviewName.evaluate((el) => el === document.activeElement));
  await reviewName.fill("Existing");
  await page.locator(".asset-six-modal .generation-controls .primary").click();
  await page
    .getByText("此名稱已存在，請輸入其他名稱。", { exact: true })
    .waitFor();
  assert.equal(decisions.length, 0);
  await reviewName.fill("Test");
  await page.locator(".asset-six-modal .generation-controls .primary").click();
  await page.locator(".workshop-api-toast.error").waitFor();
  await page.locator(".asset-six-modal .generation-controls .primary").click();
  await page.waitForFunction(
    () =>
      document.querySelector(
        ".asset-six-modal .generation-controls .primary",
      ) === null,
  );
  await page.waitForURL(/\/editor\/models\/asset-1\?teamId=team-1/);
  await page.locator(".stage-assembly-editor").waitFor();
  await page.locator(".stage-assembly-editor .axes input").first().waitFor();
  assert.equal(decisions.length, 2);
  assert.equal(decisions[0], decisions[1]);
  assert.match(decisions[0], /^[0-9a-f-]{36}$/);
  // Confirmation is an in-app modal, not a native browser dialog.
  decided = false;
  await page.goto(origin + "tasks/job-1?teamId=team-1");
  const discard = page.locator(".stage-discard");
  await discard.waitFor();
  await discard.click();
  const confirmation = page.locator("dialog.queue-discard-modal");
  await confirmation.waitFor();
  const cancel = confirmation.locator("[data-modal-cancel]");
  assert(await cancel.evaluate((e) => e === document.activeElement));
  await cancel.click();
  await confirmation.waitFor({ state: "detached" });
  assert.equal(discards.length, 0);
  await discard.click();
  await confirmation.waitFor();
  await page.screenshot({ path: ".local/queue-discard-confirm-zh-TW.png" });
  await confirmation.getByTestId("queue-discard-confirm").click();
  await confirmation.locator('[role="alert"]').waitFor();
  await confirmation.getByTestId("queue-discard-confirm").click();
  await confirmation.waitFor({ state: "detached" });
  assert.equal(discards.length, 2);
  assert.equal(discards[0], discards[1]);
  await page.locator("dialog.queue-status-modal").waitFor();
  await page.keyboard.press("Escape");
  failList = true;
  const message = await page.evaluate(async () => {
    const { postWorkshop } = await import("/src/shared/stage-http.ts");
    try {
      await postWorkshop(
        "job/list",
        { page: 1, pageSize: 9 },
        { teamId: "team-1" },
      );
    } catch (e) {
      return { message: e.message, severity: e.severity };
    }
  });
  assert.deepEqual(message, {
    message: "English conflict message.",
    severity: "warning",
  });
  await page.locator(".workshop-api-toast.warning").waitFor();
  assert.equal(
    await page.locator(".workshop-api-toast.warning span").innerText(),
    "English conflict message.",
  );
  assert(
    calls.every(
      (path) =>
        path.startsWith("/api/workbench/v1/") ||
        path.startsWith("/api/image2cad/v1/"),
    ),
  );
  console.log(
    "PASS: original file multipart/SHA, A no bearer, scoped C bearer, canonical POST, six PNG, stable decision retry, HTTP error and English business warning.",
  );
} finally {
  await browser.close();
  await server.close();
}
