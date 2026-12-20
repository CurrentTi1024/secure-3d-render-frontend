// Screenshot the eight primary screens through actual navigation. This complements stateful E2E checks.
const assert = require("node:assert/strict");
const fs = require("node:fs"),
  path = require("node:path"),
  os = require("node:os"),
  { pathToFileURL } = require("node:url");
const { chromium } = require(
  require.resolve("playwright-core", { paths: [process.cwd()] }),
);
const reference = pathToFileURL(
  path.join(process.cwd(), "prototypes", "prototype-v2.html"),
).href;
const origin = (process.argv[2] || process.env.WORKSHOP_TEST_URL || "").replace(
  /\/$/,
  "",
);
const output = fs.mkdtempSync(path.join(os.tmpdir(), "workshop-v2-ui-audit-"));
if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin)) throw Error("localhost only");
const matrix = [
  [0, "workbench", "工作臺"],
  [1, "image-video", "Image/Video to CAD"],
  [2, "text", "Text to CAD"],
  [3, "jobs", "任務中心"],
  [4, "robot-library", "Robot Library"],
  [5, "models-single", "我的模型"],
  [5, "models-assembly", "我的模型"],
  [7, "editor-entry", "3D 編輯器"],
  [7, "editor", "3D 編輯器"],
];
async function go(page, idx, label, kind, proto) {
  await page.goto(proto ? reference : origin, {
    waitUntil: "domcontentloaded",
  });
  if (idx !== 0) {
    if (proto) await page.locator('#appNav [data-nav="' + idx + '"]').click();
    else
      await page
        .getByRole("navigation", { name: "主選單" })
        .getByRole("button", { name: label, exact: true })
        .click();
  }
  if (kind === "models-assembly") {
    const button = page.getByRole("button", { name: /组装模型/ }).first();
    await button.click();
  }
  if (kind === "editor" || kind === "editor-entry") {
    const action = page.getByRole("button", { name: "新建場景", exact: true });
    await action.waitFor();
    if (kind === "editor-entry")
      return { entryAction: await action.innerText() };
    await action.click();
    if (proto) {
      await page.locator("#studio").waitFor();
      await page.frameLocator("#studio").locator("canvas").first().waitFor();
    } else await page.locator(".studio").waitFor();
  }
  if (!proto && kind !== "editor")
    await page.locator(".workspace-pane").waitFor();
  await page.waitForTimeout(320);
  return await page.evaluate(() => {
    const title = document.querySelector("h1")?.innerText;
    const headings = [...document.querySelectorAll("h2")]
      .filter((e) => e.offsetWidth > 0)
      .map((e) => e.innerText);
    const dialogs = [...document.querySelectorAll("dialog[open]")].map((e) =>
      e.getAttribute("aria-label"),
    );
    return {
      title,
      headings: headings.slice(0, 10),
      dialogs,
      bodyWidth: document.documentElement.scrollWidth,
    };
  });
}
(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const results = [];
  try {
    for (const [idx, kind, label] of matrix) {
      const variant = { kind };
      for (const proto of [true, false]) {
        const page = await browser.newPage({
          viewport: { width: 1440, height: 980 },
        });
        page.setDefaultTimeout(4800);
        try {
          const metadata = await go(page, idx, label, kind, proto);
          await page.screenshot({
            path: path.join(
              output,
              (proto ? "prototype" : "live") + "-" + kind + ".png",
            ),
            animations: "disabled",
          });
          variant[proto ? "prototype" : "live"] = metadata;
        } catch (e) {
          variant[proto ? "prototype" : "live"] = {
            error: e.message.split("\n").slice(0, 3).join("\n"),
          };
        } finally {
          await page.close();
        }
      }
      results.push(variant);
    }
  } finally {
    await browser.close();
  }
  fs.writeFileSync(
    path.join(output, "screens.json"),
    JSON.stringify(results, null, 2),
  );
  console.log(JSON.stringify(results, null, 2));
  console.log(output);
  assert.ok(
    results.every((r) => !r.prototype.error && !r.live.error),
    "Some screen states could not be opened",
  );
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
