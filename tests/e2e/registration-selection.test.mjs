import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright-core";
import { createServer } from "vite";

const external = process.env.WORKSHOP_TEST_ORIGIN;
const server = external
  ? undefined
  : await createServer({ server: { host: "127.0.0.1", port: 0 } });
await server?.listen();
const origin = (external ?? server?.resolvedUrls.local[0])?.replace(/\/$/u, "");
assert.match(origin ?? "", /^http:\/\/127\.0\.0\.1:\d+$/u);
const out =
  process.env.WORKSHOP_UI_CAPTURE === "1"
    ? fs.mkdtempSync(path.join(os.tmpdir(), "workshop-selection-ui-"))
    : undefined;
const browser = await chromium.launch({ channel: "chrome", headless: true });
const p = await browser.newPage({ viewport: { width: 1440, height: 980 } });
const fixtureAsset = {
  id: "semiconductor-entry",
  name: "ASSEMBLY-12 吋晶圓量測工作站",
  dimensions: [80, 60, 42],
  version: 4,
  source: "assembly",
  locked: false,
  editable: true,
};
const secondEntry = {
  ...fixtureAsset,
  id: "second-entry",
  name: "ASSEMBLY-雙臂送料工作站",
  version: 7,
};
const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aCd0AAAAASUVORK5CYII=",
  "base64",
);
async function fixture(page) {
  if (external) return;
  await page.route("**/api/**", (route) => {
    const endpoint = new URL(route.request().url()).pathname.slice(5);
    const reply = (data) =>
      route.fulfill({ json: { code: 0, message: "", data } });
    if (endpoint === "access") return reply({ role: "owner" });
    if (endpoint.startsWith("thumb/") || endpoint.startsWith("preview/"))
      return route.fulfill({ contentType: "image/png", body: png });
    if (endpoint.startsWith("drafts/")) return reply({ asset: fixtureAsset });
    const items = endpoint === "catalog" ? [fixtureAsset, secondEntry] : [];
    return reply({ items, total: items.length, revision: 9 });
  });
}
await fixture(p);
const onlyReads = [];

p.on("request", (req) => {
  if (req.url().startsWith(origin + "/api/")) onlyReads.push(req.method());
});
p.setDefaultTimeout(9000);
const capture = async (file) => {
  if (out)
    await p.screenshot({ path: path.join(out, file), animations: "disabled" });
};
try {
  await p.goto(origin + "?view=workbench&tab=assembly");
  const card = p
    .locator(".card")
    .filter({ has: p.getByRole("button", { name: "挑選參賽", exact: true }) })
    .first();
  const choice = card.getByRole("button", { name: "挑選參賽", exact: true });
  await choice.waitFor();
  const name = await card.getByRole("heading").innerText();
  const geometry = async () =>
    card.evaluate((el) => {
      const card = el.getBoundingClientRect(),
        image = el.querySelector("img"),
        r = image?.getBoundingClientRect();
      return [
        card.width,
        card.height,
        r?.width,
        r?.height,
        image && getComputedStyle(image).objectFit,
      ];
    });
  await card.locator("img").evaluate(async (im) => {
    await im.decode();
  });
  const before = await geometry();
  async function checkContrast(button) {
    await button.hover();
    assert.deepEqual(
      await button.evaluate((node) => {
        const style = getComputedStyle(node);
        return [style.backgroundColor, style.color, style.borderColor];
      }),
      ["rgb(255, 255, 255)", "rgb(18, 71, 131)", "rgb(24, 92, 179)"],
    );
  }
  await checkContrast(choice);
  await card.getByRole("button", { name: "預覽 " + name, exact: true }).click();
  const gallery = p.getByRole("dialog", { name, exact: true });
  await gallery.waitFor();
  await checkContrast(
    gallery.getByRole("button", { name: "挑選參賽", exact: true }),
  );
  await p.keyboard.press("Escape");
  await gallery.waitFor({ state: "hidden" });
  await capture("01-assembly-pick-before.png");
  await choice.click();
  const bar = p.getByRole("region", { name: "前往複賽報名", exact: true });
  const cancel = bar.getByRole("button", { name: "取消", exact: true });
  await bar.waitFor();
  await bar.getByText(name, { exact: true }).waitFor();
  await cancel
    .evaluate((el) => el === document.activeElement)
    .then((active) => assert.ok(active));
  assert.equal(await p.getByRole("dialog").count(), 0);
  assert.match(p.url(), /\/models\/assemblies/u);
  assert.deepEqual(await geometry(), before);
  const desktopBar = await bar.boundingBox();
  const desktopCard = await card.boundingBox();
  assert.ok(desktopBar.height <= 100);
  assert.ok(
    desktopCard.y >= desktopBar.y + desktopBar.height && desktopCard.y < 740,
  );
  assert.equal(before[4], "contain");
  await p.keyboard.press("Escape");
  await bar.waitFor({ state: "hidden" });
  assert.ok(await choice.evaluate((el) => el === document.activeElement));
  await choice.click();
  if (!external) {
    const second = p
      .getByRole("button", { name: "挑選參賽", exact: true })
      .nth(1);
    await second.click();
    await bar.getByText(secondEntry.name, { exact: true }).waitFor();
    await cancel.click();
    assert.ok(await second.evaluate((el) => el === document.activeElement));
    await choice.click();
  }
  const next = bar.getByRole("link", { name: "確認", exact: true });
  await checkContrast(next);
  const target = new URL(await next.getAttribute("href"), origin);
  const firstImage = await card.locator("img").getAttribute("src");
  assert.equal(
    target.searchParams.get("assemblyId"),
    decodeURIComponent(new URL(firstImage, origin).pathname.split("/").at(-1)),
  );
  assert.equal(
    target.searchParams.get("assemblyVersion"),
    new URL(firstImage, origin).searchParams.get("v"),
  );
  await capture("01-assembly-pick-after.png");
  await next.click();
  await p.getByRole("heading", { name, exact: true }).waitFor();
  await p.getByText("已帶入報名頁，尚未送出。", { exact: true }).waitFor();
  const back = p.getByRole("link", { name: "返回組裝模型", exact: true });
  assert.ok(
    (await back.boundingBox()).y < 600,
    "registration return is visible in the first viewport",
  );
  await capture("02-registration-version.png");
  await p.getByRole("link", { name: "返回組裝模型", exact: true }).click();
  await p.getByRole("radio", { name: "組裝模型", exact: true }).waitFor();
  assert.match(p.url(), /\/models\/assemblies/u);
  target.searchParams.set(
    "assemblyVersion",
    String(Number(target.searchParams.get("assemblyVersion")) + 1),
  );
  await p.goto(target.href);
  await p.getByRole("alert").filter({ hasText: "版本不可用" }).waitFor();
  if (!external) {
    const mobile = await browser.newPage({
      viewport: { width: 360, height: 790 },
      isMobile: true,
      hasTouch: true,
    });
    await fixture(mobile);
    await mobile.route("**/semifinals/entry?**", (route) =>
      route.fulfill({ body: "Official destination stub" }),
    );
    await mobile.goto(origin + "?view=workbench&tab=assembly");
    await mobile.evaluate(() => {
      const meta =
        document.querySelector('meta[name="workshop-registration-url"]') ??
        document.createElement("meta");
      meta.name = "workshop-registration-url";
      meta.content = "/semifinals/entry?event=Robo#details";
      if (!meta.isConnected) document.head.append(meta);
    });
    await mobile
      .getByRole("button", { name: "挑選參賽", exact: true })
      .first()
      .click();
    const mobileBar = mobile.getByRole("region", {
      name: "前往複賽報名",
      exact: true,
    });
    const mobileNext = mobileBar.getByRole("link", {
      name: "確認",
      exact: true,
    });
    const mobileButton = await mobileNext.boundingBox();
    const barBounds = await mobileBar.boundingBox();
    if (out)
      await mobile.screenshot({
        path: path.join(out, "03-registration-inline-mobile.png"),
      });
    assert.ok(barBounds.x >= 0 && barBounds.x + barBounds.width <= 360);
    assert.ok(
      barBounds.height <= 150,
      JSON.stringify({
        barBounds,
        mobileButton,
        out,
        computed: await mobileBar.evaluate((el) => [
          el.offsetHeight,
          [...el.children].map((x) => [
            x.offsetWidth,
            x.offsetHeight,
            x.className,
          ]),
          getComputedStyle(el).cssText,
        ]),
      }),
    );
    const mobileCard = await mobile.locator(".card").first().boundingBox();
    assert.ok(
      mobileCard.y >= barBounds.y + barBounds.height && mobileCard.y < 700,
    );
    assert.ok(mobileButton.height >= 44);
    assert.ok(
      await mobile.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await mobileNext.click();
    const handoff = new URL(mobile.url());
    assert.equal(handoff.origin, new URL(origin).origin);
    assert.equal(handoff.pathname, "/semifinals/entry");
    assert.equal(handoff.searchParams.get("assemblyId"), fixtureAsset.id);
    assert.equal(
      handoff.searchParams.get("assemblyVersion"),
      String(fixtureAsset.version),
    );
    assert.equal(handoff.searchParams.get("event"), "Robo");
    assert.equal(handoff.hash, "#details");
  }
  assert.ok(onlyReads.length >= 4);
  assert.deepEqual([...new Set(onlyReads)], ["GET"]);
  console.log(
    JSON.stringify({
      selected: name,
      staleRejected: true,
      noSubmission: true,
      screenshotDirectory: out,
    }),
  );
} finally {
  await browser.close();
  await server?.close();
}
