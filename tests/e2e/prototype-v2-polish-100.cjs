"use strict";
const assert = require("node:assert/strict"),
  fs = require("node:fs"),
  crypto = require("node:crypto"),
  { chromium } = require("playwright-core"),
  { join } = require("node:path"),
  { pathToFileURL } = require("node:url");
const FILE = join(__dirname, "../../prototypes/prototype-v2.html"),
  URL = pathToFileURL(FILE).href;
const digest = (f) =>
  crypto.createHash("sha256").update(fs.readFileSync(f)).digest("hex");
const cases = [
  "新手：首页三行、同一行工具入口和侧栏收缩",
  "没有现场时也能从分类标准库连续加机械臂和夹爪",
  "按用途进入文字生成，两件同类模型不覆盖",
  "从现场行连续导入两份模型，保存后查组装历史",
  "演示默认停在真实工作台；前后步或完整播放最终返回历史",
  "键盘标注、清除和局部重试",
  "生成结果命名冲突纠错",
  "键盘查看真实演示步骤与焦点保留",
  "窄屏、工具组语义、对比度、减少动态",
  "刷新后原任务继续生成且不重复",
];
const buttons = (p, n) => p.getByRole("button", { name: n, exact: true }),
  tool = (p, k) => p.locator('[data-tool-entry="' + k + '"]'),
  frame = (p) => p.frameLocator("#studio");
const goHome = (p) =>
  p
    .getByRole("navigation", { name: "主菜单" })
    .getByRole("button", { name: "工作台", exact: true })
    .click();
const activities = [
  async (p, id, tap) => {
    assert.equal(
      await p.locator("header .workspaceName").textContent(),
      "Robotic Workshop 3D 建模工作站",
    );
    assert.equal(
      await p
        .locator("header")
        .getByText("晶圆搬运工作站", { exact: true })
        .count(),
      0,
    );
    assert.equal(await p.locator(".firstStart > p").count(), 0);
    const rows = p.locator(".stepSequence > .stepRow");
    assert.equal(await rows.count(), 3);
    const body = await rows.evaluateAll((es) =>
      es.map((e) => ({
        left: e.querySelector("h2").textContent,
        tools: [...e.querySelectorAll(".stepTools button")].map((b) =>
          b.textContent.trim(),
        ),
        aligned:
          e.querySelector(".stepTools").getBoundingClientRect().top >=
          e.getBoundingClientRect().top,
      })),
    );
    assert.deepEqual(
      body.map((x) => x.left),
      ["先建立现场", "再配机器人和工具", "放进同一个场景"],
    );
    assert.deepEqual(
      body.map((x) => x.tools),
      [
        ["Image/Video to CAD", "导入现场模型"],
        ["Robot Library", "Text to CAD", "Robot Library", "Text to CAD"],
        ["3D 编辑器", "我的模型"],
      ],
    );
    assert.ok(body.every((x) => x.aligned));
    assert.equal(await p.locator(".workbenchColumns").count(), 0);
    assert.ok(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    async function center() {
      return p.locator("#toggleAppNav").evaluate((e) => {
        const a = e.getBoundingClientRect(),
          b = e.querySelector("svg").getBoundingClientRect();
        return [
          Math.abs(a.x + a.width / 2 - b.x - b.width / 2),
          Math.abs(a.y + a.height / 2 - b.y - b.height / 2),
        ];
      });
    }
    assert.ok((await center()).every((n) => n <= 1));
    const label = await p.locator("#toggleAppNav").getAttribute("aria-label");
    await tap(p.locator("#toggleAppNav"));
    assert.notEqual(
      await p.locator("#toggleAppNav").getAttribute("aria-label"),
      label,
    );
    assert.ok((await center()).every((n) => n <= 1));
    if (
      (await p.evaluate(() => innerWidth <= 780)) &&
      (await p.locator("#toggleAppNav").getAttribute("aria-expanded")) ===
        "true"
    )
      await tap(p.locator("#toggleAppNav"));
    await tap(tool(p, "image"));
    await p
      .getByRole("heading", { name: "用照片或视频做模型", exact: true })
      .waitFor();
  },
  async (p, id, tap) => {
    for (const [kind, name] of [
      ["library", "RX-6"],
      ["library", "RX-6"],
      ["gripper-library", "300 mm 标准夹爪"],
    ]) {
      await tap(tool(p, kind));
      await p.getByRole("heading", { name: name, exact: true }).waitFor();
      if (kind === "gripper-library")
        assert.equal(
          await p.getByRole("heading", { name: "RX-6", exact: true }).count(),
          0,
        );
      await tap(buttons(p, "查看 " + name + " 规格"));
      await tap(buttons(p, "加入本次组装"));
      await p
        .getByRole("heading", { name: "搭建你的 3D 工作站", exact: true })
        .waitFor();
    }
    assert.deepEqual(await p.evaluate(() => db.prepared.map((x) => x.name)), [
      "RX-6",
      "RX-6",
      "300 mm 标准夹爪",
    ]);
    assert.equal(
      await p
        .locator(".stepSequence")
        .getByText("RX-6", { exact: true })
        .count(),
      0,
    );
    await tap(tool(p, "editor"));
    const f = frame(p);
    await f.locator("[data-node]").nth(2).waitFor();
    assert.deepEqual(await f.locator("[data-node] > span").allTextContents(), [
      "RX-6",
      "RX-6 2",
      "300 mm 标准夹爪",
    ]);
  },
  async (p, id, tap) => {
    const isArm = Math.floor((id - 1) / 5) % 2 === 0,
      intent = isArm ? "arm-text" : "text",
      base = isArm ? "自定义机械臂" : "晶圆边缘夹爪",
      expected = isArm ? "arm" : "gripper";
    for (let k = 1; k <= 2; k++) {
      await tap(tool(p, intent));
      assert.equal(
        await p.getByLabel("任务名称").inputValue(),
        base + (k === 1 ? "" : " 2"),
      );
      await tap(buttons(p, "填入示例"));
      await tap(buttons(p, "提交生成任务"));
      await p.locator(".resultViews").waitFor();
      assert.equal(await p.locator(".resultView").count(), 6);
      await tap(buttons(p, "仅保存"));
      await tap(buttons(p, "加入本次组装"));
      await p
        .getByRole("heading", { name: "搭建你的 3D 工作站", exact: true })
        .waitFor();
    }
    assert.deepEqual(
      await p.evaluate(() => db.assets.map((x) => [x[1], x[6]])),
      [
        [expected, "URDF"],
        [expected, "URDF"],
      ],
    );
    assert.equal(await p.evaluate(() => db.prepared.length), 2);
    assert.equal(await p.locator(".stepSequence .prepList").count(), 0);
  },
  async (p, id, tap) => {
    const files = ["站点A-" + id + ".urdf", "站点B-" + id + ".urdf"];
    for (const name of files) {
      await tap(tool(p, "import"));
      await p.locator("dialog input[type=file]").setInputFiles({
        name,
        mimeType: "application/xml",
        buffer: Buffer.from(
          '<robot name="station_fixture"><link name="base"/></robot>',
        ),
      });
      await p
        .getByRole("heading", { name: "搭建你的 3D 工作站", exact: true })
        .waitFor();
    }
    assert.deepEqual(
      await p.evaluate(() => db.prepared.map((x) => x.name)),
      files,
    );
    await tap(tool(p, "editor"));
    const f = frame(p);
    await f.locator("[data-node]").nth(1).waitFor();
    assert.deepEqual(
      await f.locator("[data-node] > span").allTextContents(),
      files,
    );
    await f.getByRole("button", { name: /^保存组装$/ }).click();
    await f.getByRole("textbox", { name: "名称" }).fill("组装记录 " + id);
    await f.getByRole("button", { name: "保存", exact: true }).click();
    await f.locator("#exit").click();
    await p.getByRole("heading", { name: "我的模型", exact: true }).waitFor();
    assert.equal(await p.locator("#studio").count(), 0);
    await p
      .locator(".modelCard")
      .getByRole("heading", { name: "组装记录 " + id })
      .waitFor();
    assert.ok(
      await p
        .locator(".tabs button.active")
        .textContent()
        .then((t) => t.includes("组装模型")),
    );
  },
  async (p, id, tap) => {
    const [d] = await Promise.all([
      p.context().waitForEvent("page"),
      tap(p.getByRole("link", { name: /查看操作演示/ })),
    ]);
    await d
      .getByRole("heading", { name: "搭建你的 3D 工作站", exact: true })
      .waitFor();
    assert.ok(
      await d.evaluate(
        () => !playback.active && !playback.completed && !db.jobs.length,
      ),
    );
    const step = async (name, i) => {
      await buttons(d, name).click();
      await d.waitForFunction(
        (n) => !playback.seeking && playback.completed === n,
        i,
      );
    };
    if (Math.floor((id - 1) / 5) % 2 === 0) {
      await step("下一步", 1);
      await d
        .getByRole("heading", { name: "用照片或视频做模型", exact: true })
        .waitFor();
      await step("上一步", 0);
      for (let n = 1; n <= 15; n++) await step("下一步", n);
      await d.getByRole("heading", { name: "我的模型", exact: true }).waitFor();
      await step("上一步", 14);
      assert.equal(await d.locator("#studio").count(), 1);
      await step("下一步", 15);
    } else {
      await buttons(d, "播放").click();
      await d.waitForFunction(() => playback.done || playback.error, null, {
        timeout: 85000,
      });
      assert.ok(
        await d.evaluate(() => playback.done),
        await d.evaluate(() => playback.caption),
      );
    }
    await d.getByRole("heading", { name: "我的模型", exact: true }).waitFor();
    assert.equal(await d.locator("#studio").count(), 0);
    await d
      .locator(".modelCard")
      .getByRole("heading", { name: "12 吋晶圆自动上料工位", exact: true })
      .waitFor();
    assert.ok(
      await d
        .locator(".tabs button.active")
        .textContent()
        .then((t) => t.includes("组装模型")),
    );
    assert.equal(await d.locator("#frameViewer").count(), 0);
  },
  async (p, id, tap) => {
    await tap(tool(p, "image"));
    const trigger = p.getByRole("button", {
      name: "上传图片或视频",
      exact: true,
    });
    assert.equal(await trigger.getAttribute("tabindex"), "0");
    await p.locator('input[accept="image/*,video/*"]').setInputFiles({
      name: "现场照片.png",
      mimeType: "image/png",
      buffer: Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aX2cAAAAASUVORK5CYII=",
        "base64",
      ),
    });
    const marker = buttons(p, "标记画面中心");
    await marker.focus();
    await marker.press("Enter");
    await p.locator("#src .p1").waitFor();
    await tap(buttons(p, "清空标记"));
    assert.equal(await p.locator("#src .p1").count(), 0);
    await tap(buttons(p, "确认目标并提交"));
    assert.match(await p.locator("#mediaFeedback").innerText(), /先在左侧图片/);
    await marker.focus();
    await marker.press("Enter");
    await tap(buttons(p, "确认目标并提交"));
    await p.locator(".resultView").first().waitFor();
    assert.equal(await p.locator(".resultView").count(), 6);
  },
  async (p, id, tap) => {
    await p.evaluate(
      (n) =>
        localStorage.setItem(
          "formaReviewV2Isolated",
          JSON.stringify({
            jobs: [["结果 " + n, "文字", "待入库", "box", "基础示例", 1]],
            assets: [["已占名称", "box", [300, 200, 100]]],
            files: [],
          }),
        ),
      id,
    );
    await p.reload();
    await p
      .getByRole("navigation", { name: "主菜单" })
      .getByRole("button", { name: "任务中心", exact: true })
      .click();
    await tap(buttons(p, "查看结果"));
    const f = p.getByLabel("模型名称", { exact: true });
    await f.fill("已占名称");
    await tap(buttons(p, "仅保存"));
    assert.match(await p.locator("#resultNameError").innerText(), /名称已存在/);
    assert.equal(await f.getAttribute("aria-invalid"), "true");
    assert.equal(await p.evaluate(() => document.activeElement.id), "name");
    assert.equal(await p.evaluate(() => db.assets.length), 1);
    await f.fill("修正名称 " + id);
    assert.equal(await f.getAttribute("aria-invalid"), null);
    await tap(buttons(p, "仅保存"));
    assert.equal(await p.evaluate(() => db.assets.length), 2);
    assert.equal(
      (await buttons(p, "加入本次组装").getAttribute("class")).includes(
        "primary",
      ),
      true,
    );
  },
  async (p, id, tap) => {
    const [d] = await Promise.all([
      p.context().waitForEvent("page"),
      tap(p.getByRole("link", { name: /查看操作演示/ })),
    ]);
    await d
      .getByRole("heading", { name: "搭建你的 3D 工作站", exact: true })
      .waitFor();
    await buttons(d, "下一步").focus();
    await d.keyboard.press("ArrowRight");
    await d.waitForFunction(
      () => playback.completed === 1 && !playback.seeking,
    );
    await d
      .getByRole("heading", { name: "用照片或视频做模型", exact: true })
      .waitFor();
    assert.ok(
      await d.evaluate(
        () => document.activeElement.getAttribute("aria-label") === "下一步",
      ),
    );
    await d.keyboard.press("ArrowLeft");
    await d.waitForFunction(
      () => playback.completed === 0 && !playback.seeking,
    );
    assert.equal(await d.locator("#frameViewer").count(), 0);
    assert.ok(await d.evaluate(() => !playback.active && db.jobs.length === 0));
    await d.close();
  },
  async (p, id, tap) => {
    await p.emulateMedia({ reducedMotion: "reduce" });
    const pair = p.getByRole("group", { name: "机械臂工具", exact: true });
    assert.ok(
      await pair
        .getByRole("button", { name: "Text to CAD", exact: true })
        .isVisible(),
    );
    assert.ok(
      await p
        .getByRole("group", { name: "夹爪／治具工具", exact: true })
        .getByRole("button", { name: "Robot Library", exact: true })
        .isVisible(),
    );
    assert.ok(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    if (await p.evaluate(() => innerWidth <= 620)) {
      const geometry = await pair
        .getByRole("button", { name: "Text to CAD", exact: true })
        .evaluate((b) => ({
          width: b.getBoundingClientRect().width,
          height: b.getBoundingClientRect().height,
          whiteSpace: getComputedStyle(b).whiteSpace,
        }));
      assert.ok(
        geometry.width >= 78 &&
          geometry.height <= 44 &&
          geometry.whiteSpace === "nowrap",
        JSON.stringify(geometry),
      );
    }
    const contrast = await p
      .locator(".stepCopy p")
      .first()
      .evaluate((e) => {
        const c = getComputedStyle(e).color.match(/\d+/g).map(Number);
        const l = c.map((x) => {
          const n = x / 255;
          return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4;
        });
        return 1.05 / (0.05 + l[0] * 0.2126 + l[1] * 0.7152 + l[2] * 0.0722);
      });
    assert.ok(contrast >= 4.5, "正文对比度 " + contrast);
    const durations = (
      await tool(p, "image").evaluate(
        (e) => getComputedStyle(e).transitionDuration,
      )
    )
      .split(",")
      .map((v) => parseFloat(v));
    assert.ok(
      durations.every((v) => v <= 0.001),
      "reduced motion " + durations,
    );
    await tap(pair.getByRole("button", { name: "Text to CAD", exact: true }));
    await p
      .getByRole("heading", { name: "用文字做模型", exact: true })
      .waitFor();
  },
  async (p, id, tap) => {
    await tap(tool(p, "arm-text"));
    await tap(buttons(p, "填入示例"));
    await tap(buttons(p, "提交生成任务"));
    const title = await p.locator("h1").innerText();
    await p.reload();
    await p
      .getByRole("navigation", { name: "主菜单" })
      .getByRole("button", { name: "任务中心", exact: true })
      .click();
    await buttons(p, "查看结果").waitFor();
    assert.equal(await p.evaluate(() => db.jobs.length), 1);
    await tap(buttons(p, "查看结果"));
    await p.getByRole("heading", { name: title, exact: true }).waitFor();
    assert.equal(await p.locator(".resultView").count(), 6);
    assert.equal(await p.locator("[download]").count(), 0);
  },
];
async function main() {
  const hash = digest(FILE);
  const v1File = join(__dirname, "../../prototypes/prototype.html");
  const v1Hash = digest(v1File);
  const browsers = {
    chrome: await chromium.launch({ channel: "chrome", headless: true }),
    msedge: await chromium.launch({ channel: "msedge", headless: true }),
  };
  const outcomes = [];
  let next = 0;
  async function worker() {
    while (next < 100) {
      const id = ++next,
        kind = (id - 1) % 10,
        rep = Math.floor((id - 1) / 10),
        channel = (rep + kind) % 2 ? "msedge" : "chrome",
        keys = rep % 3 === 2,
        width =
          kind === 0 || kind === 8
            ? [390, 414, 768, 1024, 1440][rep % 5]
            : [1280, 1366, 1440, 1536, 1600][rep % 5];
      const c = await browsers[channel].newContext({
        viewport: { width, height: 900 },
      });
      c.setDefaultTimeout(12000);
      await c.addInitScript(() => {
        const t = window.setTimeout;
        window.setTimeout = (f, m, ...a) => t(f, m === 80 ? 11 : m, ...a);
      });
      const errors = [],
        downloads = [];
      c.on("page", (p) => {
        p.on("pageerror", (e) => errors.push(e.message));
        p.on("download", (d) => downloads.push(d.suggestedFilename()));
      });
      const p = await c.newPage(),
        start = Date.now(),
        rec = { id, kind, scenario: cases[kind], channel, width, keys };
      const tap = async (e) => {
        if (keys) {
          await e.focus();
          await e.press("Enter");
        } else await e.click();
      };
      try {
        await p.goto(URL);
        assert.equal(
          await p.evaluate(() => localStorage.getItem("formaReviewV2Isolated")),
          null,
        );
        await activities[kind](p, id, tap);
        assert.deepEqual(downloads, []);
        assert.deepEqual(errors, []);
        rec.pass = true;
      } catch (e) {
        rec.pass = false;
        rec.error = String(e.message).split("\n").slice(0, 6).join("\n");
        rec.browserErrors = errors;
        console.error("case", id, rec.error);
      } finally {
        rec.ms = Date.now() - start;
        outcomes.push(rec);
        await c.close();
      }
    }
  }
  try {
    await Promise.all(Array.from({ length: 6 }, worker));
  } finally {
    await Promise.all(Object.values(browsers).map((b) => b.close()));
  }
  assert.equal(digest(FILE), hash, "V2 HTML changed during test");
  assert.equal(digest(v1File), v1Hash, "V1 HTML changed during test");
  outcomes.sort((a, b) => a.id - b.id);
  const groups = cases.map((name, i) => ({
    name,
    total: outcomes.filter((o) => o.kind === i).length,
    passed: outcomes.filter((o) => o.kind === i && o.pass).length,
  }));
  const report = {
    prototypeSha256: hash,
    total: outcomes.length,
    passed: outcomes.filter((o) => o.pass).length,
    groups,
    outcomes,
  };
  fs.writeFileSync(
    join(__dirname, "prototype-v2-polish-100.results.json"),
    JSON.stringify(report, null, 2) + "\n",
  );
  console.log(
    JSON.stringify(
      {
        total: report.total,
        passed: report.passed,
        groups,
        failures: outcomes.filter((r) => !r.pass).slice(0, 12),
      },
      null,
      2,
    ),
  );
  if (report.total !== 100 || report.passed !== 100) process.exitCode = 1;
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
