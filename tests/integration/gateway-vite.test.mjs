import assert from "node:assert/strict";
import { createServer as createHttp } from "node:http";
import { randomBytes } from "node:crypto";
import { createServer } from "vite";

const browserKey = randomBytes(32).toString("base64url");
const gatewayKey = randomBytes(32).toString("base64url");
const echo = createHttp((req, res) => {
  req.resume();
  req.on("end", () => {
    const actual = req.headers["x-api-key"];
    const a =
      req.url.startsWith("/api/v1/image/") ||
      req.url.startsWith("/api/v1/video/");
    res.writeHead(
      a && actual !== browserKey && actual !== "test-browser" ? 401 : 200,
      {
        "content-type": "application/json",
      },
    );
    res.end(
      JSON.stringify({
        noKey: actual === undefined,
        publicKey: actual === browserKey,
        developmentKey: actual === "test-browser",
        authorization: req.headers.authorization ?? null,
        gatewayKey: req.headers["x-workshop-gateway-key"] !== undefined,
        providerSource: req.headers["x-provider-source"] !== undefined,
      }),
    );
  });
});
await new Promise((resolve) => echo.listen(0, "127.0.0.1", resolve));
const origin = `http://127.0.0.1:${echo.address().port}`;
const keys = [
  "WORKSHOP_API_ORIGIN",
  "WORKSHOP_IMAGE_ORIGIN",
  "WORKSHOP_GATEWAY_SHARED_SECRET",
  "WORKSHOP_FIXTURE_MODE",
  "WORKSHOP_DEV_HOST",
];
const previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
let server;
async function start(settings) {
  for (const key of keys) delete process.env[key];
  Object.assign(process.env, {
    WORKSHOP_API_ORIGIN: origin,
    WORKSHOP_IMAGE_ORIGIN: origin,
    WORKSHOP_DEV_HOST: "127.0.0.1",
    ...settings,
  });
  server = await createServer({
    configFile: "./vite.config.ts",
    server: { host: "127.0.0.1", port: 0, strictPort: true },
    logLevel: "error",
  });
  await server.listen();
  return `http://127.0.0.1:${server.httpServer.address().port}`;
}
async function post(base, path, status, headers = {}, method = "POST") {
  const r = await fetch(base + path, {
    method,
    headers,
    ...(method === "POST" ? { body: "{}" } : {}),
    signal: AbortSignal.timeout(5000),
  });
  assert.equal(r.status, status, method + " " + path);
  return r;
}
async function stop() {
  if (server) await server.close();
  server = undefined;
}
try {
  let base = await start({ WORKSHOP_GATEWAY_SHARED_SECRET: gatewayKey });
  await post(base, "/api/v1/image/segment", 403, { "X-API-Key": browserKey });
  await post(base, "/api/v1/image/segment", 401, {
    "X-Workshop-Gateway-Key": gatewayKey,
    "X-API-Key": "wrong",
  });
  const a = await (
    await post(base, "/api/v1/image/segment", 200, {
      "X-API-Key": browserKey,
      "X-Provider-Source": "text",
      "X-Workshop-Gateway-Key": gatewayKey,
      Authorization: "Bearer browser",
    })
  ).json();
  assert(
    a.publicKey &&
      !a.gatewayKey &&
      !a.providerSource &&
      a.authorization === null,
  );
  const c = await (
    await post(base, "/api/v1/job/list", 200, {
      "X-API-Key": browserKey,
      "X-Provider-Source": "text",
      "X-Workshop-Gateway-Key": gatewayKey,
      Authorization: "Bearer browser",
    })
  ).json();
  assert(
    c.noKey &&
      !c.gatewayKey &&
      !c.providerSource &&
      c.authorization === "Bearer browser",
  );
  for (const path of [
    "/api/v1/job/callback",
    "/api/v1/render/preview-views",
    "/api/v1/generation/prompt-check",
  ])
    await post(base, path, 404, { "X-API-Key": browserKey });
  await post(
    base,
    "/api/v1/image/segment",
    405,
    { "X-Workshop-Gateway-Key": gatewayKey },
    "GET",
  );
  await stop();
  base = await start({ WORKSHOP_FIXTURE_MODE: "1" });
  const d = await (
    await post(base, "/api/v1/image/segment", 200, {
      "X-API-Key": "test-browser",
    })
  ).json();
  assert(d.developmentKey);
  await stop();
  base = await start({});
  await post(base, "/api/v1/image/segment", 403, { "X-API-Key": browserKey });
  assert(
    (
      await (
        await post(base, "/api/v1/job/list", 200, { "X-API-Key": browserKey })
      ).json()
    ).noKey,
  );
  console.log(
    "PASS Vite: A-only public browser key, C stripping, official gateway identity, private route denial, fixture test key",
  );
} finally {
  await stop();
  for (const [key, value] of Object.entries(previous)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  await new Promise((resolve, reject) =>
    echo.close((err) => (err ? reject(err) : resolve())),
  );
}
