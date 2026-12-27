import assert from "node:assert/strict";

/** Only the deliberately disposable official OAuth2 Proxy / local Dex stack. */
export function signedFixtureOrigin() {
  assert.equal(
    process.env.WORKSHOP_COMPOSE_FIXTURE,
    "1",
    "Disposable fixture required",
  );
  const base = new URL(process.env.WORKSHOP_E2E_ORIGIN);
  assert.equal(base.protocol, "http:");
  assert(
    ["localhost", "127.0.0.1"].includes(base.hostname) ||
      /^192\.168\.|^10\.|^172\.(1[6-9]|2\d|3[01])\./u.test(base.hostname),
  );
  assert.equal(base.pathname, "/");
  assert(!base.username && !base.password && !base.search && !base.hash);
  return base;
}

export async function signedFixturePage(
  browser,
  base,
  {
    actor = "member",
    viewport = { width: 1440, height: 980 },
    deviceScaleFactor,
    acceptDownloads,
  } = {},
) {
  assert(["member", "admin", "multiteam", "ineligible"].includes(actor));
  const context = await browser.newContext({
    viewport,
    deviceScaleFactor,
    acceptDownloads,
  });
  const page = await context.newPage();
  await page.goto(base.href, { waitUntil: "domcontentloaded" });
  // Never use a company's actual credentials or a bearer token in this fixture.
  const issuer = new URL(page.url());
  assert.equal(
    issuer.hostname,
    base.hostname,
    "Expected same-host synthetic Dex login",
  );
  assert(issuer.pathname.startsWith("/dex/"));
  await page
    .locator('input[name="login"]')
    .fill(`local-fixture-${actor}@example.test`);
  await page.locator('input[name="password"]').fill("workshop-test-password");
  await page.locator('button[type="submit"]').click();
  await page.waitForURL(
    (u) =>
      u.pathname === "/dex/approval" ||
      (u.origin === base.origin && u.pathname === "/"),
    { timeout: 30000 },
  );
  if (new URL(page.url()).pathname === "/dex/approval")
    await page.getByRole("button", { name: "Grant Access" }).click();
  await page.waitForURL((u) => u.origin === base.origin && u.pathname === "/", {
    timeout: 30000,
  });
  assert(
    (await context.cookies(base.origin)).some(
      (c) => c.name === "_oauth2_proxy" && c.httpOnly,
    ),
    "Expected genuine HttpOnly OAuth session",
  );
  assert.equal(
    await page.evaluate(() => window.workshopIdentity),
    undefined,
    "No manual browser identity bridge",
  );
  return { page, context };
}
