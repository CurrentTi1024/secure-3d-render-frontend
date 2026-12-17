import assert from "node:assert/strict";
import path from "node:path";
import { chromium } from "playwright-core";
import { createServer } from "vite";

assert.equal(process.env.LOCAL_DEMO, "1");
assert.ok(Number(process.env.WORKSHOP_API_PORT) > 1024);
const folder = process.env.MODEL_FIXTURES;
assert.ok(folder);
const server = await createServer({ server: { host: "127.0.0.1", port: 0 } });
await server.listen();
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--disable-webgl", "--disable-crashpad-for-testing"],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 930 } });
page.setDefaultTimeout(30000);
const url = server.resolvedUrls.local[0];
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("response", async (r) => {
  if (!r.url().includes("/api/")) return;
  if (!r.ok())
    console.log("HTTP", r.status(), r.url(), (await r.text()).slice(0, 180));
  if (
    !r.ok() ||
    !r.headers()["cache-control"]?.includes("no-store") ||
    !/image\/png|application\/json/.test(r.headers()["content-type"])
  )
    errors.push(r.url());
});
page.on("dialog", (d) =>
  d.accept(
    d.type() === "prompt" ? d.defaultValue() || "Mixed assembly" : undefined,
  ),
);
const button = (name, root = page) =>
  root.getByRole("button", { name, exact: true }).first();
const click = (name, root) => button(name, root).click();
const tree = page.locator(".tree");
const surface = page.locator(".surface");
const slider = page.locator("input[type=range]");
const active = page.locator(".properties");
const scene = () =>
  page.request.get(url + "api/state").then((r) => r.json().then(unwrap));
async function frame(fn) {
  const wait = page.waitForResponse((r) => r.url().endsWith("/drafts/frame"));
  const started = performance.now();
  await fn();
  const r = await wait;
  assert.ok(r.ok(), r.status().toString());
  const data = unwrap(await r.json());
  assert.ok(data.image?.startsWith("iVBOR"));
  await page
    .locator('.surface[data-frame="' + data.frameSeq + '"][aria-busy=false]')
    .waitFor();
  await surface
    .locator("img")
    .first()
    .evaluate((img) => img.decode());
  return {
    ms: Math.round(performance.now() - started),
    data,
    body: r.request().postDataJSON(),
  };
}
async function add(name) {
  await tree.locator("input").first().fill(name);
  await click(name, tree);
  await page.locator("dialog img").evaluate((img) => img.decode());
  return frame(() => click("添加到组装"));
}
async function drag(button, dx, dy) {
  const box = await surface.boundingBox();
  const x = box.x + box.width * 0.5,
    y = box.y + box.height * 0.5;
  await page.mouse.move(x, y);
  await page.mouse.down({ button });
  await page.mouse.move(x + dx, y + dy, { steps: 6 });
  return frame(() => page.mouse.up({ button }));
}
async function setJoint(index) {
  const input = slider.nth(index);
  const bounds = await input.evaluate((el) => [+el.min, +el.max, +el.value]);
  assert.ok(bounds[0] < bounds[1]);
  const ratio = bounds[2] > (bounds[0] + bounds[1]) / 2 ? 0.35 : 0.65;
  await input.scrollIntoViewIfNeeded();
  const box = await input.boundingBox();
  const result = await frame(() =>
    page.mouse.click(box.x + box.width * ratio, box.y + box.height / 2),
  );
  const v = Number(await input.inputValue());
  assert.ok(v >= bounds[0] && v <= bounds[1] && v !== bounds[2]);
  return result;
}
async function testModel(name, count) {
  console.log("starting", name);
  await page.goto(url);
  await click("我的模型");
  await page.locator(".card").first().waitFor();
  const start = performance.now();
  await page
    .locator("input[type=file]")
    .setInputFiles(path.join(folder, name + ".zip"));
  const card = page
    .locator(".card")
    .filter({ has: page.getByRole("heading", { name, exact: true }) });
  await card.waitFor();
  const thumb = await card.locator("img").evaluate(async (img) => {
    await img.decode();
    return img.naturalWidth;
  });
  assert.ok(thumb > 0 && thumb <= 320);
  const upload = Math.round(performance.now() - start);
  await click("新建组装");
  console.log("uploaded", name);
  const first = await add(name);
  assert.equal(await slider.count(), count);
  const times = [];
  await click("视角");
  let finalView;
  const images = new Set();
  for (const label of [
    "正视",
    "后视",
    "左视",
    "右视",
    "俯视",
    "仰视",
    "等轴测",
  ]) {
    const { data, ms } = await frame(() => click(label));
    times.push(ms);
    finalView = data;
    images.add(data.image);
  }
  assert.equal(images.size, 7);
  await click("视角");
  const moved = await drag("right", 23, -12);
  assert.ok(moved.body.scene.instances[0].positionMm.some(Boolean));
  assert.deepEqual(moved.data.center, finalView.center);
  assert.equal(moved.data.span, finalView.span);
  assert.ok(
    moved.data.image !== finalView.image,
    "right drag must move visible pixels",
  );
  const rotated = await drag("left", 35, 10);
  assert.ok(rotated.body.scene.instances[0].rotationDeg.some(Boolean));
  assert.ok(
    rotated.data.image !== moved.data.image,
    "rotation must change the raster",
  );
  const joint = await setJoint(0);
  assert.ok(
    joint.data.image !== rotated.data.image,
    "joint did not change image",
  );
  await surface.hover();
  const zoomed = await frame(() => page.mouse.wheel(0, -100));
  assert.ok(zoomed.data.span < joint.data.span);
  await frame(() => page.keyboard.press("Escape"));
  const panned = await drag("right", -15, 10);
  assert.notDeepEqual(panned.data.center, zoomed.data.center);
  const point = await surface.evaluate((el) => {
    const img = el.querySelector("img"),
      canvas = document.createElement("canvas");
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(img, 0, 0);
    const { width: w, height: h } = canvas;
    const pixels = ctx.getImageData(0, 0, w, h).data;
    const box = el.getBoundingClientRect();
    for (let y = 20; y < h - 20; y += 3)
      for (let x = 20; x < w - 20; x += 3) {
        if (
          [0, 4, -4, w * 4, -w * 4].every(
            (delta) => pixels[(y * w + x + delta) * 4 + 3] > 240,
          )
        )
          return [box.x + (box.width * x) / w, box.y + (box.height * y) / h];
      }
  });
  assert.ok(point);
  const picked = await frame(() => page.mouse.click(...point));
  assert.equal(picked.data.selected, picked.body.scene.instances[0].id);
  assert.ok(picked.data.linkId);
  await click("量测");
  await page.mouse.click(...point);
  const hit = page.waitForResponse((r) => r.url().endsWith("/drafts/frame"));
  await page.mouse.click(point[0] + 2, point[1]);
  const measurement = unwrap(await (await hit).json());
  assert.ok(measurement.distance > 0);
  console.log(
    "PASS",
    name,
    count,
    "upload+thumb",
    upload,
    "first",
    first.ms,
    "views",
    times.join(","),
    "joint",
    joint.ms,
    "ms",
  );
}
async function assembly() {
  await page.goto(url);
  await click("Text to CAD");
  await page.getByPlaceholder("模型名称 · 项目内唯一").fill("TextTool");
  await page.locator("textarea").fill("带双指联动的平行夹爪");
  await click("确认生成");
  await click("更新进度");
  await click("查看结果");
  await page.locator("dialog img").evaluate((img) => img.decode());
  await click("确认保存");
  await page.locator("tbody").getByText("已保存", { exact: true }).waitFor();
  await click("新建组装");
  await add("Station");
  await drag("right", -180, 0);
  await add("Library OMY");
  await active.getByText(/尺寸锁定/).waitFor();
  await add("TextTool");
  const mounted = await frame(() =>
    active.locator("select").selectOption({ label: "Library OMY · link6" }),
  );
  const parts = mounted.body.scene.instances;
  assert.equal(parts[2].parentId, parts[1].id);
  const grip = await setJoint(0);
  assert.ok(
    grip.data.image !== mounted.data.image,
    "grip image did not change",
  );
  await frame(() => page.locator(".tree h3 ~ button").nth(1).click());
  const posed = await setJoint(1);
  assert.ok(posed.data.image !== grip.data.image);
  const saved = await frame(() => click("保存"));
  await click("返回");
  await frame(() => click("编辑组装"));
  await page.locator(".tree h3 ~ button").nth(1).click();
  const state = await scene();
  const asset = state.assets.find((a) => a.name === "Mixed assembly");
  assert.ok(asset);
  const draft = await (await page.request.get(url + "api/drafts/" + asset.id))
    .json()
    .then(unwrap);
  assert.deepEqual(draft.scene, saved.body.scene);
  assert.ok(draft.scene.instances[2].joints.drive_joint > 0);
  assert.equal(draft.scene.instances[2].linkId, "link6");
  console.log(
    "PASS station + locked OMY + Text2CAD fixture xArm gripper, mount, grip, J2, save, reopen",
  );
}
try {
  const models = {
    open_manipulator_x: 5,
    model: 7,
    kuka: 7,
    omx_f: 6,
    panda: 8,
    xarm6_with_gripper: 7,
    go2_description: 12,
    omy_3m: 6,
  };
  for (const [name, count] of Object.entries(models)) {
    if (!process.env.MODEL_CASE || process.env.MODEL_CASE === name)
      await testModel(name, count);
  }
  if (!process.env.MODEL_CASE || process.env.MODEL_CASE === "assembly")
    await assembly();
  assert.deepEqual(errors, []);
} catch (e) {
  console.log((await page.locator("body").innerText()).slice(0, 480), errors);
  throw e;
} finally {
  await browser.close();
  await server.close();
}

function unwrap(result) {
  assert.equal(result.code, 0, result.message);
  return result.data;
}
