import {
  fixtureMediaTypes,
  fixtureRuntimeLimits,
  fixtureEditorLimits,
} from "./fixtures/media-policy.mjs";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright-core";
import { createServer } from "vite";

const output =
  process.env.WORKSHOP_VISUAL_DIR ||
  fs.mkdtempSync(path.join(os.tmpdir(), "workshop-visual-"));
fs.mkdirSync(output, { recursive: true });
const ref = pathToFileURL(path.resolve("prototypes/prototype-v2.html")).href;
const server = await createServer({ server: { host: "127.0.0.1", port: 0 } });
await server.listen();
const browser = await chromium.launch(
  process.env.WORKSHOP_CHROMIUM
    ? { executablePath: process.env.WORKSHOP_CHROMIUM, headless: true }
    : { channel: "chrome", headless: true },
);
const origin = server.resolvedUrls.local[0];
const photo = fs.readFileSync("public/demo/cleanroom-sample.png");
const arm = fs.readFileSync("public/demo/text-arm.png"),
  tool = fs.readFileSync("public/demo/text-tool.png");
// Resample the existing demo arm rather than substituting an unrelated raster.
const fixturePage = await browser.newPage();
const framePngFor = async (viewport = [1000, 700]) =>
  fixturePage.evaluate(
    async ({ source, viewport }) => {
      const image = new Image();
      image.src = "data:image/png;base64," + source;
      await image.decode();
      const canvas = document.createElement("canvas");
      [canvas.width, canvas.height] = viewport;
      const context = canvas.getContext("2d");
      const scale = Math.min(
        canvas.width / image.width,
        canvas.height / image.height,
      );
      const w = image.width * scale,
        h = image.height * scale;
      context.drawImage(
        image,
        (canvas.width - w) / 2,
        (canvas.height - h) / 2,
        w,
        h,
      );
      return canvas.toDataURL("image/png").split(",")[1];
    },
    { source: arm.toString("base64"), viewport },
  );
const now = "2026-12-23T00:00:00Z";
const facets = {
  vendors: [
    { id: "vendor-1", slug: "form", displayName: "Forma" },
    { id: "vendor-2", slug: "demo", displayName: "Demo" },
  ],
  categories: [
    { id: "cat-arm", slug: "arm", displayName: "機械手臂" },
    { id: "cat-tool", slug: "gripper", displayName: "夾爪" },
  ],
};
const makeAsset = (
  id,
  name,
  source,
  format = "urdf",
  vendorId = undefined,
  categoryId = undefined,
) => ({
  id,
  name,
  source,
  kind: source === "assembly" ? "assembly" : "single",
  format,
  revision: 1,
  dimensionsMm: [500, 350, 760],
  calibrated: true,
  locked: source === "library",
  editable: source !== "library",
  createdAt: now,
  updatedAt: now,
  vendorId,
  categoryId,
  links: ["base", "tool"],
  controls:
    format === "urdf"
      ? [
          {
            name: "joint_1",
            type: "revolute",
            lower: -3.14,
            upper: 3.14,
            default: 0,
          },
        ]
      : [],
  jointPreset: {},
});
const library = [
  makeAsset("lib-arm", "RX-6", "library", "urdf", "vendor-1", "cat-arm"),
  makeAsset(
    "lib-small",
    "RX Compact",
    "library",
    "urdf",
    "vendor-2",
    "cat-arm",
  ),
  makeAsset(
    "lib-tool",
    "300 mm 標準夾爪",
    "library",
    "urdf",
    "vendor-1",
    "cat-tool",
  ),
];
const single = [
  makeAsset("single-fab", "SINGLE-晶圓機臺", "upload", "glb"),
  makeAsset("single-tool", "SINGLE-晶圓夾爪", "ai", "urdf"),
];
const assembly = [
  makeAsset("assembly", "ASSEMBLY-晶圓取放工作站", "assembly", "json"),
];
const jobs = [
  "queued",
  "running",
  "pending_review",
  "saved",
  "discarded",
  "failed",
].map((phase, i) => ({
  jobId: "job-" + i,
  name:
    "SINGLE-" + ["晶圓機臺", "夾爪", "末端治具", "機械手臂", "支架", "底座"][i],
  sourceType: i === 0 ? "video" : i % 2 ? "text" : "image",
  phase,
  attemptNo: 1,
  createdBy: "VISUAL",
  createdAt: now,
  updatedAt: now,
  canRetry: phase === "failed",
  ...(phase === "pending_review"
    ? {
        availableViews: [
          "front",
          "back",
          "left",
          "right",
          "top",
          "bottom",
          "iso",
        ],
      }
    : {}),
}));
const summary = {
  uploading: 0,
  upload_failed: 0,
  queued: 1,
  running: 1,
  pending_review: 1,
  saved: 1,
  discarded: 1,
  failed: 1,
};
const emptySummary = Object.fromEntries(
  Object.keys(summary).map((k) => [k, 0]),
);
async function actualPage(seed = true, locale = "zh-TW", width = 1440) {
  let submissions = 0;
  const p = await browser.newPage({ viewport: { width, height: 980 } });
  const mistakes = [];
  p.on("pageerror", (e) => mistakes.push(e.message));
  p.on("request", (r) => {
    if (
      new URL(r.url()).pathname.startsWith("/api/") &&
      (!(
        r.url().includes("/api/workbench/v1/") ||
        r.url().includes("/api/image2cad/v1/")
      ) ||
        r.method() !== "POST")
    )
      mistakes.push("Forbidden/noncanonical " + r.method() + " " + r.url());
  });
  await p.route("**/api/**", async (route) => {
    const req = route.request(),
      r = new URL(req.url()).pathname,
      h = await req.allHeaders();
    assert.equal(req.method(), "POST");
    assert(
      r.startsWith("/api/workbench/v1/") || r.startsWith("/api/image2cad/v1/"),
    );
    const ok = (data) =>
      route.fulfill({ json: { code: 0, message: "OK", data } });
    const body = () => req.postDataJSON();
    if (r.endsWith("access/context"))
      return ok({
        runtimeLimits: fixtureRuntimeLimits,
        editorLimits: fixtureEditorLimits,
        actorNt: "T01",
        actorName: "測試使用者",
        mediaLimits: {
          ...fixtureMediaTypes,
          interactiveRetryBaseSeconds: 10,
          imageMaxBytes: 10000000,
          videoMaxBytes: 200000000,
          videoMaxSeconds: 180,
        },
        isAdmin: true,
        workspaces: [
          {
            teamId: "visual-team",
            teamName: "Workshop 團隊",
            role: { canRead: true, canEdit: true, canSubmitRegistration: true },
          },
        ],
        activeTeamId: "visual-team",
        permissions: {
          canRead: true,
          canEdit: true,
          canSubmitRegistration: true,
        },
        libraryAdmin: true,
      });
    if (r.endsWith("asset/list")) {
      const { scope, categoryId, vendorIds } = body();
      let list =
        scope === "library"
          ? library
          : scope === "single"
            ? single
            : scope === "assembly"
              ? assembly
              : [];
      if (scope !== "library" && !seed) list = [];
      const cats =
        scope === "library"
          ? facets.categories.map((c) => ({
              ...c,
              count: list.filter(
                (a) =>
                  a.categoryId === c.id &&
                  (!vendorIds?.length || vendorIds.includes(a.vendorId)),
              ).length,
            }))
          : [];
      const vendors =
        scope === "library"
          ? facets.vendors.map((v) => ({
              ...v,
              count: list.filter(
                (a) =>
                  a.vendorId === v.id &&
                  (!categoryId || a.categoryId === categoryId),
              ).length,
            }))
          : [];
      if (categoryId) list = list.filter((a) => a.categoryId === categoryId);
      const vendorFacets = vendors.filter((v) => v.count > 0);
      if (vendorIds?.length)
        list = list.filter((a) => vendorIds.includes(a.vendorId));
      return ok({
        items: list,
        total: list.length,
        categories: cats,
        vendors,
        vendorFacets,
      });
    }
    if (r.endsWith("asset/detail"))
      return ok(
        [...single, ...library, ...assembly].find(
          (a) => a.id === body().assetId,
        ),
      );
    if (r.endsWith("asset/preview"))
      return route.fulfill({
        contentType: "image/png",
        body: body().assetId.includes("fab")
          ? photo
          : body().assetId.includes("tool")
            ? tool
            : arm,
      });
    if (r.endsWith("job/list"))
      return ok({
        items: seed ? jobs : [],
        total: seed ? jobs.length : 0,
        summary: seed ? summary : emptySummary,
      });
    if (r.endsWith("job/detail"))
      return ok(jobs.find((j) => j.jobId === body().jobId));
    if (r.endsWith("job/preview"))
      return route.fulfill({ contentType: "image/png", body: tool });
    if (r.endsWith("editor/frame")) {
      const framePng = await framePngFor(body().viewport);
      return ok({
        frameSeq: body().frameSeq,
        imageBase64: framePng,
        view: body().view,
        originalTriangles: 10,
        renderedTriangles: 10,
        approximate: false,
        backgroundBase64: framePng,
        layerBase64: framePng,
        spanMm: 1200,
        centerMm: [0, 0, 0],
        azimuth: 45,
        elevation: 30,
      });
    }
    if (r.endsWith("editor/open"))
      return ok({
        asset: assembly[0],
        scene: { schemaVersion: 1, instances: [] },
        sources: [],
        editable: true,
      });
    if (r.endsWith("config/query"))
      return ok({
        items:
          body().group === "robot_library_vendor"
            ? facets.vendors
            : facets.categories,
        total: 2,
      });
    if (r.endsWith("job/create")) {
      submissions++;
      if (submissions === 1)
        return route.fulfill({
          json: {
            code: 409,
            message: "This model name is already in use in the workspace.",
            data: null,
          },
        });
      return ok({ jobId: "job-new", attemptNo: 1, phase: "queued" });
    }
    if (r.endsWith("image/segment")) {
      const multipart = req.postDataBuffer().toString("utf8");
      assert.match(multipart, /name="points"\r\n\r\n\[/);
      assert.doesNotMatch(multipart, /name="points"; filename=/);
      return ok({
        width: 2,
        height: 2,
        maskBase64:
          "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAAAAABX3VL4AAAADElEQVR4nGP4zwAEAAUBAQC7GRCuAAAAAElFTkSuQmCC",
      });
    }
    return route.fulfill({
      status: 404,
      body: "Unexpected synthetic API " + r,
    });
  });
  return {
    p,
    mistakes,
    submissions: () => submissions,
    url: (sub) =>
      origin + sub + (sub.includes("?") ? "&" : "?") + "lang=" + locale,
  };
}
async function metadata(p) {
  return p.evaluate(() => {
    const box = (e) => {
      if (!e) return null;
      let r = e.getBoundingClientRect();
      return Object.fromEntries(
        ["x", "y", "width", "height"].map((k) => [k, Math.round(r[k])]),
      );
    };
    const rowSel = ".stepSequence .stepRow,.workbench-step";
    return {
      lang: document.documentElement.lang,
      dir: document.documentElement.dir,
      viewport: innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
      title: [...document.querySelectorAll("h1,h2")]
        .filter((e) => e.getBoundingClientRect().width > 0)
        .map((e) => e.innerText)
        .slice(0, 8),
      rail: box(document.querySelector("#appSide,.workshop > .rail")),
      header: box(document.querySelector("main > header,.workspace-crumb")),
      rows: [...document.querySelectorAll(rowSel)].map(box),
      body: document.body.innerText.slice(0, 700),
    };
  });
}
async function capture(p, name) {
  await p.waitForTimeout(250);
  await p.screenshot({
    path: path.join(output, name + ".png"),
    animations: "disabled",
  });
  return metadata(p);
}
const results = [];
try {
  // Company regression: use actual routes rather than demo-only widgets.
  {
    const { p, url, submissions, mistakes } = await actualPage(
      true,
      "zh-TW",
      1440,
    );
    try {
      await p.goto(url("generate/image"));
      const segment = p.getByRole("button", { name: "分割預覽", exact: true });
      await segment.waitFor();
      const headings = await p
        .locator(".generation-media .generation-head h2")
        .evaluateAll((elements) =>
          elements.map((e) => e.getBoundingClientRect().y),
        );
      assert.equal(headings.length, 2);
      assert(
        Math.abs(headings[0] - headings[1]) <= 1,
        "media headings align vertically",
      );
      assert(await segment.isDisabled());
      await p.locator("input[type=file]").setInputFiles({
        name: "fixture.png",
        mimeType: "image/png",
        buffer: Buffer.from(
          "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAAAAABX3VL4AAAADElEQVR4nGP4zwAEAAUBAQC7GRCuAAAAAElFTkSuQmCC",
          "base64",
        ),
      });
      await p.locator(".generation-photo").click();
      assert(await segment.isEnabled());
      await segment.click();
      await p.locator(".generation-mask").waitFor();
      const submit = p.getByRole("button", {
        name: "確認目標並送出",
        exact: true,
      });
      const name = p.locator(".model-name-control input");
      await p.locator(".generation-submit:enabled").waitFor();
      assert(await submit.isEnabled());
      await submit.click();
      assert.equal(submissions(), 0);
      assert.equal(await name.getAttribute("aria-invalid"), "true");
      assert(await name.evaluate((e) => e === document.activeElement));
      await name.fill("重複");
      await submit.click();
      await p.locator("#generation-name-issue").waitFor();
      assert.match(
        await p.locator("#generation-name-issue").innerText(),
        /此名稱已存在，請輸入其他名稱。/,
      );
      assert(await name.evaluate((e) => e === document.activeElement));
      await capture(p, "actual-image-validation");
      await name.fill("新機台");
      await submit.click();
      await p.waitForURL(/tasks/);
      assert.equal(submissions(), 2);
      for (const width of [1440, 1280]) {
        await p.setViewportSize({ width, height: 980 });
        const bounds = await p.evaluate(() => {
          const a = document
            .querySelector(".task-center-filters")
            .getBoundingClientRect();
          const b = document
            .querySelector(".task-center-query-tools")
            .getBoundingClientRect();
          return {
            sameRow: Math.abs(a.y + a.height / 2 - b.y - b.height / 2) < 4,
            overflow: document.documentElement.scrollWidth - innerWidth,
          };
        });
        assert(
          bounds.sameRow,
          "Task filters and search must share a desktop row",
        );
        assert(bounds.overflow <= 1);
        await capture(p, "actual-task-toolbar-" + width);
      }
      await p
        .getByRole("button", { name: "檢視結果", exact: true })
        .first()
        .click();
      await p.locator(".stage-review-decision").waitFor();
      assert(
        await p
          .locator(".stage-review-decision")
          .evaluate(
            (e) =>
              e.getBoundingClientRect().top -
                e.previousElementSibling.getBoundingClientRect().bottom >=
              12,
          ),
      );
      const decisionAlignment = await p
        .locator(".stage-review-decision")
        .evaluate((el) => {
          const input = el
            .querySelector(".model-name-control")
            .getBoundingClientRect();
          return [
            ...el.querySelectorAll(".generation-controls > button"),
          ].every((button) => {
            const r = button.getBoundingClientRect();
            return r.height >= 44 && Math.abs(r.bottom - input.bottom) <= 1;
          });
        });
      assert(
        decisionAlignment,
        "review actions must share field baseline and minimum height",
      );
      await capture(p, "actual-task-decision-spacing");
      await p.goto(url("generate/text"));
      await p.locator(".generation-submit").waitFor();
      assert(
        await p
          .locator(".generation-submit")
          .evaluate(
            (e) =>
              e.getBoundingClientRect().top -
                e.previousElementSibling.getBoundingClientRect().bottom >=
              12,
          ),
      );
      await capture(p, "actual-text-spacing");
      // Mobile task entries expose status/action in the initial viewport.
      await p.goto(url("tasks"));
      await p.setViewportSize({ width: 390, height: 844 });
      const toggle = p.locator(".rail-brand button[aria-expanded=true]");
      if (await toggle.count()) await toggle.click();
      await p.locator(".task-center-review").first().waitFor();
      assert(
        await p
          .locator(".task-table")
          .evaluate((e) => e.scrollWidth <= e.clientWidth + 1),
      );
      const row = p.locator(".task-table tbody tr").first();
      const [outer, action, status] = await Promise.all([
        row.boundingBox(),
        row.locator(".task-center-review").boundingBox(),
        row.locator(".task-center-status").boundingBox(),
      ]);
      assert(
        outer &&
          action &&
          status &&
          action.x + action.width <= outer.x + outer.width &&
          status.x + status.width <= outer.x + outer.width,
      );
      await capture(p, "actual-task-mobile-visible-action");
      await p.locator(".task-center-review").first().click();
      const statusModal = p.locator("dialog.queue-status-modal");
      await statusModal.waitFor();
      const modal = await statusModal.boundingBox();
      assert(modal && modal.width <= 362 && modal.height >= 150);
      await capture(p, "actual-task-mobile-status-modal");

      assert.deepEqual(mistakes, []);
    } finally {
      await p.close();
    }
  }
  for (const [name, index, route, seed] of [
    ["home", 0, "", false],
    ["image", 1, "generate/image", false],
    ["text", 2, "generate/text", false],
    ["tasks-empty", 3, "tasks", false],
    ["tasks", 3, "tasks", true],
    ["library", 4, "library", true],
    ["models-empty", 5, "models", false],
    ["models", 5, "models", true],
    ["assemblies", 5, "models/assemblies", true],
    ["editor-empty", 7, "editor/new", false],
    ["editor", 7, "editor/new", true],
  ]) {
    const refPage = await browser.newPage({
      viewport: { width: 1440, height: 980 },
    });
    const { p, mistakes, url } = await actualPage(seed);
    const record = { name };
    try {
      await refPage.goto(ref);
      if (index !== 0)
        await refPage.locator('#appNav [data-nav="' + index + '"]').click();
      if (name === "assemblies")
        await refPage
          .getByRole("button", { name: /組裝模型/ })
          .first()
          .click();
      if (name.startsWith("editor")) {
        await refPage
          .getByRole("button", { name: "新增場景", exact: true })
          .click();
        await refPage.locator("#studio").waitFor();
      }
      record.prototype = await capture(refPage, "prototype-" + name);
      await p.goto(url(route));
      if (name.startsWith("editor"))
        await p.locator(".stage-assembly-editor").waitFor();
      else await p.locator(".workspace-pane").waitFor();
      if (name === "editor") {
        await p
          .locator(".stage-source-list button")
          .filter({ hasText: "RX-6" })
          .click();
        await p
          .getByRole("button", { name: "加入到場景", exact: true })
          .click();
        await p
          .locator(".stage-assembly-canvas img[data-frame-bitmap=composite]")
          .waitFor();
      }
      if (name.startsWith("editor")) {
        const metrics = await p.evaluate(() => {
          const box = (selector) => {
            const node = document.querySelector(selector);
            if (!node || !node.getClientRects().length)
              throw Error("Missing editor chrome: " + selector);
            const { x, y, width, height } = node.getBoundingClientRect();
            return { x, y, width, height };
          };
          return {
            rail: box(".stage-editor-rail"),
            header: box(".stage-editor-header"),
            left: box(".stage-left"),
            stage: box(".stage-view-column"),
            right: box(".stage-right"),
            tools: box(".stage-editor-toolbar"),
            actions: box(".stage-editor-footer"),
            view: box(".stage-view-picker"),
            zoom: box(".stage-zoom"),
            cube: box(".stage-view-cube"),
          };
        });
        assert(
          Math.abs(metrics.rail.width - 66) <= 1,
          "V2 compact navigation rail lost",
        );
        assert(
          Math.abs(metrics.header.height - 62) <= 8,
          "V2 header height regression",
        );
        assert(
          Math.abs(metrics.left.y - metrics.right.y) <= 1,
          "Editor sidebar tops not aligned",
        );
        assert(
          metrics.actions.y >= metrics.header.y &&
            metrics.actions.y + metrics.actions.height <=
              metrics.header.y + metrics.header.height + 1,
          "Editor actions left the header",
        );
        assert(
          metrics.tools.y < metrics.stage.y + 48,
          "Floating tools displaced",
        );
        assert(
          metrics.view.y > metrics.stage.y + metrics.stage.height * 0.8,
          "View switcher must stay in the lower canvas",
        );
        assert(
          metrics.zoom.y > metrics.stage.y + metrics.stage.height * 0.8,
          "Zoom controls must stay in the lower canvas",
        );
        assert(
          metrics.cube.x > metrics.stage.x + metrics.stage.width * 0.7,
          "View cube not at canvas top-right",
        );
        record.editorChrome = metrics;
      }
      if (name === "tasks-empty") {
        const metrics = await p.locator(".task-center-empty").evaluate((el) => {
          const center = (node) => {
            const r = node.getBoundingClientRect();
            return r.x + r.width / 2;
          };
          const art = el.querySelector(".task-robot");
          const copy = el.querySelector("p");
          return {
            art: center(art),
            copy: center(copy),
            container: center(el),
            gap:
              copy.getBoundingClientRect().top -
              art.getBoundingClientRect().bottom,
          };
        });
        assert(
          Math.abs(metrics.art - metrics.container) <= 1 &&
            Math.abs(metrics.copy - metrics.art) <= 1 &&
            metrics.gap >= 8,
          "empty queue art/copy must be centered and separated",
        );
      }
      if (name === "editor") {
        const joint = await p
          .locator(".stage-joint-control")
          .first()
          .evaluate((el) => {
            const note = el.querySelector("small").getBoundingClientRect();
            const slider = el.querySelector("input").getBoundingClientRect();
            return slider.top - note.bottom;
          });
        assert(joint >= 4, "joint slider must not crowd its range annotation");
      }
      record.actual = await capture(p, "actual-" + name);
      record.errors = mistakes;
    } catch (e) {
      record.error = e.message.split("\n").slice(0, 4).join("\n");
    } finally {
      await refPage.close();
      await p.close();
    }
    results.push(record);
    console.log(name, record.error ?? "captured");
  }
  for (const [name, route, click] of [
    ["library-admin", "library/upload", null],
    [
      "six-preview",
      "models",
      (p) =>
        p
          .locator(".library-result-list li")
          .first()
          .getByRole("button", { name: "檢視", exact: true })
          .click(),
    ],
    ["result-decision", "tasks/job-2", null],
    ["demo", "", null],
  ]) {
    const { p, mistakes, url } = await actualPage(true);
    try {
      await p.goto(url(route));
      await p.locator(".workspace-pane").waitFor();
      if (click) await click(p);
      if (name === "six-preview" || name === "result-decision")
        await p.locator(".asset-six-modal img").first().waitFor();
      if (name === "demo") {
        const href = await p
          .getByRole("link", { name: /操作示範/ })
          .getAttribute("href");
        assert(href);
        await p.goto(new URL(href, origin).href);
      }
      results.push({
        name,
        actual: await capture(p, "actual-" + name),
        errors: mistakes,
      });
      if (name === "six-preview") {
        await p.locator(".six-gallery-view").last().waitFor();
        await p.getByRole("button", { name: "放大正面", exact: true }).click();
        await p.locator(".six-gallery-focused").waitFor();
        assert.equal(
          await p.locator(".six-gallery-focused .six-gallery-view").count(),
          6,
        );
        await p.locator(".six-gallery-focused").hover();
        await p.mouse.wheel(0, 140);
        await p
          .getByRole("button", { name: "目前視角：背面", exact: true })
          .waitFor();
        results.push({
          name: "six-preview-focused",
          actual: await capture(p, "actual-six-preview-focused"),
          errors: mistakes,
        });
      }
      console.log(name, "captured");
    } catch (e) {
      results.push({
        name,
        error: e.message.split("\n").slice(0, 4).join("\n"),
      });
      console.log(name, e.message.split("\n")[0]);
    } finally {
      await p.close();
    }
  }
  // Cross-page and modal layout gate. Actual UI, synthetic provider data.
  for (const width of [1440, 390]) {
    const { p, mistakes, url } = await actualPage(true, "zh-TW", width);
    await p.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    async function load(route) {
      await p.goto(url(route));
      await p.locator(".workspace-pane").waitFor();
      if (width === 390) {
        const collapse = p.locator(".rail-brand button[aria-expanded=true]");
        if (await collapse.isVisible()) await collapse.click();
      }
      await p.waitForTimeout(120);
      const identity = p.getByTestId("workspace-rail-identity");
      const rowMetrics = await identity.evaluate((el) => {
        const person = el.querySelector(".workspace-person");
        const team = el.querySelector(".workspace-team-trigger");
        const row = person.closest("button") ?? person;
        const height = (node) => node.getBoundingClientRect().height;
        const centerY = (node) => {
          const rect = node.getBoundingClientRect();
          return rect.top + rect.height / 2;
        };
        const role = person.querySelector(".workspace-role-badge");
        const name = person.querySelector(".workspace-actor-name");
        return {
          rowDelta: Math.abs(height(row) - height(team)),
          avatarDelta: Math.abs(
            height(person.querySelector(".workspace-person-avatar")) -
              height(team.querySelector(".workspace-team-avatar")),
          ),
          roleDelta: name?.getClientRects().length
            ? Math.abs(centerY(name) - centerY(role))
            : 0,
        };
      });
      assert(
        rowMetrics.rowDelta <= 2 &&
          rowMetrics.avatarDelta <= 1 &&
          rowMetrics.roleDelta <= 1,
        "consistent identity/team rows: " + JSON.stringify(rowMetrics),
      );
      assert.equal(
        await p.locator(".workshop-locale select").count(),
        1,
        "select language directly (no button/popover/select nesting)",
      );
      assert.equal(await p.locator(".workshop-locale button").count(), 0);
      const nameFields = p.locator(".model-name-label:visible");
      for (const field of await nameFields.all()) {
        const centerDelta = await field.evaluate((el) => {
          const label = el.querySelector(":scope > span");
          const badge = el.querySelector(".model-name-required");
          if (!badge?.getClientRects().length) return 0;
          const center = (node) => {
            const rect = node.getBoundingClientRect();
            return rect.top + rect.height / 2;
          };
          return Math.abs(center(label) - center(badge));
        });
        assert(
          centerDelta <= 1,
          "required badge and label must align vertically",
        );
        const fieldGap = await field.evaluate(
          (el) =>
            el.nextElementSibling.getBoundingClientRect().top -
            el.getBoundingClientRect().bottom,
        );
        assert(fieldGap >= 6, "label and input must not touch");
      }
      if (width === 390) {
        const metrics = await p.locator(".workspace-crumb").evaluate((el) => {
          const rect = (selector) =>
            el.querySelector(selector).getBoundingClientRect();
          const language = rect(":scope > .workshop-locale");
          const route = rect(":scope > span");
          const badge = rect(":scope > .workspace-current-badge");
          return {
            centerDelta: Math.abs(
              language.y + language.height / 2 - route.y - route.height / 2,
            ),
            gap: badge.top - language.bottom,
            contained: badge.right <= el.getBoundingClientRect().right + 1,
          };
        });
        assert(
          metrics.centerDelta <= 1 && metrics.gap >= 5 && metrics.contained,
          "consistent mobile breadcrumb/language/team tracks: " +
            JSON.stringify(metrics),
        );
      }
      assert(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
        route + " viewport overflow " + width,
      );
    }
    async function disabledContrast(scope) {
      const failures = await scope.evaluate((el) => {
        const lum = (rgb) => {
          const v = rgb
            .match(/[\d.]+/g)
            .slice(0, 3)
            .map(Number)
            .map((x) => {
              x /= 255;
              return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
            });
          return v[0] * 0.2126 + v[1] * 0.7152 + v[2] * 0.0722;
        };
        return Array.from(
          el.querySelectorAll(
            "button:disabled:not(.six-gallery-view,.stage-card-media)",
          ),
        )
          .filter(
            (button) =>
              button.getClientRects().length && button.innerText.trim(),
          )
          .map((button) => {
            const s = getComputedStyle(button),
              v = [lum(s.color), lum(s.backgroundColor)].sort((a, b) => a - b);
            return {
              label: button.innerText,
              opacity: Number(s.opacity),
              contrast: (v[1] + 0.05) / (v[0] + 0.05),
            };
          })
          .filter((b) => b.opacity < 0.99 || b.contrast < 4.5);
      });
      assert.deepEqual(failures, [], "disabled labels need readable contrast");
    }
    // Real pointer/keyboard states on representative controls, not class-name checks.
    async function interactionState(control) {
      await control.scrollIntoViewIfNeeded();
      const sample = () =>
        control.evaluate((el) => {
          const rect = el.getBoundingClientRect();
          const channels = (value) => value.match(/[\d.]+/g).map(Number);
          const lum = (values) =>
            values
              .slice(0, 3)
              .map((x) => {
                x /= 255;
                return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
              })
              .reduce(
                (sum, value, i) => sum + value * [0.2126, 0.7152, 0.0722][i],
                0,
              );
          const style = getComputedStyle(el);
          let background = [255, 255, 255];
          const layers = [];
          for (let node = el; node; node = node.parentElement) {
            const color = channels(getComputedStyle(node).backgroundColor);
            layers.push(color);
            if ((color[3] ?? 1) === 1) break;
          }
          for (const color of layers.reverse()) {
            const alpha = color[3] ?? 1;
            background = background.map(
              (v, i) => color[i] * alpha + v * (1 - alpha),
            );
          }
          const vals = [lum(channels(style.color)), lum(background)].sort(
            (a, b) => a - b,
          );
          return {
            width: rect.width,
            height: rect.height,
            ratio: (vals[1] + 0.05) / (vals[0] + 0.05),
            focus: el.matches(":focus-visible"),
          };
        });
      const before = await sample();
      assert(before.ratio >= 4.5, "default interaction contrast");
      await control.hover();
      await p.waitForTimeout(220);
      const hovered = await sample();
      assert(hovered.ratio >= 4.5, "hover interaction contrast");
      assert(
        Math.abs(before.width - hovered.width) <= 1 &&
          Math.abs(before.height - hovered.height) <= 1,
        "hover cannot resize the action",
      );
      // Press without firing a business action: release outside this button.
      await p.mouse.down();
      const active = await sample();
      assert(
        active.ratio >= 4.5 && Math.abs(active.height - before.height) <= 1,
        "pressed action remains legible and stable",
      );
      await p.mouse.move(width - 3, 3);
      await p.mouse.up();
      await p.keyboard.press("Tab");
      await control.focus();
      const focused = await sample();
      assert(
        focused.focus &&
          focused.ratio >= 4.5 &&
          Math.abs(focused.height - before.height) <= 1,
        "keyboard focus remains visible and stable",
      );
      await control.evaluate((el) => el.blur());
    }
    async function modal(name) {
      const d = p.locator("dialog[open]").last();
      await d.waitFor();
      const metrics = await d.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const title = el.querySelector(".modal-heading h2"),
          close = el.querySelector(".modal-close");
        const h = title?.getBoundingClientRect(),
          c = close?.getBoundingClientRect();
        const heading = el.querySelector(".modal-heading"),
          body = heading?.nextElementSibling;
        const gap =
          body && heading
            ? body.getBoundingClientRect().top -
              heading.getBoundingClientRect().bottom
            : 0;
        return {
          left: r.left,
          right: r.right,
          top: r.top,
          bottom: r.bottom,
          w: innerWidth,
          h: innerHeight,
          overflow: el.scrollWidth - el.clientWidth,
          titleOverlap:
            h && c ? Math.min(h.right, c.right) - Math.max(h.left, c.left) : 0,
          padding: h ? h.left - r.left : 0,
          gap,
        };
      });
      assert(
        metrics.left >= -1 &&
          metrics.right <= metrics.w + 1 &&
          metrics.top >= -1 &&
          metrics.bottom <= metrics.h + 1 &&
          metrics.overflow <= 2 &&
          metrics.titleOverlap <= 0 &&
          metrics.padding >= 12 &&
          metrics.gap >= 8,
        name + " " + JSON.stringify(metrics),
      );
      await disabledContrast(d);
      await capture(p, "audit-" + name + "-" + width);
      await p.keyboard.press("Escape");
      await d.waitFor({ state: "detached" });
    }
    try {
      for (const route of [
        "",
        "generate/image",
        "generate/text",
        "tasks",
        "library",
        "library/upload",
        "models",
        "models/assemblies",
      ]) {
        await load(route);
        await disabledContrast(p.locator(".workspace-pane"));
        const stateSelector = {
          "": ".workbench-steps .step-actions button:enabled",
          "generate/image": '[data-testid="media-mode-single"]',
          "generate/text": ".generation-fill",
          tasks: ".task-center-review",
          library: ".library-card-view",
          "library/upload": ".library-admin-file-zone",
          models: ".library-result-list .generation-controls > button",
          "models/assemblies":
            ".library-result-list .generation-controls > button",
        }[route];
        if (stateSelector && width === 1440) {
          const control = p.locator(stateSelector).first();
          await control.waitFor();
          await interactionState(control);
        }
        if (route === "generate/image") {
          const aligned = await p
            .locator(".generation-name-bar")
            .evaluate((bar) => {
              const group = bar.querySelector(".model-name-field");
              const outer = bar.getBoundingClientRect();
              const inner = group.getBoundingClientRect();
              const style = getComputedStyle(bar);
              return (
                Math.abs(
                  outer.right -
                    inner.right -
                    parseFloat(style.paddingRight) -
                    parseFloat(style.borderRightWidth),
                ) <= 2
              );
            });
          assert(aligned, "model name must fill the name bar");
        }
        if (["models", "models/assemblies", "library"].includes(route)) {
          assert.equal(await p.locator(".stage-admin-download").count(), 0);
          assert.equal(
            await p.getByRole("button", { name: "下載", exact: true }).count(),
            0,
          );
        }
        if (route === "generate/image" && width === 390) {
          const tops = await p
            .locator(".media-mode-icon")
            .evaluateAll((nodes) =>
              nodes.map((node) => node.getBoundingClientRect().top),
            );
          assert(
            Math.max(...tops) - Math.min(...tops) <= 1,
            "media mode glyphs must align, even if multi-image disabled",
          );
        }
        if (route === "models") {
          const controls = await p
            .locator(".library-result-list > li")
            .first()
            .locator(".generation-controls")
            .evaluate((el) => {
              const buttons = [
                ...el.querySelectorAll(":scope > button.asset-card-secondary"),
              ].map((b) => b.getBoundingClientRect());
              const [first, ...siblings] = buttons;
              const thumb = el
                .closest("li")
                .querySelector(".stage-card-media .protected-thumbnail");
              const primary = el
                .querySelector(".asset-card-primary")
                ?.getBoundingClientRect();
              const group = el.getBoundingClientRect();
              return {
                primaryFull: primary
                  ? Math.abs(primary.width - group.width) <= 2 &&
                    primary.top >=
                      Math.max(first.bottom, ...siblings.map((b) => b.bottom)) +
                        7
                  : true,
                thumbnailMargin: getComputedStyle(thumb).marginBlockEnd,
                equalHeight: siblings.every(
                  (b) => Math.abs(first.height - b.height) <= 1,
                ),
                sameRow: siblings
                  .slice(0, 2)
                  .every((b) => Math.abs(first.top - b.top) <= 1),
              };
            });
          assert.equal(controls.thumbnailMargin, "0px");
          assert(
            controls.primaryFull,
            "primary CTA must occupy a separate full-width row",
          );
          const cta = p.locator(".asset-card-primary").first();
          assert.equal(
            await cta.evaluate((el) => getComputedStyle(el).backgroundColor),
            "rgb(18, 89, 186)",
          );
          if (width === 1440) await interactionState(cta);
          assert(
            controls.equalHeight,
            "sibling model actions need equal height",
          );
          if (width === 1440)
            assert(
              controls.sameRow,
              "primary model actions must be in the same row",
            );
        }
        await capture(
          p,
          "audit-page-" + (route.replaceAll("/", "-") || "home") + "-" + width,
        );
      }
      await load("models");
      await p.getByRole("button", { name: "匯入模型", exact: true }).click();
      await modal("import");
      await p
        .getByRole("button", { name: "重命名", exact: true })
        .first()
        .click();
      await modal("rename");
      await p.locator(".stage-card-delete").first().click();
      await modal("delete");
      await p.locator(".stage-card-media").first().click();
      await p
        .locator("dialog.asset-six-modal .six-gallery-view")
        .first()
        .waitFor();
      await modal("model-preview");
      await load("library");
      await p.getByTestId("vendor-facet-trigger").click();
      await p.locator(".library-facet-popover").waitFor();
      await capture(p, "audit-library-filter-open-" + width);
      await p.keyboard.press("Escape");
      await p.getByTestId("library-edit").first().click();
      await modal("library-edit");
      await p.getByTestId("library-delete").first().click();
      await modal("library-delete");
      await p.locator(".stage-card-media").first().click();
      await p
        .locator("dialog.asset-six-modal .six-gallery-view")
        .first()
        .waitFor();
      await modal("library-preview");
      // Direct native selector: one selectable control, no intermediate dialog.
      await load("generate/text");
      const language = p.locator(".workshop-locale select");
      await language.focus();
      assert(await language.evaluate((el) => el.matches(":focus")));
      const draft = p.locator(".generation-text textarea");
      await draft.click();
      await draft.fill("Unsaved model requirements");
      const stay = p.waitForEvent("dialog").then(async (dialog) => {
        assert.equal(dialog.type(), "confirm");
        await dialog.dismiss();
      });
      await language.selectOption("de-DE");
      await stay;
      assert.equal(await language.inputValue(), "zh-TW");
      assert.equal(await draft.inputValue(), "Unsaved model requirements");
      assert.equal(
        await p.evaluate(() => localStorage.getItem("workshop.locale.v1")),
        "zh-TW",
      );
      await draft.fill("");
      await language.selectOption("de-DE");
      await p.waitForURL(/lang=de-DE/);
      await p.locator(".generation-page").waitFor();
      assert.equal(await p.locator("html").getAttribute("lang"), "de-DE");
      assert.equal(
        await p.locator(".workshop-locale select").inputValue(),
        "de-DE",
      );
      await capture(p, "audit-language-de-DE-" + width);
      assert.deepEqual(mistakes, []);
    } finally {
      await p.close();
    }
  }
  if (process.env.WORKSHOP_VISUAL_LOCALES === "1") {
    const cases = [
      "zh-TW",
      "en-US",
      "ja-JP",
      "ko-KR",
      "vi-VN",
      "th-TH",
      "id-ID",
      "hi-IN",
      "ar-SA",
      "fr-FR",
      "de-DE",
      "es-ES",
      "pt-BR",
      "it-IT",
      "nl-NL",
      "pl-PL",
      "tr-TR",
      "ru-RU",
    ];
    const routes = [
      "",
      "generate/image",
      "generate/text",
      "tasks",
      "library",
      "library/upload",
      "models",
      "models/assemblies",
      "editor/new",
    ];
    const issues = [];
    for (const code of cases) {
      const { p, mistakes, url } = await actualPage(true, code, 1280);
      try {
        for (const route of routes) {
          await p.goto(url(route));
          await p
            .locator(
              route === "editor/new"
                ? ".stage-assembly-editor"
                : ".workspace-pane",
            )
            .waitFor();
          await p.waitForTimeout(60);
          const overflow = await p.evaluate(() => {
            const structure = [
              ...document.querySelectorAll(
                ".workbench-step,.generation-panel,.stage-catalog-toolbar,.stage-library-filter-panel,.stage-catalog-heading,.library-result-list,.library-result-list > li,.stage-editor-drawer,.stage-view-column,.stage-editor-footer",
              ),
            ].filter((el) => el.getBoundingClientRect().width > 0);
            return {
              page: document.documentElement.scrollWidth - innerWidth,
              clipped: structure
                .filter((e) => {
                  const r = e.getBoundingClientRect();
                  return (
                    r.left < -1 ||
                    r.right > innerWidth + 1 ||
                    (e.scrollWidth - e.clientWidth > 3 &&
                      getComputedStyle(e).overflowX === "hidden")
                  );
                })
                .map((e) => e.className),
            };
          });
          if (overflow.page > 1 || overflow.clipped.length)
            issues.push({ code, route, ...overflow });
        }
        if (mistakes.length) issues.push({ code, mistakes });
      } finally {
        await p.close();
      }
      console.log("Locale layout", code);
    }
    results.push({
      name: "locale-layouts",
      tested: cases.length * routes.length,
      issues,
    });
    if (issues.length)
      console.log("Locale layout issues", JSON.stringify(issues));
  }
  fs.writeFileSync(
    path.join(output, "screens.json"),
    JSON.stringify(results, null, 2),
  );
  console.log("Synthetic visual capture:", output);
  assert(
    results.every((r) => !r.error && !r.errors?.length && !r.issues?.length),
    "A visual/browser regression was detected; inspect screens.json",
  );
} finally {
  await browser.close();
  await server.close();
}
