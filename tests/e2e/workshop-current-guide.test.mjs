import {
  fixtureMediaTypes,
  fixtureRuntimeLimits,
  fixtureEditorLimits,
} from "./fixtures/media-policy.mjs";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright-core";
const origin = (process.argv[2] || "").replace(/\/$/u, "");
if (!/^http:\/\/127\.0\.0\.1:\d+(?:\/[\w/-]+)?$/u.test(origin))
  throw Error("Supply an isolated loopback frontend preview.");
const browser = await chromium.launch({
  ...(process.env.WORKSHOP_CHROMIUM
    ? { executablePath: process.env.WORKSHOP_CHROMIUM }
    : { channel: "chrome" }),
  headless: true,
});
const evidence = process.env.WORKSHOP_DEMO_EVIDENCE_DIR;
if (evidence) mkdirSync(evidence, { recursive: true });
const permissions = {
  canRead: true,
  canEdit: true,
  canSubmitRegistration: true,
};
const base = {
  runtimeLimits: fixtureRuntimeLimits,
  editorLimits: fixtureEditorLimits,
  actorNt: "member",
  isAdmin: false,
  workspaces: [{ teamId: "team", teamName: "Team", role: permissions }],
  activeTeamId: "team",
  permissions,
  libraryAdmin: false,
  features: {
    multiImageGeneration: true,
    multiImageMaxImages: 16,
    multiImageMaxBytes: 104857600,
    surfaceCut: true,
  },
  mediaLimits: {
    ...fixtureMediaTypes,
    interactiveRetryBaseSeconds: 10,
    imageMaxBytes: 10000000,
    videoMaxBytes: 200000000,
    videoMaxSeconds: 180,
  },
};
const url =
  origin + "/workshop-live-demo.html?lang=zh-TW&demo=1&from=workbench";
async function load(data, width = 1440) {
  const p = await browser.newPage({ viewport: { width, height: 844 } });
  const leaks = [],
    errs = [];
  p.on("request", (request) => {
    const u = new URL(request.url());
    if (
      u.pathname.startsWith("/api/") &&
      !u.pathname.endsWith("access/context") &&
      p.url().includes("workshop-live-demo")
    )
      leaks.push(u.href);
  });
  p.on("pageerror", (e) => errs.push(e.message));
  await p.route("**/api/**", (r) =>
    r.fulfill({
      json: {
        code: 0,
        message: "OK",
        data: r.request().url().endsWith("access/context")
          ? data
          : { items: [], total: 0 },
      },
    }),
  );
  await p.addInitScript(() => {
    const timer = window.setTimeout.bind(window);
    window.setTimeout = (fn, ms, ...args) =>
      timer(fn, Math.max(5, Number(ms) / 3), ...args);
  });
  await p.goto(url);
  return { p, leaks, errs };
}
const player = (p) => p.locator(".demo-player");
const step = (p, n) =>
  p
    .locator(`.demo-player[data-demo-step="${n}"][data-demo-settled="true"]`)
    .waitFor({ timeout: 120000 });
const next = (p) =>
  p.getByRole("button", { name: "下一步", exact: true }).last();
const previous = (p) =>
  p.getByRole("button", { name: "上一步", exact: true }).last();
const shot = async (p, name) => {
  if (evidence) await p.screenshot({ path: evidence + "/" + name + ".png" });
};
try {
  const mobile = await load(base, 390),
    p = mobile.p;
  await p.locator(".workbench-steps").waitFor();
  await next(p).click();
  await step(p, 1);
  await p.getByTestId("multi-photo-upload-area").waitFor();
  assert.match(await p.locator(".multi-image-page").innerText(), /16/);
  assert(
    await p.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  );
  await shot(p, "mobile-multiview-entry");
  await next(p).click();
  await p.locator('[data-testid="multi-confirm-mask"]:enabled').waitFor();
  await shot(p, "mobile-multiview-mask");
  await step(p, 2);
  await previous(p).click();
  await step(p, 1);
  assert.equal(
    await p.locator('[data-testid="multi-photo-select"]').count(),
    0,
  );
  await next(p).click();
  await step(p, 2);
  await next(p).click();
  await step(p, 3);
  await p.locator("dialog[open]").waitFor();
  const geometry = await p.evaluate(() => {
    const modal = document.querySelector("dialog[open]"),
      bar = modal.querySelector(".demo-player-modal-bar");
    return {
      dialogTop: modal.getBoundingClientRect().top,
      barTop: bar.getBoundingClientRect().top,
      barBottom: bar.getBoundingClientRect().bottom,
      width: bar.getBoundingClientRect().width,
    };
  });
  assert(
    Math.abs(geometry.barTop) <= 1 &&
      geometry.dialogTop >= geometry.barBottom + 1,
    JSON.stringify(geometry),
  );
  assert(geometry.width <= 390);
  await shot(p, "mobile-iso-review");
  assert.deepEqual(mobile.leaks, []);
  assert.deepEqual(mobile.errs, []);
  await p.close();

  const off = await load({
    ...base,
    features: { multiImageGeneration: false, surfaceCut: false },
  });
  await off.p.locator(".workbench-steps").waitFor();
  assert.match(
    await off.p.locator(".demo-player-safety").innerText(),
    /尚未開放.*僅模擬/u,
  );
  await next(off.p).click();
  await step(off.p, 1);
  await off.p.getByTestId("multi-photo-upload-area").waitFor();
  assert.deepEqual(off.leaks, []);
  await off.p.close();

  for (const priority of [0, 1]) {
    const auth = await load({
      ...base,
      isAdmin: true,
      isSuperAdmin: priority === 0,
      priority,
      libraryAdmin: true,
      permissions: { ...permissions, canSubmitRegistration: false },
    });
    await auth.p.locator(".workbench-steps").waitFor();
    assert.match(
      await auth.p.locator(".demo-player-safety").innerText(),
      /無報名權限/u,
    );
    assert.match(
      await auth.p.locator(".demo-player-progress small").innerText(),
      /0 \/ 17/u,
    );
    assert.equal(await auth.p.locator(".assembly-pick").count(), 0);
    assert.equal(
      await auth.p.getByText("管理員角色", { exact: true }).count(),
      0,
    );
    assert.deepEqual(auth.leaks, []);
    await auth.p.close();
  }
  const readonly = await load({
    ...base,
    readOnly: true,
    permissions: {
      canRead: true,
      canEdit: false,
      canSubmitRegistration: false,
    },
  });
  await readonly.p.waitForURL(
    (u) => !u.pathname.endsWith("workshop-live-demo.html"),
  );
  assert.equal(await player(readonly.p).count(), 0);
  await readonly.p.close();
  const ineligible = await load({
    ...base,
    workspaces: [],
    activeTeamId: null,
    permissions: {
      canRead: false,
      canEdit: false,
      canSubmitRegistration: false,
    },
  });
  await ineligible.p.locator(".workspace-eligibility-page").waitFor();
  assert.equal(await player(ineligible.p).count(), 0);
  await ineligible.p.close();
  console.log(
    "PASS walkthrough default route role/capability guard, phone-width upload/mask/result, navigation/rewind and modal controls never cover result, no provider/model traffic.",
  );
} finally {
  await browser.close();
}
