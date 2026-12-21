(async () => {
  const { chromium } = require("playwright-core"),
    assert = require("node:assert/strict"),
    { pathToFileURL } = require("node:url"),
    path = require("node:path");
  const url = pathToFileURL(
    path.join(__dirname, "../../prototypes/prototype-v2.html"),
  ).href;
  const b = await chromium.launch({ channel: "chrome", headless: true });
  try {
    const p = await b.newPage({ viewport: { width: 1440, height: 980 } }),
      errs = [],
      downloads = [],
      network = [];
    p.on("download", (d) => downloads.push(d.suggestedFilename()));
    p.on("request", (r) => {
      if (/^https?:/i.test(r.url())) network.push(r.url());
    });
    p.on("pageerror", (e) => errs.push(String(e)));
    await p.goto(url + "?demo=1");
    assert.equal(
      await p.getByRole("button", { name: "播放", exact: true }).count(),
      1,
    );
    await p.getByRole("button", { name: "播放", exact: true }).click();
    await p.waitForFunction(
      () => playback.done || playback.error,
      {},
      { timeout: 300000 },
    );
    assert.deepEqual(
      await p.evaluate(() => ({
        done: playback.done,
        count: playback.completed,
        caption: playback.caption,
      })),
      { done: true, count: 17, caption: "已儲存「12 吋晶圓自動上料工作站」" },
    );
    assert.equal(
      await p.locator(".registrationSelection h3").textContent(),
      "ASSEMBLY-12 吋晶圓自動上料工作站",
    );
    assert.match(
      await p.locator(".registration-preview").textContent(),
      /不會送出報名/,
    );
    assert.deepEqual(errs, []);
    assert.deepEqual(downloads, []);
    assert.deepEqual(network, []);
    await p.getByRole("button", { name: "上一步", exact: true }).click();
    await p.frameLocator("#studio").locator("#view").waitFor();
    await p.getByRole("button", { name: "下一步", exact: true }).click();
    await p
      .getByRole("heading", { name: "Robotic Workshop 複賽報名", exact: true })
      .waitFor();
    assert.equal(
      await p.locator(".registrationSelection h3").textContent(),
      "ASSEMBLY-12 吋晶圓自動上料工作站",
    );
    for (const step of [11, 13, 14]) {
      await p.evaluate((n) => seekWorkshop(n), step);
      const data = await p
        .frameLocator("#studio")
        .locator("#view")
        .evaluate((el) => {
          const nodes = state.nodes.map((n) => ({
            id: n.id,
            name: n.name,
            p: n.p,
            mount: n.mount,
          }));
          const seen = Object.create(null);
          buffer.ids.forEach((id) => {
            if (id > 0) seen[id] = (seen[id] ?? 0) + 1;
          });
          return { nodes, seen };
        });
      const [machine, arm, gripper] = data.nodes;
      assert(arm.p[0] - machine.p[0] > 1400, "keep base separate from machine");
      assert(
        (data.seen[gripper.id] ?? 0) > 100,
        "separate or mounted gripper must be visible",
      );
      if (step > 11) assert.equal(gripper.mount.id, arm.id);
    }
    console.log(
      "PASS all 17 animated beats, previous returns to editor, next returns to registration",
    );
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
