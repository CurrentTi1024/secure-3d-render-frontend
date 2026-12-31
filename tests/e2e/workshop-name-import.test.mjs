import {
  fixtureMediaTypes,
  fixtureRuntimeLimits,
  fixtureEditorLimits,
} from "./fixtures/media-policy.mjs";
/** Browser contract regression: actual Workbench homepage import route must
 * carry the entire valid canonical display suffix, and not silently truncate. */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright-core";
import { createServer } from "vite";

const server = await createServer({
  server: { host: "127.0.0.1", port: 0, hmr: false },
});
await server.listen();
const browser = await chromium.launch(
  process.env.WORKSHOP_CHROMIUM
    ? { executablePath: process.env.WORKSHOP_CHROMIUM, headless: true }
    : { channel: "chrome", headless: true },
);

const positions = Buffer.alloc(36);
[0, 0, 0, 1, 0, 0, 0, 1, 0].forEach((n, i) => positions.writeFloatLE(n, i * 4));
const json = Buffer.from(
  JSON.stringify({
    asset: { version: "2.0" },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    buffers: [{ byteLength: positions.length }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: positions.length }],
    accessors: [
      {
        bufferView: 0,
        componentType: 5126,
        count: 3,
        type: "VEC3",
        min: [0, 0, 0],
        max: [1, 1, 0],
      },
    ],
  }),
);
const padded = Buffer.concat([
  json,
  Buffer.alloc((4 - (json.length % 4)) % 4, 32),
]);
const header = Buffer.alloc(20);
header.write("glTF");
header.writeUInt32LE(2, 4);
header.writeUInt32LE(20 + padded.length + 8 + positions.length, 8);
header.writeUInt32LE(padded.length, 12);
header.write("JSON", 16);
const bin = Buffer.alloc(8);
bin.writeUInt32LE(positions.length, 0);
bin.writeUInt32LE(0x004e4942, 4);
const glb = Buffer.concat([header, padded, bin, positions]);

const submittedName = "夾具".repeat(45) + " (R/L):<A>?";
const overlong = "臂".repeat(129);
let imported;
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  await page.route("**/api/**", async (route) => {
    const r = route.request();
    const path = new URL(r.url()).pathname;
    const ok = (data) =>
      route.fulfill({ json: { code: 0, message: "Success", data } });
    if (path.endsWith("access/context"))
      return ok({
        runtimeLimits: fixtureRuntimeLimits,
        editorLimits: fixtureEditorLimits,
        actorNt: "NT001",
        actorName: "Test User",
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
        features: {},
        mediaLimits: {
          ...fixtureMediaTypes,
          interactiveRetryBaseSeconds: 10,
          imageMaxBytes: 10000000,
          videoMaxBytes: 200000000,
          videoMaxSeconds: 180,
        },
      });
    if (path.endsWith("asset/list"))
      return ok({ items: [], total: 0, page: 1, pageSize: 9 });
    if (path.endsWith("job/list"))
      return ok({
        items: [],
        total: 0,
        page: 1,
        pageSize: 9,
        summary: {
          uploading: 0,
          upload_failed: 0,
          queued: 0,
          running: 0,
          pending_review: 0,
          failed: 0,
          saved: 0,
          discarded: 0,
        },
      });
    if (path.endsWith("asset/import")) {
      const bytes = r.postDataBuffer();
      const raw = bytes.toString("utf8");
      imported = raw.match(/name="name"\r\n\r\n([^\r\n]+)\r\n/)?.[1];
      assert.equal(imported, submittedName);
      assert(raw.includes(createHash("sha256").update(glb).digest("hex")));
      assert(bytes.includes(glb));
      return ok({ id: "asset-1", name: "SINGLE-" + imported });
    }
    return route.fulfill({ status: 404, body: "Unexpected API " + path });
  });
  await page.goto(server.resolvedUrls.local[0] + "?teamId=team-1");
  await page.getByRole("button", { name: "匯入現場模型", exact: true }).click();
  const dialog = page.locator("dialog.model-import-modal");
  await dialog.waitFor();
  await dialog.locator('input[type="file"]').setInputFiles({
    name: overlong + ".glb",
    mimeType: "model/gltf-binary",
    buffer: glb,
  });
  const name = dialog.locator(".model-name-control input");
  assert.equal(
    await name.inputValue(),
    overlong,
    "do not silently truncate the proposed filename",
  );
  await dialog.getByRole("button", { name: "匯入", exact: true }).click();
  await dialog
    .getByText("名稱不得包含不支援字元，且最多 128 個字元。", { exact: true })
    .waitFor();
  assert.equal(imported, undefined);
  assert(await name.evaluate((element) => element === document.activeElement));
  await name.fill("ＳＩＮＧＬＥ－" + submittedName);
  mkdirSync(".local", { recursive: true });
  await page.screenshot({ path: ".local/name-import-long-preview.png" });
  await dialog.getByRole("button", { name: "匯入", exact: true }).click();
  await dialog.waitFor({ state: "detached" });
  assert.equal(imported, submittedName);
  console.log(
    "PASS: home import route exposes overlong filename for correction, preserves punctuation/long canonical name and original GLB+SHA.",
  );
} finally {
  await browser.close();
  await server.close();
}
