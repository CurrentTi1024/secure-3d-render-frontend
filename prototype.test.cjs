const { chromium } = require("playwright-core");
const { pathToFileURL } = require("url");
const assert = require("node:assert/strict");
(async () => {
  const b = await chromium.launch({
    channel: "chrome",
    headless: true,
    args: [
      "--disable-crashpad-for-testing",
      "--disable-gpu",
      "--disable-webgl",
    ],
  });
  try {
    const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
    let errors = [];
    p.on("pageerror", (e) => errors.push(String(e)));
    p.on("request", (r) => {
      if (/^http/.test(r.url())) errors.push(r.url());
    });
    p.setDefaultTimeout(3500);
    await p.goto(pathToFileURL(__dirname + "/prototype.html").href);
    const click = (s) => p.locator(s).click(),
      value = (s) => p.locator(s).inputValue(),
      idle = () => p.waitForTimeout(220);
    const move = async (x, y, dx, dy, button = "left") => {
      await p.mouse.move(x, y);
      await p.mouse.down({ button });
      await p.mouse.move(x + dx, y + dy, { steps: 4 });
      await p.mouse.up({ button });
      await idle();
    };
    await idle();
    assert.equal(await p.locator(".card").count(), 4);
    assert.equal(await p.locator("[data-key=d]:disabled").count(), 3);

    await click("[data-tool=measure]");
    await p.mouse.click(702, 552);
    await p.mouse.click(795, 512);
    await idle();
    console.log(await p.locator("#tip").innerText());
    assert.match(await p.locator("#tip").innerText(), /重新量测/);
    await p.keyboard.press("Escape");
    await click("[data-tool=move]");
    let sel = '[data-key=p][data-i="0"]',
      x0 = await value(sel);
    await move(467, 465, 40, 5);
    assert.notEqual(await value(sel), x0);
    await click("#undo");
    assert.equal(await value(sel), x0);
    await click("#redo");
    assert.notEqual(await value(sel), x0);
    await click("#undo");
    await click("[data-tool=rotate]");
    await move(467, 465, 23, 0);
    assert.notEqual(await value('[data-key=r][data-i="1"]'), "0");
    await click("#undo");
    await click("[data-tool=select]");
    await p.mouse.click(828, 384);
    assert.equal(await p.locator(".object b").innerText(), "工艺机台");
    await move(842, 377, 16, 20, "right");
    assert.notEqual(await value(sel), "258");
    await click("#undo");
    let width = '[data-key=d][data-i="0"]';
    await p.locator(width).fill("920");
    await p.locator(width).press("Enter");
    assert.equal(await value(width), "920");
    await p.selectOption("#units", "cm");
    assert.equal(await value(width), "92");
    await click("#copy");
    assert.equal(await p.locator(".item").count(), 5);
    await click("#remove");
    assert.equal(await p.locator(".item").count(), 4);
    await click('[data-add="3"]');
    assert.equal(await p.locator(".item").count(), 5);
    await click('[data-node="5"] .eye');
    assert.equal(await p.locator(".off").count(), 1);
    await click("#preview");
    await idle();
    assert.equal(await p.locator("aside:visible").count(), 0);
    await click("#preview");
    await click("#send");
    await click("#modal .primary");
    await p.reload();
    await idle();
    assert.equal(await p.locator(".item").count(), 5);
    assert.equal(await p.locator(".off").count(), 1);
    await click("#history");
    await click("#modal .primary");
    assert.equal(await p.locator(".item").count(), 4);
    await click("#undo");
    assert.equal(await p.locator(".item").count(), 5);
    await click("#history");
    await click('#modal button:has-text("重载示例")');
    assert.equal(await p.locator(".item").count(), 4);
    await click("[data-face=front]");
    await click("#in");
    await idle();
    assert.equal(await p.locator("#percent").innerText(), "120%");
    await click("#fit");
    await click("#all");
    await click("#all");
    await p.setViewportSize({ width: 390, height: 844 });
    await idle();
    await click("#models");
    await click('[data-node="1"]');
    await click("#settings");
    assert.equal(await p.locator(".object b").innerText(), "六轴机械臂");
    assert.deepEqual(errors, []);
    console.log("passed");
  } finally {
    await b.close();
  }
})();
