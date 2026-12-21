import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { createServer } from "vite";
const server = await createServer({ server: { host: "127.0.0.1", port: 0 } });
await server.listen();
const browser = await chromium.launch(
  process.env.WORKSHOP_CHROMIUM
    ? { executablePath: process.env.WORKSHOP_CHROMIUM, headless: true }
    : { channel: "chrome", headless: true },
);
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const assets = ["Camera target", "Other object"].map((name, i) => ({
  id: "part" + i,
  name,
  version: 1,
  source: "upload",
  dimensions: [180, 180, 180],
  editable: false,
  locked: false,
}));
const shots = await page.evaluate(() => {
  function image(...shapes) {
    const canvas = document.createElement("canvas");
    canvas.width = 1000;
    canvas.height = 700;
    const ctx = canvas.getContext("2d");
    const coordinates = {
      chosen: [330, 245, 240, 160],
      other: [543, 302, 160, 146],
    };
    for (const shape of shapes) {
      ctx.fillStyle = shape === "chosen" ? "#a2a4a8" : "#57595c";
      ctx.fillRect(...coordinates[shape]);
    }
    return canvas.toDataURL("image/png").split(",")[1];
  }
  return {
    both: image("chosen", "other"),
    chosen: image("chosen"),
    other: image("other"),
  };
});
let frameRequests = 0;
await page.route("**/api/**", async (route) => {
  const u = new URL(route.request().url());
  const path = u.pathname.slice(5);
  const reply = (data) =>
    route.fulfill({ json: { code: 0, message: "", data } });
  if (path === "access") return reply({ role: "owner" });
  if (path === "tasks") return reply({ items: [], total: 0, revision: 1 });
  if (path === "library/taxonomy") return reply({ categories: [] });
  if (path === "catalog") {
    const items = u.searchParams.get("scope") === "single" ? assets : [];
    return reply({ items, total: items.length, revision: 1 });
  }
  if (path.startsWith("catalog/"))
    return reply(assets.find((a) => a.id === path.slice(8)));
  if (path.startsWith("drafts/") && path !== "drafts/frame") {
    const a = assets.find((a) => a.id === path.slice(7));
    return reply({
      asset: a,
      revision: 1,
      sources: [a],
      scene: {
        schemaVersion: 1,
        instances: [
          {
            id: a.id,
            assetId: a.id,
            assetVersion: 1,
            name: a.name,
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
    frameRequests++;
    const body = route.request().postDataJSON();
    const selected =
      body.points.length === 1
        ? (body.scene.instances.find((n) => n.assetId === "part0")?.id ?? "")
        : body.selected;
    const isOther =
      body.scene.instances.find((n) => n.id === selected)?.assetId === "part1";
    return reply({
      selected,
      frameSeq: body.frameSeq,
      image: shots.both,
      ...(selected
        ? {
            layer: isOther ? shots.other : shots.chosen,
            background: isOther ? shots.chosen : shots.other,
          }
        : {}),
      view: "iso",
      right: [1, 0, 0],
      up: [0, 1, 0],
      center: [0, 0, 0],
      span: 700,
      elevation: 0,
      azimuth: 0,
      calibrated: true,
    });
  }
  if (/^(preview|thumb)\//.test(path))
    return route.fulfill({
      contentType: "image/png",
      body: Buffer.from(shots.chosen, "base64"),
    });
  return route.fulfill({ status: 404, body: path });
});
const surface = page.locator(".surface");
const outline = surface.locator(
  '[data-frame-layer=current] [data-frame-bitmap="outline"]',
);
const settled = () =>
  page
    .locator(
      '.surface[aria-busy="false"] [data-frame-layer=current] [data-frame-bitmap=composite]',
    )
    .waitFor();
const rgbEqual = (value, reference) =>
  value.slice(0, 3).every((n, i) => Math.abs(n - reference[i]) < 4);
try {
  await page.goto(server.resolvedUrls.local[0]);
  await page
    .getByRole("navigation", { name: "主選單" })
    .getByRole("button", { name: "3D 編輯器", exact: true })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "新建場景", exact: true })
    .click();
  for (const asset of assets) {
    await page
      .locator("#studio-tree .studio-catalog-item")
      .getByRole("button", { name: asset.name, exact: true })
      .or(
        page
          .locator("#studio-tree")
          .getByRole("button", { name: asset.name, exact: true }),
      )
      .first()
      .click();
    await page
      .locator("#studio-catalog-preview")
      .getByRole("button", { name: "加入組裝", exact: true })
      .click();
    await settled();
  }
  await page
    .locator("#studio-tree .studio-scene-item")
    .filter({ hasText: "Camera target" })
    .click();
  await outline.waitFor();
  await settled();
  const bounds = await surface.boundingBox();
  const xy = (x, y) => [
    Math.round(bounds.x + (bounds.width * x) / 1000),
    Math.round(bounds.y + (bounds.height * y) / 700),
  ];
  async function pixels(points) {
    const screenshot = await page.screenshot();
    return page.evaluate(
      async ({ raw, points }) => {
        const img = new Image();
        img.src = "data:image/png;base64," + raw;
        await img.decode();
        const c = document.createElement("canvas");
        c.width = img.width;
        c.height = img.height;
        const ctx = c.getContext("2d");
        ctx.drawImage(img, 0, 0);
        return points.map(([x, y]) =>
          Array.from(ctx.getImageData(x, y, 1, 1).data),
        );
      },
      { raw: screenshot.toString("base64"), points },
    );
  }
  const edge = xy(330, 280);
  edge[0] -= 1;
  const interior = xy(400, 280);
  const notEdge = xy(704, 365);
  const foreground = xy(570, 350);
  const blue = ([r, g, b]) => r < 85 && g > 75 && b > 170;
  const [ring, material, otherEdge, occluder] = await pixels([
    edge,
    interior,
    notEdge,
    foreground,
  ]);
  assert.ok(blue(ring), JSON.stringify(ring));
  assert.ok(rgbEqual(material, [162, 164, 168]));
  assert.ok(!blue(otherEdge));
  assert.ok(rgbEqual(occluder, [87, 89, 92]));
  const before = frameRequests;
  await page.mouse.move(...interior);
  await page.mouse.down({ button: "right" });
  await page.mouse.move(interior[0] - 38, interior[1] + 12);
  const [moved] = await pixels([[edge[0] - 38, edge[1] + 12]]);
  assert.ok(blue(moved), JSON.stringify(moved));
  assert.equal(frameRequests, before, "during drag no extra request");
  await page.mouse.up({ button: "right" });
  await settled();
  const again = await outline.count();
  assert.equal(again, 1);
  await page.keyboard.press("Escape");
  await outline.waitFor({ state: "detached" });
  assert.ok(!blue((await pixels([edge]))[0]));
  await page.mouse.click(...interior);
  await outline.waitFor();
  await page.getByRole("button", { name: "預覽", exact: true }).click();
  await outline.waitFor({ state: "detached" });
  console.log(
    "PASS selected outline pixels: grey material, occlusion, drag, Esc, direct selection and preview",
  );
} finally {
  await browser.close();
  await server.close();
}
