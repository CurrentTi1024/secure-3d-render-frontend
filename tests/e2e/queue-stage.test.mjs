import { rotatePart } from "../../src/features/editor/handles.ts";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { createServer } from "vite";

const server = await createServer({
  mode: "queue-stage",
  server: { port: 0, host: "127.0.0.1" },
});
await server.listen();
const browser = await chromium.launch({
  executablePath: process.env.WORKSHOP_CHROMIUM || undefined,
  headless: true,
});
try {
  const page = await browser.newPage();
  const origin = server.resolvedUrls.local[0];
  const queueCalls = [];
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aCd0AAAAASUVORK5CYII=",
    "base64",
  );
  let listError;
  let removed = false;
  let assetDeleteCount = 0;
  const imports = [];
  const importViews = [];
  const assemblyFrames = [];
  const pickCalls = [];
  let pickMode = "hit";
  let releasePick;
  const holdPick = new Promise((resolve) => {
    releasePick = resolve;
  });
  const renderedFrame =
    "iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAIAAAB7QOjdAAAAD0lEQVR4nGNQuBBwQSEAAAkXAoHFHYtXAAAAAElFTkSuQmCC";
  let releaseDrag;
  const holdDrag = new Promise((resolve) => {
    releaseDrag = resolve;
  });
  let dragBlocked = false;
  let nativeLocalAxes = true;
  let releaseZoom;
  const holdZoom = new Promise((resolve) => {
    releaseZoom = resolve;
  });
  let assemblySave;
  let savedNativeAssembly = false;
  const savedNativeViews = [];
  let pendingImport = false;
  const subject = {
    id: "job-1",
    modelName: "SINGLE-EFEM",
    phase: "delivered",
    assetState: "pending_review",
    assetId: "asset-1",
    attemptNo: 1,
  };
  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const ok = (data, code = 0, message = "") =>
      route.fulfill({ json: { code, message, data } });
    if (url.pathname === "/api/access") return ok({ role: "editor" });
    if (url.pathname === "/api/catalog")
      return ok({ items: [], total: 0, revision: 0 });
    const endpoint = url.pathname.split("/").at(-1);
    if (url.pathname.startsWith("/api/assemblies/")) {
      assert.equal(request.method(), "POST");
      assert.equal(request.headers()["x-workshop"], "1");
      const body = request.postDataJSON();
      if (endpoint === "saved-preview") {
        assert.equal(body.assetId, "normalized");
        savedNativeViews.push(body.view);
        return route.fulfill({ contentType: "image/png", body: png });
      }
      if (endpoint === "source") {
        assert.deepEqual(body, {
          assetId: "assembly-upload",
          source: "workspace",
        });
        return ok({
          ...body,
          dimensions_mm: [100, 200, 300],
          links: ["flange"],
          controls: [
            { name: "axis", type: "revolute", lower: -1, upper: 1, default: 0 },
          ],
        });
      }
      assert.equal(body.manifest.schemaVersion, 1);
      assert(
        body.manifest.instances.every(
          (row) =>
            row.assetId === "assembly-upload" && row.source === "workspace",
        ),
      );
      if (endpoint === "pick") {
        const mode = pickMode;
        pickCalls.push(body);
        if (mode === "hold") await holdPick;
        if (mode === "error") return route.fulfill({ status: 503 });
        return ok({
          frameSeq: body.frameSeq,
          hit:
            mode === "miss"
              ? null
              : { instanceId: body.manifest.instances[0].id, linkId: "flange" },
        });
      }
      if (endpoint === "frame") {
        assert(
          !body.selected ||
            body.manifest.instances.some((row) => row.id === body.selected),
        );
        assemblyFrames.push(body);
        if (body.span) await holdZoom;
        if (dragBlocked) await holdDrag;
        const attached = body.manifest.instances.find(
          (row) => row.id === body.selected,
        )?.parentId;

        return ok({
          frameSeq: body.frameSeq,
          image: renderedFrame,
          ...(body.selected
            ? { background: renderedFrame, layer: renderedFrame }
            : {}),
          span: body.span ?? 1000,
          center: [10, 20, 30],
          azimuth: 45,
          elevation: 25,
          selected: body.selected,
          right: [1, 0, 0],
          up: [0, 1, 0],
          ...(attached && nativeLocalAxes
            ? { localRight: [0, 1, 0], localUp: [0, 0, 1] }
            : {}),
          ...(body.points.length === 2 ? { distance: 42 } : {}),
        });
      }
      if (endpoint === "preview")
        return ok({
          views: Object.fromEntries(
            ["front", "back", "left", "right", "top", "bottom"].map((view) => [
              view,
              png.toString("base64"),
            ]),
          ),
        });
      if (endpoint === "save") {
        if (!assemblySave) {
          assemblySave = body;
          return route.fulfill({ status: 503 });
        }
        assert.deepEqual(body, assemblySave);
        savedNativeAssembly = true;
        return ok({
          assetId: "normalized",
          assetState: "saved",
          previewStatus: "ready",
        });
      }
    }
    if (url.pathname === "/api/robot-library/v1/list")
      return ok({ items: [], next_after: null, vendors: [], categories: [] });
    if (url.pathname.startsWith("/api/assets/")) {
      assert.equal(request.method(), "POST");
      assert.equal(request.headers()["x-workshop"], "1");
      if (endpoint === "import") {
        assert.equal(url.searchParams.has("teamId"), false);
        assert.match(
          request.headers()["content-type"],
          /^multipart\/form-data; boundary=/u,
        );
        const body = request.postDataBuffer().toString();
        imports.push(body.match(/name="request_id"\s+([a-f0-9-]{36})/u)?.[1]);
        assert.match(body, /name="model_name"\s+Fab Unit/u);
        assert.match(body, /name="kind"\s+assembly/u);
        if (imports.length === 1) return route.fulfill({ status: 503 });
        pendingImport = true;
        return ok({
          id: "assembly-upload",
          model_name: "ASSEMBLY-Fab Unit",
          kind: "assembly",
          format: "7z",
        });
      }
      if (endpoint === "import-preview") {
        const body = request.postDataJSON();
        assert.equal(body.assetId, "assembly-upload");
        importViews.push(body.view);
        return route.fulfill({ contentType: "image/png", body: png });
      }
      if (endpoint === "list") {
        const { kind, search } = request.postDataJSON();
        if (search === "error") return route.fulfill({ status: 500 });
        const team = url.searchParams.get("teamId");
        if (kind === "assembly")
          return ok({
            items: [
              {
                id: "assembly",
                modelName: "ASSEMBLY-Cell",
                format: "json",
                source: "assembly",
                previewStatus: "pending",
              },
              ...(savedNativeAssembly
                ? [
                    {
                      id: "normalized",
                      modelName: "ASSEMBLY-New Assembly",
                      format: "assembly_json",
                      source: "assembly",
                      previewStatus: "ready",
                    },
                  ]
                : []),
              ...(pendingImport
                ? [
                    {
                      id: "assembly-upload",
                      modelName: "ASSEMBLY-Fab Unit",
                      format: "7z",
                      source: "upload",
                      previewStatus: "ready",
                    },
                  ]
                : []),
            ],
            nextCursor: null,
          });
        const model = team
          ? { id: "other", modelName: "SINGLE-Other Team", format: "glb" }
          : { id: "local", modelName: "SINGLE-Cell", format: "glb" };
        return ok({ items: team || !removed ? [model] : [], nextCursor: null });
      }
      assert.equal(endpoint, "delete");
      assert.equal(url.searchParams.has("teamId"), false);
      assert.deepEqual(request.postDataJSON(), { assetId: "local" });
      removed = true;
      assetDeleteCount++;
      return ok({ assetId: "local", deleted: true });
    }
    queueCalls.push({
      endpoint,
      method: request.method(),
      team: url.searchParams.get("teamId"),
      body: request.postDataJSON(),
    });
    if (endpoint === "list") {
      if (listError === 403)
        return route.fulfill({
          status: 403,
          json: { message: "Backend detail must not replace HTTP error" },
        });
      if (listError === 200)
        return ok(null, 40, "Not available for this team.");
      return ok({ items: [subject], nextCursor: null });
    }
    assert.equal(request.headers()["x-workshop"], "1");
    if (endpoint === "submit") {
      if (queueCalls.filter((call) => call.endpoint === "submit").length === 1)
        return route.fulfill({ status: 503 });
      return ok({ jobId: "job-1" });
    }
    if (endpoint === "retry") {
      subject.phase = "queued";
      subject.attemptNo += 1;
      return ok({ jobId: subject.id, attemptNo: subject.attemptNo });
    }
    if (endpoint === "preview")
      return route.fulfill({ contentType: "image/png", body: png });
    if (endpoint === "decision") {
      subject.assetState =
        request.postDataJSON().action === "save" ? "saved" : "discarded";
      return ok({
        assetId: "asset-1",
        assetState: subject.assetState,
        scaleXYZ: [1, 1, 1],
      });
    }
    if (endpoint === "status") return ok(subject);
    if (endpoint === "summary") return ok({ pendingReview: 5, active: 0 });
    return route.fulfill({ status: 500 });
  });
  await page.goto(origin + "?teamId=team-a");
  await page.waitForFunction(() => document.body.innerText.includes("5"));
  await page.goto(origin + "tasks?teamId=team-a");
  await page.getByRole("button", { name: "SINGLE-EFEM", exact: true }).click();
  await page.getByText("SINGLE-EFEM: 待儲存", { exact: true }).waitFor();
  await page.waitForFunction(
    () =>
      [...document.images].filter(
        (img) =>
          img.src.startsWith("blob:") && img.complete && img.naturalWidth > 0,
      ).length === 6,
  );
  assert.equal(
    await page.getByRole("button", { name: "儲存", exact: true }).count(),
    0,
  );
  assert.equal(
    new Set(
      queueCalls
        .filter((call) => call.endpoint === "preview")
        .map((call) => call.body.view),
    ).size,
    6,
  );
  assert.deepEqual(
    queueCalls.find((call) => call.endpoint === "status")?.body,
    { jobId: "job-1" },
  );
  await page.getByLabel("來源").selectOption("text");
  await page.getByRole("textbox").fill("Robot");
  await page.getByRole("button", { name: "搜尋", exact: true }).click();
  await page.waitForFunction(() =>
    document.body.innerText.includes("SINGLE-EFEM"),
  );
  assert(
    queueCalls.some(
      (call) =>
        call.endpoint === "list" &&
        call.body.search === "Robot" &&
        call.body.sourceType === "text",
    ),
  );
  assert(
    queueCalls.every(
      (call) =>
        call.method === "POST" &&
        call.team === "team-a" &&
        !Object.hasOwn(call.body, "teamId"),
    ),
  );
  await page.goto(origin + "tasks/job-1");
  await page.getByRole("button", { name: "儲存", exact: true }).click();
  await page.getByText("SINGLE-EFEM: 已儲存", { exact: true }).waitFor();
  assert.deepEqual(
    queueCalls.find((call) => call.endpoint === "decision")?.body,
    { jobId: "job-1", expectedAttempt: 1, action: "save" },
  );
  subject.assetState = "pending_review";
  await page.reload();
  page.once("dialog", (dialog) => dialog.dismiss());
  await page.getByRole("button", { name: "廢棄結果", exact: true }).click();
  assert.equal(
    queueCalls.filter((call) => call.endpoint === "decision").length,
    1,
  );
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "廢棄結果", exact: true }).click();
  await page.getByText("SINGLE-EFEM: 已廢棄", { exact: true }).waitFor();
  assert.deepEqual(
    queueCalls.filter((call) => call.endpoint === "decision").at(-1)?.body,
    { jobId: "job-1", expectedAttempt: 1, action: "discard" },
  );
  subject.phase = "failed";
  subject.assetState = null;
  subject.assetId = null;
  await page.goto(origin + "tasks");
  await page.getByLabel("模型名稱").fill("EFEM");
  await page.getByLabel("描述").fill("Make a fab equipment cell");
  await page.getByRole("button", { name: "提交文字生成" }).click();
  await page
    .getByText("Request failed with status code 503", { exact: true })
    .waitFor();
  await page.getByRole("button", { name: "提交文字生成" }).click();
  await page.getByRole("button", { name: "重新提交", exact: true }).click();
  await page.getByText("SINGLE-EFEM: 排隊中", { exact: true }).waitFor();
  const submits = queueCalls.filter((call) => call.endpoint === "submit");
  assert.equal(submits.length, 2);
  assert.deepEqual(submits[0].body, submits[1].body);
  assert.equal(submits[0].body.modelName, "EFEM");
  assert.equal(submits[0].body.sourceType, "text");
  assert.deepEqual(queueCalls.find((call) => call.endpoint === "retry").body, {
    jobId: "job-1",
    expectedAttempt: 1,
  });
  listError = 200;
  await page.goto(origin + "tasks");
  await page
    .locator('[role="status"][data-severity="warning"]')
    .filter({ hasText: "Not available for this team." })
    .waitFor();
  assert(
    queueCalls.some((call) => call.endpoint === "list" && call.team === null),
  );
  listError = 403;
  await page.reload();
  await page
    .locator('[role="alert"][data-severity="error"]')
    .filter({ hasText: "Request failed with status code 403" })
    .waitFor();
  assert(
    !(await page
      .getByText("Backend detail must not replace HTTP error", { exact: true })
      .count()),
  );
  await page.goto(origin + "models?teamId=team-b");
  await page.getByText("SINGLE-Other Team", { exact: true }).waitFor();
  assert.equal(await page.getByRole("button", { name: /刪除模型/ }).count(), 0);
  await page.goto(origin + "models");
  await page.getByText("SINGLE-Cell", { exact: true }).waitFor();
  assert.equal(
    await page.getByText("SINGLE-Other Team", { exact: true }).count(),
    0,
  );
  await page.getByLabel("搜尋").fill("error");
  await page.getByRole("button", { name: "搜尋", exact: true }).click();
  await page
    .getByText("Request failed with status code 500", { exact: true })
    .waitFor();
  assert.equal(await page.getByRole("button", { name: /刪除模型/ }).count(), 0);
  assert.equal(await page.getByText("SINGLE-Cell", { exact: true }).count(), 0);
  await page.getByLabel("搜尋").clear();
  await page.getByRole("button", { name: "搜尋", exact: true }).click();
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "刪除模型: SINGLE-Cell" }).click();
  await page.getByText("暫無已儲存模型", { exact: true }).waitFor();
  assert.equal(assetDeleteCount, 1);
  await page.getByRole("link", { name: "組裝模型" }).click();
  await page.getByText("ASSEMBLY-Cell", { exact: true }).waitFor();
  await page.goto(origin + "models");
  await page.getByRole("button", { name: "匯入模型", exact: true }).click();
  const upload = page.getByRole("dialog", { name: "匯入模型", exact: true });
  await upload.getByRole("radio", { name: "組裝模型", exact: true }).check();
  await upload.locator('input[type="file"]').setInputFiles({
    name: "opaque-archive.7z",
    mimeType: "application/x-7z-compressed",
    buffer: Buffer.from("fixture only"),
  });
  assert.equal(
    await upload.getByText("opaque-archive.7z", { exact: true }).count(),
    0,
  );
  await upload.getByRole("textbox").fill("Fab Unit");
  await upload.getByRole("button", { name: "匯入", exact: true }).click();
  await upload
    .getByText("Request failed with status code 503", { exact: true })
    .waitFor();
  await upload.getByRole("button", { name: "匯入", exact: true }).click();
  await page.waitForURL("**/models/assemblies");
  await page.getByText("ASSEMBLY-Fab Unit", { exact: true }).waitFor();
  assert(imports[0] && imports[0] === imports[1]);
  await page.getByRole("button", { name: "檢視", exact: true }).click();
  await page
    .getByRole("dialog", { name: "ASSEMBLY-Fab Unit", exact: true })
    .waitFor();
  await page.waitForFunction(
    () =>
      [...document.querySelectorAll("dialog img")].filter(
        (img) => img.complete && img.naturalWidth > 0,
      ).length === 6,
  );
  assert.deepEqual(
    new Set(importViews),
    new Set(["front", "back", "left", "right", "top", "bottom"]),
  );
  await page.goto(origin + "models?teamId=team-b");
  await page.getByText("SINGLE-Other Team", { exact: true }).waitFor();
  assert.equal(
    await page.getByRole("button", { name: "匯入模型", exact: true }).count(),
    0,
  );
  await page.goto(origin + "editor/new");
  await page
    .getByRole("button", { name: "ASSEMBLY-Fab Unit", exact: true })
    .click();
  const surface = page.locator(".stage-assembly-canvas");
  const composite = surface.locator('[data-frame-bitmap="composite"]');
  await composite.waitFor();
  await surface.locator('[data-frame-bitmap="outline"]').waitFor();
  assert.equal(
    await surface.locator('[data-frame-bitmap="background"]').isVisible(),
    false,
  );
  assert.equal(
    await surface.locator('[data-frame-bitmap="object"]').isVisible(),
    false,
  );
  assert.deepEqual(await composite.boundingBox(), await surface.boundingBox());
  assert.deepEqual(
    await surface.locator('[data-frame-bitmap="outline"]').boundingBox(),
    await composite.boundingBox(),
  );

  await page.waitForFunction(
    () =>
      document
        .querySelector(".stage-assembly-canvas")
        ?.getAttribute("aria-busy") === "false",
  );
  const shownBeforeZoom = await surface.getAttribute("data-frame");
  const zoomRequest = page.waitForRequest(
    (request) =>
      request.url().endsWith("/assemblies/v1/frame") &&
      request.postDataJSON().span > 0,
  );
  await surface.dispatchEvent("wheel", { deltaY: -100, cancelable: true });
  const zoomBody = (await zoomRequest).postDataJSON();
  assert(Math.abs(zoomBody.span - 1000 / 1.13) < 1e-9);
  assert.deepEqual(zoomBody.center, [10, 20, 30]);
  assert.equal(zoomBody.azimuth, 45);
  assert.equal(zoomBody.elevation, 25);
  assert.equal(await surface.getAttribute("data-frame"), shownBeforeZoom);
  assert(await composite.isVisible());
  releaseZoom();
  await page.waitForFunction(
    (seq) =>
      document
        .querySelector(".stage-assembly-canvas")
        ?.getAttribute("data-frame") === String(seq),
    zoomBody.frameSeq,
  );

  await page.getByRole("spinbutton").first().fill("25");
  await page.waitForResponse((response) =>
    response.url().endsWith("/assemblies/v1/frame"),
  );
  assert.equal(assemblyFrames.at(-1).manifest.instances[0].positionMm[0], 25);
  await page.getByRole("button", { name: "量測", exact: true }).click();
  const canvas = page.locator(".stage-assembly-hit");
  await page.waitForFunction(
    () =>
      document
        .querySelector(".stage-assembly-canvas")
        ?.getAttribute("aria-busy") === "false",
  );
  for (const ratio of [0.25, 0.55]) {
    const rect = await canvas.boundingBox();
    await canvas.dispatchEvent("click", {
      clientX: rect.x + rect.width * ratio,
      clientY: rect.y + rect.height * ratio,
      bubbles: true,
    });
  }
  await page.getByText("42.00 mm", { exact: true }).waitFor();
  assert.equal(await page.locator(".stage-assembly-line line").count(), 1);
  await page
    .getByRole("button", { name: "ASSEMBLY-Fab Unit", exact: true })
    .click();
  await page
    .getByRole("button", { name: "2. ASSEMBLY-Fab Unit", exact: true })
    .waitFor();
  await page
    .getByLabel("選擇模型", { exact: true })
    .selectOption({ label: "1. ASSEMBLY-Fab Unit" });
  await page.getByLabel("選擇連桿", { exact: true }).selectOption("flange");
  const joint = page.getByRole("slider", { name: "axis" });
  assert.equal(await joint.getAttribute("min"), "-1");
  assert.equal(await joint.getAttribute("max"), "1");
  await joint.focus();
  await joint.press("End");
  await page.waitForResponse(
    (response) =>
      response.url().endsWith("/assemblies/v1/frame") &&
      response.request().postDataJSON().manifest.instances.at(-1).joints
        .axis === 1,
  );
  const attached = assemblyFrames.at(-1).manifest.instances;
  assert.equal(attached[1].parentId, attached[0].id);
  assert.equal(attached[1].linkId, "flange");
  await page.getByRole("button", { name: "量測", exact: true }).first().click();
  async function gesture({
    button = "left",
    shift = false,
    dx = 16,
    dy = 0,
  } = {}) {
    const box = await composite.boundingBox();
    const x = Math.round(box.x + box.width / 2),
      y = Math.round(box.y + box.height / 2);
    if (shift) await page.keyboard.down("Shift");
    await page.mouse.move(x, y);
    await page.mouse.down({ button });
    await page.mouse.move(x + dx, y + dy, { steps: 3 });
    await page.mouse.up({ button });
    if (shift) await page.keyboard.up("Shift");
  }
  const settleCanvas = () =>
    page.waitForFunction(
      () =>
        document
          .querySelector(".stage-assembly-canvas")
          ?.getAttribute("aria-busy") === "false",
    );
  await settleCanvas();
  const height = (await composite.boundingBox()).height;
  const waitAttached = page.waitForRequest(
    (request) =>
      request.url().endsWith("/assemblies/v1/frame") &&
      request.postDataJSON().manifest.instances.at(-1).positionMm[1] > 0,
  );
  await gesture({ button: "right" });
  const movedAttached = (await waitAttached).postDataJSON();
  assert.deepEqual(movedAttached.manifest.instances[1].positionMm, [
    0,
    Math.round(((movedAttached.span * 16) / height) * 1000) / 1000,
    0,
  ]);
  await settleCanvas();
  nativeLocalAxes = false;
  const reloadParent = page.waitForRequest((request) =>
    request.url().endsWith("/assemblies/v1/frame"),
  );
  await page.getByLabel("切換視角").selectOption("front");
  await reloadParent;
  await settleCanvas();
  const countBeforeUnsafe = assemblyFrames.length;
  await gesture({ button: "right" });
  await page.waitForTimeout(250);
  assert.equal(assemblyFrames.length, countBeforeUnsafe);
  const rootSelection = page.waitForResponse(
    (response) =>
      response.url().endsWith("/assemblies/v1/frame") &&
      response.request().postDataJSON().selected === attached[0].id,
  );
  await page
    .getByRole("button", { name: "1. ASSEMBLY-Fab Unit", exact: true })
    .click();
  await rootSelection;
  await settleCanvas();
  const oldFrame = await surface.getAttribute("data-frame");
  dragBlocked = true;
  const waitMoved = page.waitForRequest(
    (request) =>
      request.url().endsWith("/assemblies/v1/frame") &&
      request.postDataJSON().manifest.instances[0].positionMm[0] > 25,
  );
  const rootHeight = (await composite.boundingBox()).height;
  await gesture({ shift: true });
  const moved = (await waitMoved).postDataJSON();
  assert.deepEqual(moved.manifest.instances[0].positionMm, [
    Math.round((25 + ((moved.span || 1000) * 16) / rootHeight) * 1000) / 1000,
    0,
    0,
  ]);
  assert.equal(await surface.getAttribute("data-frame"), oldFrame);
  assert(await composite.isVisible());
  dragBlocked = false;
  releaseDrag();
  await page.waitForFunction(
    (seq) =>
      document
        .querySelector(".stage-assembly-canvas")
        ?.getAttribute("data-frame") === String(seq),
    moved.frameSeq,
  );
  await settleCanvas();
  const waitRotate = page.waitForRequest(
    (request) =>
      request.url().endsWith("/assemblies/v1/frame") &&
      request.postDataJSON().manifest.instances[0].rotationDeg.some(Boolean),
  );
  await gesture({ dx: 14, dy: 8 });
  const rotated = (await waitRotate).postDataJSON();
  assert.deepEqual(
    rotated.manifest.instances[0].rotationDeg,
    rotatePart([0, 0, 0], [1, 0, 0], [0, 1, 0], 14, 8),
  );
  assert.equal(pickCalls.length, 0);
  await settleCanvas();
  const cancelBefore = assemblyFrames.length;
  const cancelBox = await composite.boundingBox();
  const cx = Math.round(cancelBox.x + cancelBox.width / 2),
    cy = Math.round(cancelBox.y + cancelBox.height / 2);
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx + 18, cy);
  await surface.dispatchEvent("pointercancel", { pointerId: 1, bubbles: true });
  await page.mouse.up();
  await page.waitForTimeout(250);
  assert.equal(assemblyFrames.length, cancelBefore);
  assert.equal(pickCalls.length, 0);

  const childSelection = page.waitForResponse(
    (response) =>
      response.url().endsWith("/assemblies/v1/frame") &&
      response.request().postDataJSON().selected === attached[1].id,
  );
  await page
    .getByRole("button", { name: "2. ASSEMBLY-Fab Unit", exact: true })
    .click();
  await childSelection;
  await settleCanvas();
  await surface.evaluate((element) => {
    element.style.aspectRatio = "1";
  });
  const box = await surface.boundingBox();
  await surface.click({ position: { x: box.width / 2, y: box.height * 0.1 } });
  assert.equal(pickCalls.length, 0); // outside the letterboxed real image
  pickMode = "hold";
  const previous = page.waitForRequest((request) =>
    request.url().endsWith("/assemblies/v1/pick"),
  );
  await surface.click({
    position: { x: box.width * 0.3, y: box.height * 0.5 },
  });
  const oldPick = (await previous).postDataJSON();
  assert(
    Math.abs(oldPick.point[0] - 0.3) < 0.02 &&
      Math.abs(oldPick.point[1] - 0.5) < 0.02,
  );
  assert.equal(
    oldPick.frameSeq,
    Number(await surface.getAttribute("data-frame")),
  );
  pickMode = "miss";
  await surface.click({
    position: { x: box.width * 0.7, y: box.height * 0.5 },
  });
  await page.waitForFunction(
    () =>
      !document.querySelector(
        ".stage-assembly-editor aside button[aria-pressed='true']",
      ),
  );
  releasePick(); // aborted earlier held hit must never revive selection
  await page.waitForFunction(
    () =>
      document
        .querySelector(".stage-assembly-canvas")
        ?.getAttribute("aria-busy") === "false",
  );
  assert.equal(
    await page
      .getByRole("button", { name: "1. ASSEMBLY-Fab Unit", exact: true })
      .getAttribute("aria-pressed"),
    "false",
  );
  pickMode = "hit";
  await surface.click({
    position: { x: box.width * 0.3, y: box.height * 0.5 },
  });
  await page.waitForFunction(() =>
    document
      .querySelector(".stage-assembly-editor aside button[aria-pressed='true']")
      ?.textContent.startsWith("1."),
  );
  await page.waitForFunction(
    () =>
      document
        .querySelector(".stage-assembly-canvas")
        ?.getAttribute("aria-busy") === "false",
  );
  pickMode = "error";
  await surface.click({
    position: { x: box.width * 0.4, y: box.height * 0.5 },
  });
  await page
    .getByText("Request failed with status code 503", { exact: true })
    .waitFor();
  assert.equal(
    await page
      .getByRole("button", { name: "1. ASSEMBLY-Fab Unit", exact: true })
      .getAttribute("aria-pressed"),
    "true",
  );

  await page.getByRole("button", { name: "預覽", exact: true }).click();
  await page.getByRole("dialog", { name: "六視角預覽", exact: true }).waitFor();
  await page.keyboard.press("Escape");
  await page.getByLabel("模型名稱").fill("New Assembly");
  await page.getByRole("button", { name: "儲存", exact: true }).click();
  await page
    .getByText("Request failed with status code 503", { exact: true })
    .waitFor();
  await page.getByRole("button", { name: "儲存", exact: true }).click();
  await page.waitForURL("**/models/assemblies");
  assert.equal(assemblySave.modelName, "New Assembly");
  assert.equal(
    await page
      .getByRole("listitem")
      .filter({ hasText: "ASSEMBLY-Cell" })
      .getByRole("button", { name: "檢視", exact: true })
      .count(),
    0,
  );
  await page
    .getByRole("listitem")
    .filter({ hasText: "ASSEMBLY-New Assembly" })
    .getByRole("button", { name: "檢視", exact: true })
    .click();
  await page
    .getByRole("dialog", { name: "ASSEMBLY-New Assembly", exact: true })
    .waitFor();
  await page.waitForFunction(
    () =>
      [...document.querySelectorAll("dialog img")].filter(
        (img) => img.complete && img.naturalWidth > 0,
      ).length === 6,
  );
  assert.deepEqual(
    new Set(savedNativeViews),
    new Set(["front", "back", "left", "right", "top", "bottom"]),
  );

  console.log("Queue and saved asset stage browser contract passed");
} finally {
  await browser.close();
  await server.close();
}
