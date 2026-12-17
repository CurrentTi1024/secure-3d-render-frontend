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
    () => document.querySelector(".surface img")?.naturalWidth > 0,
  );
};
try {
  await page.goto(endpoint);
  const state = await (await page.request.get(endpoint + "/api/state"))
    .json()
    .then(unwrap);
  assert.ok(state.demo);
  if (!state.assets.length) {
    await click("加载本机演示模型");
    await page.locator(".card img").first().waitFor();
  }
  const suffix = Date.now();
  const robot = "TestArm" + suffix;
  await click("我的模型");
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
  await page.getByRole("heading", { name: robot }).waitFor();
  await click("组装模型");
  await click("新建组装");
  await click(robot);
  await nextFrame(() => click("添加到组装"));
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
  await click("视角");
  for (const v of ["正视", "后视", "左视", "右视", "俯视", "仰视", "等轴测"])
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
  await click("保存");
  const naming = page.getByRole("dialog", { name: "保存组装" });
  await naming.getByLabel("名称").fill("Assembly" + suffix);
  await nextFrame(() =>
    naming.getByRole("button", { name: "保存组装", exact: true }).click(),
  );
  await click("返回");
  await click("编辑组装");
  await page.locator(".surface img").waitFor();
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
