import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "playwright-core";

const origin = (process.argv[2] ?? "").replace(/\/$/u, "");
if (!/^http:\/\/127\.0\.0\.1:\d+(?:\/[\w/-]+)?$/u.test(origin))
  throw new Error("Use isolated loopback preview.");
const original = readFileSync(
  new URL("../../prototypes/prototype-v2.html", import.meta.url),
  "utf8",
);
const views = JSON.parse(original.match(/^const resultViewImages=(.*);$/mu)[1]);
const browser = await chromium.launch({
  ...(process.env.WORKSHOP_CHROMIUM
    ? { executablePath: process.env.WORKSHOP_CHROMIUM }
    : { channel: "chrome" }),
  headless: true,
});
try {
  for (const width of [2048, 390]) {
    const opts = { viewport: { width, height: 980 } };
    const production = await browser.newPage(opts);
    const demo = await browser.newPage(opts);
    try {
      const context = {
        actorNt: "fixture",
        isAdmin: false,
        workspaces: [
          {
            id: "team",
            teamName: "Team",
            role: { canRead: true, canEdit: true, canSubmitRegistration: true },
          },
        ],
        activeWorkspaceId: "team",
        permissions: {
          canRead: true,
          canEdit: true,
          canSubmitRegistration: true,
        },
        libraryAdmin: false,
      };
      for (const page of [production, demo])
        await page.route("**/api/**", (r) => {
          const path = new URL(r.request().url()).pathname;
          return r.fulfill({
            json: {
              code: 0,
              message: "OK",
              data: path.endsWith("access/context")
                ? context
                : { items: [], total: 0, revision: 0 },
            },
          });
        });
      const traffic = [];
      demo.on("request", (r) => {
        const url = new URL(r.url());
        if (
          /^https?:$/u.test(url.protocol) &&
          (url.origin !== new URL(origin).origin ||
            (url.pathname.startsWith("/api/") &&
              url.pathname !== "/api/robotic-3d-workbench/v1/access/context") ||
            /\.(?:glb|urdf|zip|7z)$/iu.test(url.pathname))
        )
          traffic.push(url.href);
      });
      demo.on("download", (f) => traffic.push(f.suggestedFilename()));
      await Promise.all([
        production.goto(origin + "/?lang=zh-TW"),
        demo.goto(origin + "/workshop-live-demo.html?lang=zh-TW"),
      ]);
      for (const page of [production, demo])
        await page.locator(".workbench-steps").waitFor();
      const measure = (page) =>
        page.evaluate(() => {
          const style = (selector) => {
            const element = document.querySelector(selector);
            const css = getComputedStyle(element);
            const { x, width } = element.getBoundingClientRect();
            return {
              color: css.color,
              background: css.backgroundColor,
              box: css.boxSizing,
              gap: css.gap,
              display: css.display,
              fontFamily: css.fontFamily,
              fontSize: css.fontSize,
              border: css.border,
              width,
              x,
            };
          };
          return {
            body: style("body"),
            sidebar: style(".rail"),
            nav: style(".rail-links button"),
            nonactive: style(".rail-links button:not([aria-current])"),
            heading: style(".content h1"),
            card: style(".workbench-steps li"),
            action: style(".workbench-steps button"),
            overflow: document.documentElement.scrollWidth > window.innerWidth,
          };
        });
      const [actual, playback] = await Promise.all([
        measure(production),
        measure(demo),
      ]);
      assert.deepEqual(
        playback,
        actual,
        "Shared shell and Workbench must match",
      );
      assert.equal(playback.overflow, false);
      for (let step = 1; step <= 7; step++) {
        await demo
          .getByRole("button", { name: "下一步", exact: true })
          .last()
          .click();
        await demo.locator(`.demo-player[data-demo-step="${step}"]`).waitFor();
        if (step === 1)
          assert.equal(await demo.locator(".photo-stage img").count(), 0);
        if (step === 2) {
          await demo.locator(".generation-photo img").waitFor();
          const raw = await demo.locator("img[hidden]").getAttribute("src");
          assert.match(decodeURIComponent(raw), /EFEM.*(?:300|晶)/u);
          assert.ok(original.includes("function fabVisual(kind)"));
        }
        if (step === 3 || step === 7) {
          await demo.waitForFunction(
            () =>
              [...document.querySelectorAll(".task-preview img")].filter(
                (img) => img.complete && img.naturalWidth,
              ).length === 6,
          );
          const actual = await demo
            .locator(".task-preview img")
            .evaluateAll((imgs) => imgs.map((img) => img.getAttribute("src")));
          assert.deepEqual(actual, views[step === 3 ? "cell" : "gripper"]);
        }
      }
      assert.deepEqual(traffic, []);
      console.log(
        `${width}px: normal/demo styles match, approved example loads only after selection; round-trip exact 6+6 original previews.`,
      );
    } finally {
      await production.close();
      await demo.close();
    }
  }
} finally {
  await browser.close();
}
