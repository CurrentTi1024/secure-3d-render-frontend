import {
  fixtureRuntimeLimits,
  fixtureEditorLimits,
} from "./fixtures/media-policy.mjs";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright-core";
import { preview } from "vite";
const server = await preview({ preview: { host: "127.0.0.1", port: 0 } });
const origin = "http://127.0.0.1:" + server.httpServer.address().port;
const browser = await chromium.launch(
  process.env.WORKSHOP_CHROMIUM
    ? { executablePath: process.env.WORKSHOP_CHROMIUM, headless: true }
    : { channel: "chrome", headless: true },
);
const screenDir = process.env.WORKSHOP_MANAGEMENT_SCREENSHOTS;
if (screenDir) mkdirSync(screenDir, { recursive: true });
const date = "2026-12-27T08:00:00.123456Z",
  teamId = "TEAM-001";
const can = { canRead: true, canEdit: true, canSubmitRegistration: true },
  deny = { canRead: false, canEdit: false, canSubmitRegistration: false };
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
let roles = [
  {
    nt: "ROOT-DEMO",
    role: "admin",
    priority: 0,
    updatedBy: "BOOTSTRAP",
    createdAt: date,
    updatedAt: date,
  },
  {
    nt: "ADMIN-DEMO",
    role: "admin",
    priority: 1,
    updatedBy: "ROOT-DEMO",
    createdAt: date,
    updatedAt: date,
  },
];
let teams = [
  {
    teamId: "TEAM-001",
    teamName: "智慧製造示範隊",
    memberNt: [
      "MEMBER-DEMO",
      "ENGINEER-DEMO",
      "SYNTHETIC-LONG-NT-1234567890123456789012345678901234567890",
      "DEMO-004",
      "DEMO-005",
      "DEMO-006",
      "DEMO-007",
      "DEMO-008",
    ],
    readOnly: false,
    createdAt: date,
    updatedAt: date,
    updatedBy: null,
  },
  {
    teamId: "TEAM-002",
    teamName: "自動化示範隊",
    memberNt: [
      "SYNTHETIC-SINGLE-LONG-OPERATOR-NT-12345678901234567890123456789012345678901234567890",
    ],
    readOnly: true,
    createdAt: date,
    updatedAt: date,
    updatedBy: null,
  },
];
teams = teams.map((team) => ({
  ...team,
  members: team.memberNt.map((nt, index) => ({
    nt,
    username: index === 0 ? "測試使用者" : null,
  })),
}));
const staleTime = "2026-12-27T08:00:01.654321Z";
const savedTime = "2026-12-27T08:00:02.654322Z";
const calls = [];
let conflict = true;
async function fixture(role, { noTeam = false } = {}) {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 940 },
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const actor =
    role === 0 ? "ROOT-DEMO" : role === 1 ? "ADMIN-DEMO" : "MEMBER-DEMO";
  await page.route("**/api/**", async (route) => {
    const req = route.request(),
      suffix = new URL(req.url()).pathname.replace("/api/workbench/v1/", "");
    const body = req.postDataJSON() ?? {};
    const headers = await req.allHeaders();
    assert.equal(req.method(), "POST");
    assert.equal(headers.authorization, undefined);
    calls.push({ role, suffix, body });
    const ok = (data) =>
      route.fulfill({ json: { code: 0, message: "Success", data } });
    const fail = (code, message) =>
      route.fulfill({ json: { code, message, data: null } });
    if (suffix === "access/context")
      return ok({
        runtimeLimits: fixtureRuntimeLimits,
        editorLimits: fixtureEditorLimits,
        actorNt: actor,
        actorName:
          role === 0 ? "系統管理員" : role === 1 ? "工作臺管理員" : "參賽者",
        role: role === null ? null : "admin",
        priority: role,
        isAdmin: role !== null,
        isSuperAdmin: role === 0,
        libraryAdmin: role !== null,
        workspaces: noTeam
          ? []
          : [{ teamId: teamId, teamName: teams[0].teamName, role: can }],
        activeTeamId: noTeam ? null : teamId,
        permissions: noTeam ? deny : can,
        readOnly: false,
      });
    if (suffix === "job/list") return ok({ items: [], total: 0, summary });
    if (suffix === "asset/list" || suffix === "config/query")
      return ok({ items: [], total: 0, categories: [], vendors: [] });
    if (suffix.startsWith("role/") || suffix.startsWith("team/")) {
      assert.equal(headers["x-team-id"], undefined);
      assert.equal(headers["x-expected-team-id"], undefined);
    }
    if (suffix === "role/list") {
      assert.equal(role, 0);
      return ok({ items: roles });
    }
    if (suffix === "role/create") {
      assert.equal(role, 0);
      assert.deepEqual(Object.keys(body), ["nt"]);
      roles.push({
        nt: body.nt,
        role: "admin",
        priority: 1,
        updatedBy: actor,
        createdAt: date,
        updatedAt: date,
      });
      return ok(roles.at(-1));
    }
    if (suffix === "role/delete") {
      assert.equal(role, 0);
      const old = roles.find((r) => r.nt === body.nt);
      assert(old && old.role === "admin" && old.priority === 1);
      assert.equal(body.expectedCreatedAt, date);
      roles = roles.filter((r) => r.nt !== body.nt);
      return ok({ nt: body.nt, deleted: true });
    }
    if (suffix === "team/list") {
      assert(role !== null);
      const keyword = (body.keyword ?? "").toLocaleLowerCase();
      const filtered = teams.filter((r) =>
        [r.teamName, r.teamId, ...r.memberNt].some((value) =>
          value.toLocaleLowerCase().includes(keyword),
        ),
      );
      return ok({
        items: filtered.slice(
          (body.page - 1) * body.pageSize,
          body.page * body.pageSize,
        ),
        total: filtered.length,
        page: body.page,
        pageSize: body.pageSize,
      });
    }
    if (suffix === "team/set-readonly") {
      assert(role !== null);
      const row = teams.find((r) => r.teamId === body.teamId);
      assert(row);
      assert.deepEqual(Object.keys(body).sort(), [
        "expectedReadOnly",
        "expectedUpdatedAt",
        "readOnly",
        "teamId",
      ]);
      assert.equal(body.expectedUpdatedAt, row.updatedAt);
      assert.equal(body.expectedReadOnly, row.readOnly);
      assert.equal(body.readOnly, !row.readOnly);
      if (conflict) {
        conflict = false;
        row.readOnly = body.readOnly;
        row.updatedAt = staleTime;
        row.updatedBy = "OTHER-ADMIN-DEMO";
        return fail(409, "Team read-only state changed.");
      }
      row.readOnly = body.readOnly;
      row.updatedAt = savedTime;
      row.updatedBy = actor;
      return ok(row);
    }
    throw Error("Unexpected API " + suffix);
  });
  return { page, context, errors };
}
async function openMenu(page) {
  await page.getByTestId("workspace-person-menu").click();
  await page.getByRole("menu").waitFor();
}
async function shot(page, name) {
  if (screenDir)
    await page.screenshot({
      path: screenDir + "/" + name + ".png",
      fullPage: true,
      animations: "disabled",
    });
}
try {
  const root = await fixture(0),
    page = root.page;
  await page.goto(origin + "/?lang=zh-TW");
  await page.getByTestId("workspace-person-menu").waitFor();
  await openMenu(page);
  assert.equal(await page.getByRole("menuitem").count(), 2);
  await shot(page, "management-menu");
  await page.keyboard.press("Escape");
  await page.getByRole("menu").waitFor({ state: "detached" });
  await page.waitForFunction(
    () => document.activeElement?.dataset.testid === "workspace-person-menu",
  );
  assert.equal(await page.getByRole("menu").count(), 0);
  assert(
    await page
      .getByTestId("workspace-person-menu")
      .evaluate((el) => document.activeElement === el),
  );
  // Repeated immediate open/close exercises the previous pre-frame focus race.
  for (let attempt = 0; attempt < 4; attempt++) {
    await openMenu(page);
    await page.keyboard.press("Escape");
    await page.getByRole("menu").waitFor({ state: "detached" });
    assert(
      await page
        .getByTestId("workspace-person-menu")
        .evaluate((el) => document.activeElement === el),
    );
  }
  await openMenu(page);
  await page.waitForFunction(
    () => document.activeElement?.getAttribute("role") === "menuitem",
  );
  await page.getByRole("menuitem", { name: "管理員管理" }).click();
  await page.getByTestId("management-roles").waitFor();
  await page.getByText("ADMIN-DEMO", { exact: true }).waitFor();
  assert.equal(
    await page.getByRole("button", { name: "刪除 ROOT-DEMO" }).count(),
    0,
  );
  const heading = await page.locator(".management-heading").boundingBox();
  const card = await page.locator(".management-table-card").boundingBox();
  assert(
    heading.y + heading.height <= card.y + 1 && card.width > 900,
    "desktop table must align below heading, not beside it",
  );
  assert.equal(
    await page.getByRole("searchbox").getAttribute("placeholder"),
    "搜尋管理員 NT",
  );
  await shot(page, "administrator-management");
  await page.getByRole("button", { name: "新增管理員" }).click();
  const formAlignment = await page.locator(".management-add").evaluate((el) => {
    const input = el.querySelector("input").getBoundingClientRect();
    const buttons = [...el.querySelectorAll("button")].map((b) =>
      b.getBoundingClientRect(),
    );
    return buttons.every(
      (r) =>
        Math.abs(r.bottom - input.bottom) <= 1 &&
        Math.abs(r.height - input.height) <= 1,
    );
  });
  assert(formAlignment, "administrator add controls share height and baseline");
  await page.getByLabel("NT", { exact: true }).fill("NEW-DEMO");
  await page.getByRole("button", { name: "儲存", exact: true }).click();
  await page.getByText("NEW-DEMO", { exact: true }).waitFor();
  await page.getByRole("button", { name: "刪除 NEW-DEMO" }).click();
  await page.getByRole("button", { name: "確認移除" }).click();
  await page
    .getByText("NEW-DEMO", { exact: true })
    .waitFor({ state: "hidden" });
  assert.equal(calls.filter((c) => c.suffix === "role/delete").length, 1);
  await openMenu(page);
  await page.getByRole("menuitem", { name: "隊伍管理" }).click();
  await page
    .getByRole("cell", { name: "智慧製造示範隊", exact: true })
    .waitFor();
  assert.equal(
    await page.getByRole("searchbox").getAttribute("placeholder"),
    "隊伍代碼、名稱或成員 NT",
  );
  await page.getByRole("searchbox").fill("engineer-demo");
  await page.getByRole("button", { name: "搜尋", exact: true }).click();
  await page
    .getByRole("cell", { name: "TEAM-002", exact: true })
    .waitFor({ state: "hidden" });
  await page.getByRole("searchbox").fill("");
  await page.getByRole("button", { name: "搜尋", exact: true }).click();
  await page.getByRole("cell", { name: "TEAM-002", exact: true }).waitFor();
  const memberButton = page.getByRole("button", {
    name: "檢視成員 智慧製造示範隊",
  });
  assert.equal((await memberButton.innerText()).trim(), "+7");
  await shot(page, "team-members-compact");
  const beforeMemberTable = await page
    .locator(".management-scroll table")
    .boundingBox();
  await memberButton.click();
  const memberList = page.getByRole("region", {
    name: "成員 NT 智慧製造示範隊",
  });
  await memberList.waitFor();
  assert(
    await memberList.evaluate(
      (el) =>
        el.scrollWidth > el.clientWidth &&
        Array.from(el.querySelectorAll("span")).every(
          (child) => getComputedStyle(child).whiteSpace === "nowrap",
        ),
    ),
  );
  const afterMemberTable = await page
    .locator(".management-scroll table")
    .boundingBox();
  assert.deepEqual(
    afterMemberTable,
    beforeMemberTable,
    "member popover cannot resize table",
  );
  await memberList.focus();
  assert(await memberList.evaluate((el) => document.activeElement === el));
  await page.getByText("ENGINEER-DEMO", { exact: true }).waitFor();
  await shot(page, "team-management");
  await page.keyboard.press("Escape");
  await memberList.waitFor({ state: "hidden" });
  const toggle = page.getByRole("switch", { name: "唯讀模式 智慧製造示範隊" });
  assert.equal(await toggle.getAttribute("aria-checked"), "false");
  await toggle.click();
  await page
    .getByText("Team read-only state changed.", { exact: true })
    .first()
    .waitFor();
  await page.waitForFunction(() => {
    const toggle = document.querySelector('[role="switch"]');
    return toggle?.getAttribute("aria-checked") === "true" && !toggle.disabled;
  });
  assert.equal(await toggle.getAttribute("aria-checked"), "true");
  assert.equal(calls.filter((c) => c.suffix === "team/set-readonly").length, 1);
  await toggle.click();
  await toggle.waitFor();
  await page.waitForFunction(
    () =>
      document
        .querySelector('[role="switch"]')
        ?.getAttribute("aria-checked") === "false",
  );
  assert.equal(calls.filter((c) => c.suffix === "team/set-readonly").length, 2);
  assert.deepEqual(
    calls
      .filter((c) => c.suffix === "team/set-readonly")
      .map((c) => c.body.expectedUpdatedAt),
    [date, staleTime],
    "Use untouched server UTC timestamp, including microseconds",
  );
  await page.getByRole("searchbox").fill("TEAM-002");
  await page.getByRole("button", { name: "搜尋", exact: true }).click();
  await page
    .getByRole("cell", { name: "智慧製造示範隊", exact: true })
    .waitFor({ state: "hidden" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await page.getByTestId("management-teams").waitFor();
  await page
    .locator(".management-scroll td")
    .filter({ hasText: "TEAM-001" })
    .waitFor();
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
    "management mobile page must not overflow outside table scroller",
  );
  await shot(page, "team-members-mobile-compact");
  await page.getByRole("button", { name: "檢視成員 智慧製造示範隊" }).click();
  const mobileMembers = page.getByRole("region", {
    name: "成員 NT 智慧製造示範隊",
  });
  await mobileMembers.waitFor();
  assert(
    await mobileMembers.evaluate(
      (el) =>
        el.scrollWidth > el.clientWidth &&
        Array.from(el.querySelectorAll("span")).every(
          (child) => getComputedStyle(child).whiteSpace === "nowrap",
        ),
    ),
  );
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  );
  await shot(page, "team-management-mobile");
  assert.deepEqual(root.errors, []);
  await root.context.close();
  const admin = await fixture(1, { noTeam: true });
  await admin.page.goto(origin + "/?lang=zh-TW");
  await openMenu(admin.page);
  assert.equal(
    await admin.page.getByRole("menuitem", { name: "管理員管理" }).count(),
    0,
  );
  await admin.page.getByRole("menuitem", { name: "隊伍管理" }).click();
  await admin.page.getByTestId("management-teams").waitFor();
  await admin.page
    .getByRole("cell", { name: "智慧製造示範隊", exact: true })
    .waitFor();
  assert.equal(await admin.page.locator(".management-danger").count(), 0);
  await admin.page.goto(origin + "/manage/administrators?lang=zh-TW");
  await admin.page.getByTestId("workspace-eligibility-page").waitFor();
  assert.deepEqual(admin.errors, []);
  await admin.context.close();
  const noTeamRoot = await fixture(0, { noTeam: true });
  await noTeamRoot.page.goto(origin + "/?lang=zh-TW");
  await openMenu(noTeamRoot.page);
  await noTeamRoot.page.getByRole("menuitem", { name: "管理員管理" }).click();
  await noTeamRoot.page.getByTestId("management-roles").waitFor();
  await noTeamRoot.context.close();
  const member = await fixture(null, { noTeam: true });
  await member.page.goto(origin + "/?lang=zh-TW");
  await member.page.getByTestId("workspace-eligibility-page").waitFor();
  assert.equal(
    await member.page.getByTestId("workspace-person-menu").count(),
    0,
  );
  await member.page.goto(origin + "/manage/teams?lang=zh-TW");
  await member.page.getByTestId("workspace-eligibility-page").waitFor();
  assert.equal(
    calls.filter((c) => c.role === null && c.suffix.startsWith("team/")).length,
    0,
  );
  await member.context.close();
  assert(
    !calls.some((c) =>
      ["team/create", "team/update", "team/delete"].includes(c.suffix),
    ),
  );
  console.log(
    "PASS real Chromium management: role0 create/remove role1; role1 team-only; zero-team admins and member denial; CAS stale reload/no retry; team search/member viewer, mobile layout, no team CRUD",
  );
} finally {
  await browser.close();
  await server.close();
}
