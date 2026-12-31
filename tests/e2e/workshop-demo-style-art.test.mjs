import {
  fixtureRuntimeLimits,
  fixtureEditorLimits,
} from "./fixtures/media-policy.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const origin = (process.argv[2] ?? "").replace(/\/$/u, "");
if (!/^http:\/\/127\.0\.0\.1:\d+(?:\/[\w/-]+)?$/u.test(origin))
  throw new Error("Use isolated loopback preview.");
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
        runtimeLimits: fixtureRuntimeLimits,
        editorLimits: fixtureEditorLimits,
        actorNt: "fixture",
        isAdmin: false,
        workspaces: [
          {
            teamId: "team",
            teamName: "Team",
            role: { canRead: true, canEdit: true, canSubmitRegistration: true },
          },
        ],
        activeTeamId: "team",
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
              url.pathname !== "/api/workbench/v1/access/context") ||
            /\.(?:glb|urdf|zip|7z)$/iu.test(url.pathname))
        )
          traffic.push(url.href);
      });
      demo.on("download", (f) => traffic.push(f.suggestedFilename()));
      await Promise.all([
        production.goto(origin + "/?lang=zh-TW"),
        demo.goto(origin + "/workshop-live-demo.html?lang=zh-TW&demo=1"),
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
      await demo
        .getByRole("button", { name: "下一步", exact: true })
        .last()
        .click();
      await demo
        .locator('.demo-player[data-demo-step="1"][data-demo-settled="true"]')
        .waitFor();
      await demo.getByTestId("multi-photo-upload-area").waitFor();
      assert.equal(await demo.locator(".photo-stage img").count(), 0);
      assert.equal(await demo.locator(".current-guide-chapters").count(), 0);
      assert.deepEqual(traffic, []);
      console.log(
        `${width}px: normal/demo shell styles match and multi-angle sample starts with empty input.`,
      );
    } finally {
      await production.close();
      await demo.close();
    }
  }
} finally {
  await browser.close();
}
