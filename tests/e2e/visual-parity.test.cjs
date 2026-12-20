// Compare the built application against the approved, frozen HTML at desktop widths.
const assert = require("node:assert/strict");
const path = require("node:path"),
  os = require("node:os"),
  { pathToFileURL } = require("node:url");
const { chromium } = require(
  require.resolve("playwright-core", { paths: [process.cwd()] }),
);
const ref = pathToFileURL(
  path.join(process.cwd(), "prototypes", "prototype-v2.html"),
).href;
const target = process.argv[2] || process.env.WORKSHOP_TEST_URL;
if (!target || !/^http:\/\/127\.0\.0\.1:\d+\/?$/.test(target))
  throw new Error("Pass the running Workshop preview URL (loopback only).");
async function read(page, url, selectors, label, width) {
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await page.locator(selectors.row).first().waitFor();
  const data = await page.evaluate(({ side, header, row, collapse }) => {
    const get = (el) => {
      const r = el.getBoundingClientRect();
      return {
        x: Math.round(r.x),
        y: Math.round(r.y),
        w: Math.round(r.width),
        h: Math.round(r.height),
      };
    };
    return {
      body: document.documentElement.scrollWidth,
      lang: document.documentElement.lang,
      title: document.querySelector("h1")?.textContent?.trim(),
      side: get(document.querySelector(side)),
      header: get(document.querySelector(header)),
      heading: get(document.querySelector("h1")),
      rows: [...document.querySelectorAll(row)].map(get),
      collapsed: document
        .querySelector(collapse)
        ?.getAttribute("aria-expanded"),
    };
  }, selectors);
  if (process.env.WORKSHOP_VISUAL_CAPTURE === "1")
    await page.screenshot({
      path: path.join(os.tmpdir(), label + "-" + width + ".png"),
      animations: "disabled",
    });
  return data;
}
(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    for (const width of [1440, 2048]) {
      const viewport = { width, height: 980 };
      const p = await browser.newPage({ viewport });
      const a = await read(
        p,
        ref,
        {
          side: "#appSide",
          header: "main > header",
          row: ".stepSequence .stepRow",
          collapse: "#toggleAppNav",
        },
        "Workshop_V2_reference",
        width,
      );
      const q = await browser.newPage({ viewport });
      // Compare the same empty workbench state; the live demo can have saved drafts.
      await q.route(/\/api\/(catalog|tasks)\?/, (route) =>
        route.fulfill({
          json: {
            code: 0,
            message: "Success",
            data: { items: [], total: 0, revision: 1 },
          },
        }),
      );
      const b = await read(
        q,
        target,
        {
          side: ".workshop > .rail",
          header: ".workspace-pane > header",
          row: ".workbench-step",
          collapse: ".rail-brand > button",
        },
        "Workshop_V2_corrected",
        width,
      );
      console.log(JSON.stringify({ width, reference: a, live: b }));
      assert.equal(a.lang, "zh-TW");
      assert.equal(b.lang, "zh-TW");
      assert.equal(a.title, "建立你的 3D 工作站");
      assert.equal(b.title, a.title);
      assert.equal(b.rows.length, 4);
      assert.equal(a.rows.length, 4);
      assert.ok(b.body <= width + 1, "page overflows horizontally");
      assert.ok(
        b.side.w <= 235 && b.side.h > 800,
        "rail must be narrow and vertical",
      );
      assert.ok(
        Math.abs(b.side.w - a.side.w) <= 16,
        "rail width differs from prototype",
      );
      assert.ok(
        Math.abs(b.heading.x - a.heading.x) <= 32 &&
          Math.abs(b.heading.y - a.heading.y) <= 35,
        "heading and work surface need prototype alignment",
      );
      const delta = (l, r) => Math.abs(l - r);
      assert.ok(delta(b.header.h, a.header.h) <= 4, "header height");
      assert.ok(
        delta(b.heading.h, a.heading.h) <= 4,
        "workbench heading height",
      );
      for (let i = 0; i < 4; i++) {
        const live = b.rows[i];
        const original = a.rows[i];
        for (const axis of ["x", "y", "w", "h"])
          assert.ok(
            delta(live[axis], original[axis]) <= 7,
            "step " + (i + 1) + " " + axis,
          );
      }
      const toggle = q.locator(".rail-brand > button");
      await toggle.click();
      await q.waitForTimeout(200);
      assert.ok(
        (await q.locator(".workshop > .rail").boundingBox()).width <= 80,
        "collapsed rail too wide",
      );
      await p.close();
      await q.close();
    }
    const phone = await browser.newPage({
      viewport: { width: 390, height: 844 },
    });
    await phone.goto(target, { waitUntil: "domcontentloaded" });
    await phone.locator(".workbench-step").first().waitFor();
    assert.ok(
      await phone.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
      "mobile horizontal overflow",
    );
    assert.equal(
      await phone.locator(".rail-brand > button").getAttribute("aria-expanded"),
      "false",
    );
    await phone.close();
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
