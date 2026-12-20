import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { createServer } from "vite";
assert.equal(process.env.LOCAL_DEMO, "1");
const origin = process.env.WORKSHOP_TEST_ORIGIN;
const server = origin
  ? undefined
  : await createServer({ server: { host: "127.0.0.1", port: 0 } });
await server?.listen();
const endpoint = (origin ?? server?.resolvedUrls.local[0])?.replace(/\/$/, "");
assert.ok(
  endpoint?.startsWith("http://127.0.0.1:"),
  "Use isolated local demo only",
);
const browser = await chromium.launch({
  channel: "chrome",
  headless: true,
  args: ["--disable-webgl", "--disable-crashpad-for-testing"],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.setDefaultTimeout(6500);
const errors = [];
let frames = 0;
page.on("pageerror", (e) => errors.push(e.message));
page.on("response", (r) => {
  if (r.url().endsWith("/drafts/frame")) frames++;
  if (r.url().includes("/api/")) {
    if (!r.ok()) errors.push([r.url(), r.status()]);
    if (!/image\/png|application\/json/.test(r.headers()["content-type"]))
      errors.push("Unexpected data");
  }
});
const button = (name) =>
  page.getByRole("button", { name, exact: true }).first();
const click = (name) => button(name).click();
const rendered = () =>
  page.waitForResponse((r) => r.url().endsWith("/drafts/frame") && r.ok());
const nextFrame = async (fn) => {
  await Promise.all([rendered(), fn()]);
  await page.waitForFunction(
    () =>
      document.querySelector(".surface [data-frame-layer=current] img")
        ?.naturalWidth > 0,
  );
};
try {
  await page.goto(endpoint);
  const state = await (await page.request.get(endpoint + "/api/state"))
    .json()
    .then(unwrap);
  assert.ok(state.demo);
  if (!state.assets.length) {
    await click("載入本機示範模型");
    await page.locator(".card img").first().waitFor();
  }
  const suffix = Date.now();
  const robot = "SINGLE-TestArm" + suffix;
  await click("我的模型");
  await click("匯入模型");
  const upload = page.getByRole("dialog", { name: "匯入模型" });
  await upload.getByLabel("模型檔案").setInputFiles({
    name: "model.rar",
    mimeType: "application/vnd.rar",
    buffer: Buffer.from("synthetic"),
  });
  await upload
    .getByRole("alert")
    .filter({ hasText: /32 MiB.*7z/ })
    .waitFor();
  const failedUpload = page.waitForResponse((r) =>
    r.url().endsWith("/api/upload"),
  );
  await page.locator("input[type=file]").setInputFiles({
    name: "missing.urdf",
    mimeType: "application/xml",
    buffer: Buffer.from(
      '<robot name="test"><link name="base"><visual><geometry><mesh filename="missing.stl"/></geometry></visual></link></robot>',
    ),
  });
  await upload.getByLabel("模型名稱").fill("缺失依赖");
  await upload.getByRole("button", { name: "匯入", exact: true }).click();
  const rejected = await failedUpload;
  assert.equal(rejected.status(), 200);
  const problem = await rejected.json();
  assert.equal(problem.code, 422);
  assert.match(problem.message, /ZIP/);
  await page.getByText(problem.message, { exact: true }).waitFor();

  await page.locator("input[type=file]").setInputFiles({
    name: robot + ".urdf",
    mimeType: "application/xml",
    buffer: Buffer.from(
      '<robot name="test"><link name="base"><visual><geometry><box size=".1 .04 .06"/></geometry></visual></link><link name="tip"><visual><origin xyz=".08 0 0"/><geometry><box size=".1 .02 .04"/></geometry></visual></link><joint name="J2" type="revolute"><parent link="base"/><child link="tip"/><axis xyz="0 0 1"/><limit lower="-2" upper="2"/></joint></robot>',
    ),
  });
  await upload.getByLabel("模型名稱").fill(robot + ".zip");
  await upload.getByRole("button", { name: "匯入", exact: true }).click();
  await page.getByRole("heading", { name: robot, exact: true }).waitFor();
  await page.getByRole("radio", { name: "組裝模型", exact: true }).click();
  await click("新建組裝");
  await click(robot);
  await nextFrame(() => click("加入組裝"));
  const slider = page.locator("input[type=range]");
  const r = await slider.boundingBox();
  await page.mouse.move(r.x + r.width / 2, r.y + 5);
  await page.mouse.down();
  const initial = frames;
  await page.mouse.move(r.x + r.width * 0.75, r.y + 5, { steps: 10 });
  assert.equal(frames, initial);
  await nextFrame(() => page.mouse.up());
  assert.equal(frames, initial + 1);
  const value = await slider.inputValue();
  assert.notEqual(Number(value), 0);
  await click("視角");
  for (const v of ["正視", "後視", "左視", "右視", "俯視", "仰視", "等角視圖"])
    await nextFrame(() => click(v));
  const box = await page.locator(".surface").boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down({ button: "right" });
  await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.6);
  await nextFrame(() => page.mouse.up({ button: "right" }));
  assert.notEqual(await page.locator(".axes input").nth(3).inputValue(), "0");
  const current = await (await page.request.get(endpoint + "/api/state"))
    .json()
    .then(unwrap);
  assert.equal(
    current.revision,
    state.revision + (state.assets.length ? 1 : 2),
  );
  await click("儲存");
  const naming = page.getByRole("dialog", { name: "儲存組裝" });
  assert.equal(await naming.getByLabel("組裝名稱").inputValue(), "新組裝");
  assert.equal(
    await naming.locator(".model-name-prefix").innerText(),
    "ASSEMBLY-",
  );
  await naming.getByLabel("組裝名稱").fill("Assembly" + suffix);
  await nextFrame(() =>
    naming.getByRole("button", { name: "儲存組裝", exact: true }).click(),
  );
  await click("返回");
  await click("編輯組裝");
  await page
    .locator(".surface [data-frame-layer=current] img:visible")
    .first()
    .waitFor();
  await page.locator(".tree h3 ~ button").first().click();
  assert.equal(await slider.inputValue(), value);
  assert.deepEqual(errors, []);
  console.log(
    "PASS: upload, single release, views, move, no autosave, reopen, image-only",
    frames,
  );
} catch (e) {
  console.log(errors, (await page.locator("body").innerText()).slice(0, 550));
  throw e;
} finally {
  await browser.close();
  await server?.close();
}

function unwrap(result) {
  assert.equal(result.code, 0, result.message);
  return result.data;
}
