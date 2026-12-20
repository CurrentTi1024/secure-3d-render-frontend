import assert from "node:assert/strict";
import path from "node:path";
import { chromium } from "playwright-core";
import { createServer } from "vite";

const server = await createServer({ server: { host: "127.0.0.1", port: 0 } });
await server.listen();
const browser = await chromium.launch({ channel: "chrome", headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 820 } });
page.setDefaultTimeout(6500);
const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aCd0AAAAASUVORK5CYII=",
  "base64",
);
const capture = process.env.WORKSHOP_CATALOG_CAPTURE_DIR;
const previewPng = capture
  ? Buffer.from(
      await page.evaluate(() => {
        const canvas = document.createElement("canvas");
        canvas.width = 480;
        canvas.height = 336;
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#f2f6fb";
        ctx.fillRect(0, 0, 480, 336);
        ctx.strokeStyle = "#d8e3ef";
        ctx.lineWidth = 1;
        for (let y = 184; y < 320; y += 20) {
          ctx.beginPath();
          ctx.moveTo(90, y);
          ctx.lineTo(400, y);
          ctx.stroke();
        }
        for (let x = 120; x < 400; x += 22) {
          ctx.beginPath();
          ctx.moveTo(x, 184);
          ctx.lineTo(x - 16, 306);
          ctx.stroke();
        }
        ctx.fillStyle = "#263d52";
        ctx.fillRect(145, 258, 96, 23);
        function rod(points, width, color) {
          ctx.strokeStyle = color;
          ctx.lineWidth = width;
          ctx.lineCap = "round";
          ctx.lineJoin = "round";
          ctx.beginPath();
          ctx.moveTo(...points[0]);
          for (const pt of points.slice(1)) ctx.lineTo(...pt);
          ctx.stroke();
        }
        rod(
          [
            [193, 259],
            [205, 197],
            [296, 165],
            [315, 114],
            [351, 113],
          ],
          44,
          "#91abc4",
        );
        rod(
          [
            [193, 259],
            [205, 197],
            [296, 165],
            [315, 114],
            [351, 113],
          ],
          30,
          "#c2d6e8",
        );
        for (const [x, y, r] of [
          [193, 256, 17],
          [205, 197, 22],
          [296, 165, 22],
          [315, 114, 18],
        ]) {
          ctx.fillStyle = "#6f8ba6";
          ctx.beginPath();
          ctx.arc(x, y, r, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "#dce8f3";
          ctx.beginPath();
          ctx.arc(x, y, r * 0.48, 0, Math.PI * 2);
          ctx.fill();
        }
        rod(
          [
            [345, 111],
            [370, 112],
            [378, 119],
          ],
          12,
          "#334f67",
        );
        rod(
          [
            [345, 111],
            [369, 108],
            [379, 100],
          ],
          11,
          "#334f67",
        );
        return canvas.toDataURL("image/png").split(",")[1];
      }),
      "base64",
    )
  : png;
const sets = {
  single: Array.from(
    { length: 19 },
    (_, i) => "Part " + String(i + 1).padStart(2, "0"),
  ),
  assembly: Array.from(
    { length: 12 },
    (_, i) => "Assembly " + String(i + 1).padStart(2, "0"),
  ),
  library: Array.from(
    { length: 12 },
    (_, i) => "Robot " + String(i + 1).padStart(2, "0"),
  ),
};
const calls = [];
const sceneWrites = [];
const asset = (id) => ({
  id,
  name: id,
  dimensions: [30, 20, 10],
  version: 1,
  locked: false,
  editable: false,
  source: "import",
});
let delaySlowQuery;
let releaseSlowQuery;
delaySlowQuery = new Promise((resolve) => {
  releaseSlowQuery = resolve;
});
let delaySlowAsset;
let releaseSlowAsset;
delaySlowAsset = new Promise((resolve) => {
  releaseSlowAsset = resolve;
});
await page.route("**/api/**", async (route) => {
  const url = new URL(route.request().url());
  const path = url.pathname.slice(5);
  const reply = (data) =>
    route.fulfill({ json: { code: 0, message: "", data } });
  if (path === "access") return reply({ role: "owner" });
  if (path === "tasks") return reply({ items: [], total: 0, revision: 1 });
  if (path === "catalog") {
    const scope = url.searchParams.get("scope");
    const pageNo = Number(url.searchParams.get("page") || 1);
    const query = url.searchParams.get("query") || "";
    const insideEditor = url.searchParams.has("exclude");
    if (!insideEditor || !Object.hasOwn(sets, scope))
      return reply({ items: [], total: 0, revision: 1 });
    const category = url.searchParams.get("category");
    calls.push({ scope, pageNo, query, category });
    if (query === "slow") await delaySlowQuery;
    const items =
      scope === "library" && category !== "arm"
        ? category === "quadruped"
          ? ["Rover"]
          : []
        : query
          ? [query + "-" + scope]
          : sets[scope];
    const slice = items.slice((pageNo - 1) * 9, pageNo * 9);
    if (!query && scope === "single" && pageNo === 2) slice[0] = items[8];
    return reply({
      items: slice.map((id) => ({ id, name: id })),
      total: items.length,
      revision: 1,
    });
  }
  if (path.startsWith("catalog/")) {
    const id = decodeURIComponent(path.slice("catalog/".length));
    if (id === "Part 01") await delaySlowAsset;
    return reply(asset(id));
  }
  if (path.startsWith("drafts/") && !path.endsWith("/frame")) {
    const id = decodeURIComponent(path.slice("drafts/".length));
    const a = asset(id);
    return reply({
      asset: a,
      revision: 1,
      sources: [a],
      scene: {
        schemaVersion: 1,
        instances: [
          {
            id: "draft",
            assetId: id,
            assetVersion: 1,
            name: id,
            positionMm: [0, 0, 0],
            rotationDeg: [0, 0, 0],
            joints: {},
            parentId: "",
            linkId: "",
          },
        ],
      },
    });
  }
  if (path === "drafts/frame") {
    const body = route.request().postDataJSON();
    sceneWrites.push(body.scene.instances);
    return reply({
      frameSeq: body.frameSeq,
      view: "iso",
      right: [1, 0, 0],
      up: [0, 0, 1],
      center: [0, 0, 0],
      span: 1,
      elevation: 0,
      azimuth: 0,
      selected: "",
      calibrated: false,
      image: png.toString("base64"),
    });
  }
  if (/^(preview|thumb)\//.test(path))
    return route.fulfill({ contentType: "image/png", body: previewPng });
  return route.fulfill({ status: 404, json: { code: 404, message: path } });
});
const button = (root, name) => root.getByRole("button", { name, exact: true });
const tree = page.locator("#studio-tree");
const group = (scope) => tree.locator('details[data-scope="' + scope + '"]');
const list = (scope) => group(scope).locator(".studio-catalog-item");
const preview = page.locator(".studio-catalog-preview");

const more = (scope) => button(group(scope), "載入更多");
async function assertDesktopAnchor() {
  await page.waitForFunction(() => {
    const tree = document.querySelector("#studio-tree");
    const row = tree?.querySelector(".studio-catalog-item[aria-pressed=true]");
    const card = document.querySelector("#studio-catalog-preview");
    const canvas = card?.parentElement;
    if (!tree || !row || !card || !canvas) return false;
    const cardRect = card.getBoundingClientRect();
    const bounds = canvas.getBoundingClientRect();
    const expected = Math.max(
      bounds.y + 8,
      Math.min(
        bounds.bottom - cardRect.height - 8,
        row.getBoundingClientRect().y,
      ),
    );
    return (
      Math.abs(cardRect.y - expected) <= 2 &&
      Math.abs(cardRect.x - tree.getBoundingClientRect().right - 8) <= 2
    );
  });
  const card = await preview.boundingBox();
  const canvas = await page.locator(".viewport").boundingBox();
  const props = await page.locator("#studio-properties").boundingBox();
  assert.ok(card.width >= 370 && card.width <= 385);
  assert.ok(card.x + card.width <= canvas.x + canvas.width);
  assert.ok(card.y + card.height <= canvas.y + canvas.height);
  assert.ok(
    card.x + card.width < props.x,
    "preview must sit on left side of canvas, not inside properties",
  );
  return { card, canvas };
}
try {
  await page.goto(server.resolvedUrls.local[0]);
  await button(
    page.getByRole("navigation", { name: "主選單" }),
    "3D 編輯器",
  ).click();
  await button(page.getByRole("dialog"), "新建場景").click();
  await button(group("single"), "Part 09").waitFor();
  await button(group("assembly"), "Assembly 09").waitFor();
  const libraryCategories = group("library").locator("details[data-category]");
  assert.equal(await libraryCategories.count(), 7);
  assert.equal(
    await group("library").locator("details[data-category][open]").count(),
    0,
  );
  assert.deepEqual(calls.map(({ scope }) => scope).sort(), [
    "assembly",
    "single",
  ]);
  const category = (id) =>
    group("library").locator(`details[data-category="${id}"]`);
  if (capture) {
    await group("single").locator("summary").click();
    await group("assembly").locator("summary").click();
    await page.screenshot({
      path: path.join(capture, "studio-library-all-categories.png"),
    });
    await group("single").locator("summary").click();
    await group("assembly").locator("summary").click();
  }
  await category("arm").locator("summary").focus();
  await page.keyboard.press("Enter");
  await button(group("library"), "Robot 09").waitFor();
  assert.equal(
    calls.filter(({ scope }) => scope === "library")[0].category,
    "arm",
  );
  for (const scope of Object.keys(sets))
    assert.equal(await list(scope).count(), 9);
  assert.deepEqual(calls.map(({ scope, pageNo }) => [scope, pageNo]).sort(), [
    ["assembly", 1],
    ["library", 1],
    ["single", 1],
  ]);

  if (capture) {
    await group("single").locator("summary").click();
    await group("assembly").locator("summary").click();
    const model = button(group("library"), "Robot 02");
    await model.hover();
    await page.waitForFunction(() => {
      const row = document.querySelector(".studio-catalog-item:hover");
      return (
        row && getComputedStyle(row).backgroundColor === "rgb(237, 245, 255)"
      );
    });
    await model.click();
    await preview.locator("img").evaluate((el) => el.decode());
    assert.equal(await model.getAttribute("aria-pressed"), "true");
    await page.mouse.move(725, 115);
    await page.waitForFunction(() => {
      const row = document.querySelector(
        ".studio-catalog-item[aria-pressed=true]",
      );
      return (
        row && getComputedStyle(row).backgroundColor === "rgb(220, 236, 255)"
      );
    });
    await more("library").scrollIntoViewIfNeeded();
    await assertDesktopAnchor();
    await page.screenshot({
      path: path.join(capture, "studio-model-library-desktop.png"),
      animations: "disabled",
    });
    await button(preview, "關閉預覽").click();
    await group("single").locator("summary").click();
    await group("assembly").locator("summary").click();
  }
  await more("single").evaluate((el) => {
    el.click();
    el.click();
  });
  await button(group("single"), "Part 18").waitFor();
  assert.equal(await list("single").count(), 17);
  assert.equal(await button(group("single"), "Part 09").count(), 1);
  assert.deepEqual(
    calls.slice(3).map(({ scope, pageNo }) => [scope, pageNo]),
    [["single", 2]],
  );
  await more("assembly").click();
  await button(group("assembly"), "Assembly 12").waitFor();
  assert.equal(await list("library").count(), 9);
  assert.equal(await more("assembly").count(), 0);
  assert.deepEqual(
    calls.slice(3).map(({ scope, pageNo }) => [scope, pageNo]),
    [
      ["single", 2],
      ["assembly", 2],
    ],
  );
  await more("single").click();
  await button(group("single"), "Part 19").waitFor();

  const afterSingle = calls.length;
  await button(category("arm"), "載入更多").click();
  await button(category("arm"), "Robot 12").waitFor();
  await category("quadruped").locator("summary").click();
  await button(category("quadruped"), "Rover").waitFor();
  assert.deepEqual(
    calls.slice(afterSingle).map(({ category, pageNo }) => [category, pageNo]),
    [
      ["arm", 2],
      ["quadruped", 1],
    ],
  );
  await button(category("quadruped"), "Rover").click();
  await button(preview, "加入組裝").waitFor();
  await category("quadruped").locator("summary").click();
  await preview.waitFor({ state: "detached" });

  assert.equal(await more("single").count(), 0);
  const lower = button(group("single"), "Part 19");
  await lower.click();
  await button(preview, "加入組裝").waitFor();
  const lowerPosition = await assertDesktopAnchor();
  const row = await lower.boundingBox();
  assert.ok(
    row.y > lowerPosition.card.y,
    "a low anchor should clamp toward canvas top",
  );
  await button(preview, "關閉預覽").click();

  await button(group("single"), "Part 01").click();
  await button(group("single"), "Part 02").click();
  await preview.getByRole("heading", { name: "Part 02" }).waitFor();
  await button(preview, "加入組裝").waitFor();
  releaseSlowAsset();
  assert.equal(await page.getByRole("dialog").count(), 0);
  const before = await tree.evaluate(async (node) => {
    node.scrollTop = 0;
    return node.scrollTop;
  });
  const beforeScroll = await assertDesktopAnchor();
  await tree.hover();
  await page.mouse.wheel(0, 190);
  await page.waitForFunction(
    () => document.querySelector("#studio-tree").scrollTop > 0,
  );
  assert.ok((await tree.evaluate((node) => node.scrollTop)) > before);
  const afterScroll = await assertDesktopAnchor();
  assert.ok(
    afterScroll.card.y < beforeScroll.card.y,
    "card must follow its selected row on scroll",
  );
  assert.ok(await button(group("library"), "Robot 02").isEnabled());
  await button(preview, "左側").click();
  await preview.locator("img[src*='/left?v=1']").waitFor();
  await page.keyboard.press("Escape");
  await preview.waitFor({ state: "detached" });
  assert.ok(
    await button(group("single"), "Part 02").evaluate(
      (el) => el === document.activeElement,
    ),
  );

  const search = tree.getByRole("textbox");
  const slowSeen = page.waitForRequest(
    (r) => new URL(r.url()).searchParams.get("query") === "slow",
  );
  await search.fill("slow");
  await slowSeen;
  await search.fill("fast");
  await button(group("single"), "fast-single").waitFor();
  const slowComplete = page.waitForResponse(
    (r) => new URL(r.url()).searchParams.get("query") === "slow",
  );
  releaseSlowQuery();
  await slowComplete;
  assert.equal(await button(group("single"), "slow-single").count(), 0);
  assert.equal(await button(group("single"), "fast-single").count(), 1);
  await button(category("arm"), "fast-library").waitFor();
  assert.ok(
    calls
      .filter(({ query }) => query === "fast")
      .every(
        ({ scope, category }) => scope !== "library" || category === "arm",
      ),
  );
  await button(group("single"), "fast-single").click();
  await button(preview, "加入組裝").click();
  await page.locator(".surface img").first().waitFor();
  assert.equal(sceneWrites.at(-1).length, 1);
  assert.equal(sceneWrites.at(-1)[0].assetId, "fast-single");
  await preview.waitFor({ state: "detached" });

  await button(page, "收起屬性欄").click();
  await page.setViewportSize({ width: 390, height: 844 });
  await button(group("single"), "fast-single").click();
  await button(preview, "加入組裝").waitFor();
  const mobileTree = await tree.boundingBox();
  const mobilePreview = await preview.boundingBox();
  assert.ok(
    mobileTree.y + mobileTree.height <= mobilePreview.y + 1,
    "phone catalog and preview cannot cover one another",
  );
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth === innerWidth,
    ),
  );

  if (capture) {
    await preview.locator("img").evaluate((el) => el.decode());
    await page.screenshot({
      path: path.join(capture, "studio-model-library-mobile.png"),
      animations: "disabled",
    });
  }
  console.log(
    "PASS: independent paging, anchored canvas card clamping and scrolling, stale search/detail rejection, Escape, add and mobile",
  );
} finally {
  releaseSlowAsset();
  releaseSlowQuery();
  await browser.close();
  await server.close();
}
