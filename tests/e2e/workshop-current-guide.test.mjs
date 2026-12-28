import assert from "node:assert/strict";
import { chromium } from "playwright-core";
const origin = (process.argv[2] || "").replace(/\/$/u, "");
if (!/^http:\/\/127\.0\.0\.1:\d+(?:\/[\w/-]+)?$/u.test(origin))
  throw Error("Supply an isolated loopback frontend preview.");
const browser = await chromium.launch(
  process.env.WORKSHOP_CHROMIUM
    ? { executablePath: process.env.WORKSHOP_CHROMIUM, headless: true }
    : { channel: "chrome", headless: true },
);
const base = {
  actorNt: "fixture",
  isAdmin: false,
  isSuperAdmin: false,
  priority: null,
  workspaces: [
    {
      teamId: "team",
      teamName: "Team",
      role: { canRead: true, canEdit: true, canSubmitRegistration: true },
    },
    {
      teamId: "team2",
      teamName: "Team 2",
      role: { canRead: true, canEdit: true, canSubmitRegistration: true },
    },
  ],
  activeTeamId: "team",
  permissions: { canRead: true, canEdit: true, canSubmitRegistration: true },
  libraryAdmin: false,
  features: { multiImageGeneration: true, surfaceCut: true },
};
const url = origin + "/workshop-live-demo.html?lang=zh-TW&from=workbench";
async function load(data, width = 1440) {
  const p = await browser.newPage({ viewport: { width, height: 900 } });
  const leaks = [],
    errs = [];
  p.on("request", (req) => {
    const u = new URL(req.url());
    if (
      /^https?:$/u.test(u.protocol) &&
      (u.origin !== new URL(origin).origin ||
        (u.pathname.includes("/api/") &&
          !u.pathname.endsWith("access/context")) ||
        /\.(glb|urdf|zip)$/i.test(u.pathname))
    )
      leaks.push(u.href);
  });
  p.on("pageerror", (error) => errs.push(error.message));
  await p.route("**/api/workbench/v1/access/context", (route) =>
    route.fulfill({ json: { code: 0, message: "OK", data } }),
  );
  await p.goto(url);
  return { p, leaks, errs };
}
const guide = (p) => p.locator("main.current-guide");
const at = (p, key) =>
  p.locator(`main.current-guide[data-guide-key="${key}"]`).waitFor();
try {
  const member = await load(base),
    p = member.p;
  await at(p, "home");
  assert.equal(await p.locator(".current-guide-chapters button").count(), 25);
  assert.equal(
    await p
      .getByRole("button", {
        name: /管理員角色|管理 Robot Library|查詢隊伍與唯讀設定/,
      })
      .count(),
    0,
  );
  const nav = p.locator(".current-guide-chapters button");
  for (let i = 0; i < (await nav.count()); i++) {
    await nav.nth(i).click();
    const screenshot = p.locator(".current-guide-image img");
    await screenshot.evaluate((el) => el.decode());
    assert(await screenshot.evaluate((el) => el.naturalWidth > 100));
    assert.equal(await nav.nth(i).getAttribute("aria-current"), "step");
  }
  await p.getByRole("button", { name: "自動播放", exact: true }).click();
  await at(p, "home");
  await p.waitForFunction(
    () =>
      document
        .querySelector("main.current-guide")
        ?.getAttribute("data-guide-step") === "1",
    {},
    { timeout: 8000 },
  );
  await p.getByRole("button", { name: "暫停", exact: true }).click();
  await p.getByRole("button", { name: "下一步", exact: true }).click();
  await at(p, "modes");
  await p.getByRole("button", { name: "放大畫面", exact: true }).click();
  await p.locator("dialog.current-guide-zoom[open]").waitFor();
  await p.keyboard.press("Escape");
  await p
    .locator("dialog.current-guide-zoom[open]")
    .waitFor({ state: "detached" });
  await p.getByRole("button", { name: /填寫名稱/ }).click();
  await at(p, "multi-name");
  await p.screenshot({
    path: ".local/current-guide-multi-name-desktop.png",
    fullPage: true,
  });
  await p.setViewportSize({ width: 390, height: 844 });
  assert(
    await p.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  );
  assert(
    await p.evaluate(() => {
      const badge = document
        .querySelector(".current-guide-badge")
        .getBoundingClientRect();
      const nav = document
        .querySelector(".current-guide-chapters")
        .getBoundingClientRect();
      return nav.top >= badge.bottom + 8;
    }),
    "Guide badge and chapter navigation must not overlap at mobile width.",
  );
  await p.screenshot({
    path: ".local/current-guide-multi-name-mobile.png",
    fullPage: true,
  });
  assert.deepEqual(member.leaks, []);
  assert.deepEqual(member.errs, []);
  await p.close();
  const off = await load({
    ...base,
    features: { multiImageGeneration: false, surfaceCut: false },
  });
  await at(off.p, "home");
  assert.equal(
    await off.p
      .getByRole("button", { name: /多個角度|獨立標記|移除 GLB/ })
      .count(),
    0,
  );
  await off.p.close();
  const administrator = await load({
    ...base,
    isAdmin: true,
    priority: 1,
    libraryAdmin: true,
  });
  await at(administrator.p, "home");
  await administrator.p
    .getByRole("button", { name: /查詢隊伍與唯讀設定/ })
    .click();
  await at(administrator.p, "admin-teams");
  await administrator.p
    .locator(".current-guide-image img")
    .evaluate((el) => el.decode());
  assert.equal(
    await administrator.p.getByRole("button", { name: /管理員角色/ }).count(),
    0,
  );
  assert.deepEqual(administrator.leaks, []);
  await administrator.p.close();
  const root = await load({
    ...base,
    isAdmin: true,
    isSuperAdmin: true,
    priority: 0,
    libraryAdmin: true,
  });
  await at(root.p, "home");
  await root.p.getByRole("button", { name: /管理員角色/ }).click();
  await at(root.p, "admin-roles");
  await root.p
    .locator(".current-guide-image img")
    .evaluate((el) => el.decode());
  assert.deepEqual(root.leaks, []);
  await root.p.close();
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
  assert.equal(await guide(readonly.p).count(), 0);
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
  assert.equal(await guide(ineligible.p).count(), 0);
  await ineligible.p.close();
  console.log(
    "PASS current walkthrough: every member step actual screenshot decodes, step navigation/autoplay/pause/zoom, mobile layout, capability gates, admin/superadmin guide, denied readonly/ineligible guide, no provider/API/model transfer.",
  );
} finally {
  await browser.close();
}
