const { chromium } = require("playwright-core"),
  assert = require("node:assert/strict");
async function checkWorkspace() {
  let b = await chromium.launch({
    channel: "chrome",
    args: ["--disable-crashpad-for-testing", "--disable-gpu"],
  });
  try {
    const p = await b.newPage({ viewport: { width: 1440, height: 920 } });
    p.setDefaultTimeout(6000);
    let err = [];
    p.on("pageerror", (e) => {
      console.log(e.stack);
      err.push(e.message);
    });
    p.on("dialog", (d) => d.accept());
    await p.goto(
      require("url").pathToFileURL(
        require("path").join(__dirname, "../../prototypes/prototype.html"),
      ).href,
    );
    const f = p.frameLocator("iframe"),
      l = (s) => f.locator(s),
      click = (t) => p.getByText(t, { exact: true }).first().click(),
      shot = async (t) => {
        await p.waitForTimeout(180);
        void 0;
      };
    await shot("home");
    await click("继续装配");
    await l("#view").waitFor();
    await shot("studio");
    for (const width of [1280, 1024, 1440]) {
      await p.setViewportSize({ width, height: 900 });
      await p.waitForTimeout(200);
      const dim = await l("#view").boundingBox();
      assert(dim.width > 390 && dim.height > 420);
    }
    assert(await l("#anglesList").isHidden());
    await l("#angles").click();
    for (let k of ["left", "right", "front", "back", "top", "bottom", "iso"]) {
      await l("[data-camera=" + k + "]").click();
      assert.equal(await l("#views").inputValue(), k);
      assert(await l("#anglesList").isVisible());
      console.log("view", k, "PASS");
    }
    assert(await l("#anglesList").isVisible());
    await l("#search").fill("RX");
    assert.equal(await l(".entry").count(), 2);
    await l(".entry").first().click();
    assert.equal(await l("[data-node]").count(), 2);
    await shot("preview");
    await l("#place").click();
    assert.equal(await l("[data-node]").count(), 3);
    await l("#angles").click();
    assert(await l("#anglesList").isHidden());
    await l("#expand").click();
    assert(await p.locator("aside").isHidden());
    await l("#expand").click();
    assert(await p.locator("aside").isVisible());
    let c = l("#view"),
      r = await c.boundingBox();
    const inspect = () =>
      c.evaluate(() => [JSON.stringify(state.nodes), pan.join(",")]);
    let orig = await inspect();
    let target = await c.evaluate((el) => {
      let start = buffer.ids.indexOf(selected),
        end = buffer.ids.lastIndexOf(selected);
      for (let i = (start + end) >> 1; i <= end; i++)
        if (buffer.ids[i] === selected && buffer.ids[i + 5] === selected)
          return [
            ((i % el.width) + 2) / ratio,
            (Math.floor(i / el.width) + 0.5) / ratio,
          ];
    });
    assert(target);
    await p.mouse.move(r.x + target[0], r.y + target[1]);
    await p.mouse.down({ button: "right" });
    await p.mouse.move(r.x + r.width / 2 + 46, r.y + r.height / 2 + 22, {
      steps: 4,
    });
    await p.mouse.up({ button: "right" });
    let next = await inspect();
    assert.notEqual(orig[0], next[0]);
    assert.equal(orig[1], next[1]);
    await l("#undo").click();
    assert.equal((await inspect())[0], orig[0]);
    await p.keyboard.down("Shift");
    await p.mouse.move(r.x + 80, r.y + 130);
    await p.mouse.down();
    await p.mouse.move(r.x + 124, r.y + 162, { steps: 5 });
    await p.mouse.up();
    await p.keyboard.up("Shift");
    assert.notEqual((await inspect())[0], orig[0]);
    await l("#undo").click();
    console.log("Shift PASS");
    await c.click({ position: { x: 35, y: 155 } });
    assert.equal(await c.evaluate(() => selected), 0);
    await p.mouse.down({ button: "right" });
    await p.mouse.move(r.x + 95, r.y + 178, { steps: 5 });
    await p.mouse.up({ button: "right" });
    next = await inspect();
    assert.equal(orig[0], next[0]);
    assert.notEqual(orig[1], next[1]);
    console.log("drag PASS");
    const nav = (t) => p.locator('aside [aria-label="' + t + '"]').click();
    await nav("Image/Video to CAD");
    await p.locator("#src").click();
    await click("确认目标并提交");
    await click("查看结果");
    await click("保存到我的模型");
    assert.equal(await p.locator(".modelPanel img").count(), 3);
    await shot("assets");
    await p.locator(".modelCard .pic").first().click();
    await p.locator("#dismissModal").click();
    await p.locator(".modelPanel input[type=search]").fill("检测机台");
    assert.equal(await p.locator("article").count(), 1);
    await p.locator(".modelPanel input[type=search]").fill("");
    await click("尺寸校准");
    await l("#view").waitFor();
    await nav("我的模型");
    await p
      .locator("input[type=file]")
      .setInputFiles({
        name: "sample.glb",
        mimeType: "model/gltf-binary",
        buffer: Buffer.from("sample"),
      });
    await p
      .locator("article")
      .filter({ hasText: "sample.glb" })
      .getByText("尺寸校准")
      .click();
    await l("#view").waitFor();
    await l("#view").evaluate(() => {
      window.exitStudio = undefined;
    });
    await nav("我的模型");
    await p.locator(".tabs button").last().click();
    await shot("files");
    await click("新建组装");
    await l("#view").waitFor();
    await l("#search").fill("assembly");
    await l(".entry").first().click();
    await l("#place").click();
    assert.equal(await l("[data-node]").count(), 2);
    await l("#search").fill("sample");
    await l(".entry").first().click();
    await l("#place").click();
    assert.equal(await l("[data-node]").count(), 3);
    await l("#angles").click();
    await l("#search").fill("");
    await shot("newstudio");
    await nav("Text to CAD");
    await click("填入示例");
    await click("提交生成任务");
    await nav("Robot Library");
    assert.equal(await p.getByText("加入装配").count(), 0);
    for (const method of ["cross", "button", "escape", "outside"]) {
      await click("查看规格");
      assert(await p.locator("dialog").isVisible());
      if (method === "cross") await p.locator("#dismissModal").click();
      if (method === "button") await p.locator(".dialogFooter button").click();
      if (method === "escape") await p.keyboard.press("Escape");
      if (method === "outside") await p.mouse.click(5, 5);
      assert(await p.locator("dialog").isHidden());
      console.log(method, "PASS");
    }
    await p.evaluate(() => {
      for (let i = 0; i < 20; i++) {
        bots.push(["Demo " + i, "arm"]);
        db.assets.push(["Demo " + i, "cell"]);
        db.files.push({ name: "assembly-" + i, nodes: db.files[0].nodes });
        db.jobs.unshift(["test" + i, "文字", "待确认", "box"]);
      }
    });
    for (const [name, cap] of [
      ["Robot Library", 9],
      ["任务中心", 9],
      ["我的模型", 9],
    ]) {
      await nav(name);
      const count = () => p.locator("section img").count();
      assert.equal(await count(), cap);
      await click("下一页");
      assert.equal(await count(), cap);
      if (name === "任务中心")
        assert.equal(await p.locator("section tr").count(), 10);
      if (name === "任务中心") {
        await click("查看结果");
        await click("返回任务中心");
        assert.equal(
          await p.locator(".paging [aria-live]").innerText(),
          "2 / 3",
        );
      }
      await click("下一页");
      assert(await p.getByText("下一页", { exact: true }).isDisabled());
      assert((await count()) <= 9);
      await click("上一页");
      await click("上一页");
      assert.equal(await count(), cap);
      console.log(name, cap);
    }
    await p.locator(".tabs button").last().click();
    assert.equal(await p.locator("section img").count(), 9);
    await click("下一页");
    assert.equal(await p.locator("section img").count(), 9);
    assert.deepEqual(err, []);
    console.log("PASS all");
  } finally {
    await b.close();
  }
}
async function checkSave() {
  let b = await chromium.launch({
    channel: "chrome",
    args: ["--disable-crashpad-for-testing", "--disable-gpu"],
  });
  try {
    let p = await b.newPage({ viewport: { width: 1440, height: 940 } });
    p.setDefaultTimeout(6000);
    p.on("pageerror", (e) => console.log(e.message));
    p.on("dialog", (d) => d.accept());
    await p.goto(
      require("url").pathToFileURL(
        require("path").join(__dirname, "../../prototypes/prototype.html"),
      ).href,
    );
    const click = (t) => p.getByText(t, { exact: true }).first().click(),
      f = p.frameLocator("iframe"),
      l = (s) => f.locator(s),
      data = () => p.evaluate(() => localStorage.getItem("formaReview3"));
    await click("继续装配");
    await l("#view").waitFor();
    await p.waitForTimeout(500);
    void 0;
    const change = async (s, v) => {
      await l(s).fill(v);
      await l(s).press("Enter");
    };
    await change('[aria-label="尺寸X"]', "950");
    assert.equal(await data(), null);
    const pick = async (id) => {
      let pos = await l("#view").evaluate((el, id) => {
        let i = buffer.ids.indexOf(id);
        if (i < 0) throw Error("missing " + id);
        let k = buffer.ids.lastIndexOf(id);
        for (let j = (i + k) >> 1; j <= k; j++)
          if (buffer.ids[j] === id && buffer.ids[j + 4] === id)
            return {
              x: ((j % el.width) + 2) / ratio,
              y: (Math.floor(j / el.width) + 0.5) / ratio,
            };
      }, id);
      await l("#view").click({ position: pos });
      assert.equal(await l("#view").evaluate(() => selected), id);
    };
    await pick(2);
    const snap = () => l("#view").evaluate((c) => c.toDataURL());
    let prev = await snap();
    await l("[aria-label=J2]").fill("30");
    assert.notEqual(prev, await snap());
    assert.equal(await data(), null);
    void 0;
    await l("#send").click();
    let db = JSON.parse(await data());
    assert.equal(db.files[0].nodes[0][2][0], 950);
    assert.equal(db.files[0].nodes[1][4].q.J2, 30);
    assert(!db.assets[0][2]);
    await l("#exit").click();
    await click("继续装配");
    assert.equal(await l('[aria-label="尺寸X"]').inputValue(), "950");
    await pick(2);
    assert.equal(await l("[aria-label=J2]").inputValue(), "30");
    await l("#exit").click();
    await click("我的模型");
    await click("尺寸校准");
    let baseline = await data();
    await change('[aria-label="尺寸X"]', "875");
    assert.equal(await data(), baseline);
    await l("#send").click();
    assert.equal(JSON.parse(await data()).assets[0][2][0], 875);
    const saved = await data();
    await change('[aria-label="尺寸X"]', "920");
    await l("#undo").click();
    assert.equal(await l('[aria-label="尺寸X"]').inputValue(), "875");
    await l("#redo").click();
    assert.equal(await l('[aria-label="尺寸X"]').inputValue(), "920");
    await l("#exit").click();
    assert.equal(await data(), saved);
    await click("尺寸校准");
    assert.equal(await l('[aria-label="尺寸X"]').inputValue(), "875");
    const c = l("#view"),
      rect = await c.boundingBox();
    async function drag(t) {
      await l('[data-tool="' + t + '"]').click();
      await p.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 2);
      await p.mouse.down();
      await p.mouse.move(
        rect.x + rect.width / 2 + 32,
        rect.y + rect.height / 2 + 18,
        { steps: 4 },
      );
      await p.mouse.up();
    }
    await drag("move");
    assert.notEqual(await l('[aria-label="位置X"]').inputValue(), "-480");
    await drag("rotate");
    assert.notEqual(await l('[aria-label="旋转X"]').inputValue(), "0");
    await l("[data-tool=measure]").click();
    for (const dx of [0, 25])
      await c.click({
        position: { x: rect.width / 2 + dx, y: rect.height / 2 },
      });
    assert.equal(await c.evaluate(() => points.length), 2);
    assert.equal(await data(), saved);
    console.log("PASS");
  } finally {
    await b.close();
  }
}
async function checkViews() {
  let b = await chromium.launch({
    channel: "chrome",
    args: ["--disable-crashpad-for-testing", "--disable-gpu"],
  });
  try {
    const p = await b.newPage({ viewport: { width: 1440, height: 920 } });
    p.setDefaultTimeout(6000);
    let err = [];
    p.on("pageerror", (e) => {
      console.log(e.stack);
      err.push(e.message);
    });
    p.on("dialog", (d) => d.accept());
    await p.goto(
      require("url").pathToFileURL(
        require("path").join(__dirname, "../../prototypes/prototype.html"),
      ).href,
    );
    const f = p.frameLocator("iframe"),
      l = (s) => f.locator(s),
      click = (t) => p.getByText(t, { exact: true }).first().click(),
      shot = async (t) => {
        await p.waitForTimeout(180);
        void 0;
      };

    await click("继续装配");
    await l("#view").waitFor();
    await l("#angles").click();
    let seen = new Set();
    for (let k of ["iso", "top", "bottom", "left", "right", "front", "back"]) {
      await l("[data-camera=" + k + "]").click();
      const value = await l("#view").evaluate((c) => c.toDataURL());
      assert(value.length > 12000);
      seen.add(value);
    }
    assert.equal(seen.size, 7);
    await l("#angles").click();
    await l("#view").hover();
    await p.mouse.wheel(0, -200);
    await p.waitForTimeout(300);
    assert.notEqual(await l("#percent").innerText(), "100%");
    await l("#fit").click();
    assert.equal(await l("#percent").innerText(), "100%");
    await l("#copy").click();
    assert.equal(await l("[data-node]").count(), 3);
    await l("#remove").click();
    assert.equal(await l("[data-node]").count(), 2);
    await l("#exit").click();
    await click("所有组装模型");
    await click("预览");
    await p.keyboard.press("Escape");
    await click("编辑组装");
    await l("#view").waitFor();
    assert.deepEqual(err, []);
    console.log(
      "PASS 7 unique views, zoom, fit, copy, delete, preview, reopen",
    );
  } finally {
    await b.close();
  }
}
(async () => {
  await checkWorkspace();
  await checkSave();
  await checkViews();
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
