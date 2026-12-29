import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import net from "node:net";
import {
  imageBase,
  imageRoutes,
  platformBase,
  platformRoutes,
} from "../../src/shared/public-api-routes.ts";

// Real container regression: official deployment is STATIC ONLY; local synthetic
// fixture can relay the exact documented routes, without private credentials.
const image = process.env.WORKSHOP_WEB_IMAGE ?? "workshop-web:v24-test";
const python =
  process.env.WORKSHOP_GATEWAY_TEST_PYTHON ?? "python:3.12-slim-bookworm";
const base = process.env.WORKSHOP_TEST_BASE_PATH ?? "/";
const network = "workshop-gate-" + randomBytes(6).toString("hex"),
  web = network + "-web",
  api = network + "-api",
  producer = network + "-image";
const publicKey = randomBytes(36).toString("base64url");
const srv = net.createServer();
await new Promise((r) => srv.listen(0, "127.0.0.1", r));
const origin = "http://127.0.0.1:" + srv.address().port;
await new Promise((r) => srv.close(r));
function docker(args, allowFailure = false) {
  const result = spawnSync("docker", args, {
    encoding: "utf8",
    timeout: 30000,
  });
  if (!allowFailure && result.status !== 0)
    throw Error("Docker " + args[0] + ": " + (result.stderr || result.error));
  return result;
}
function env(values) {
  return Object.entries(values).flatMap(([k, v]) => ["-e", k + "=" + v]);
}
async function ready(check) {
  for (let i = 0; i < 60; i++) {
    try {
      if (await check()) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  throw Error("Test service did not become ready");
}
async function start(values = {}) {
  docker([
    "run",
    "--pull",
    "never",
    "-d",
    "--rm",
    "--name",
    web,
    "--network",
    network,
    "--read-only",
    "--tmpfs",
    "/tmp:rw,nosuid,nodev,size=64m",
    "-p",
    origin.slice(7) + ":8080",
    ...env({
      WORKSHOP_ENV: "production",
      WORKSHOP_FIXTURE_MODE: "0",
      IMAGE_CAD_BROWSER_API_KEY: publicKey,
      ...values,
    }),
    image,
  ]);
  await ready(
    async () =>
      (
        await fetch(origin + "/__workshop_health", {
          signal: AbortSignal.timeout(1000),
        })
      ).status === 204,
  );
}
async function request(path, status, headers = {}, method = "POST") {
  const r = await fetch(origin + path, {
    method,
    headers,
    ...(method === "POST" ? { body: "{}" } : {}),
    signal: AbortSignal.timeout(10000),
  });
  assert.equal(r.status, status, method + " " + path);
  return r;
}
function stop(name) {
  docker(["stop", name], true);
}
const echo = `
import json, os
from http.server import BaseHTTPRequestHandler, HTTPServer
class Echo(BaseHTTPRequestHandler):
    def do_POST(self):
        self.rfile.read(int(self.headers.get("Content-Length",0)))
        key=self.headers.get("X-API-Key")
        keys=["Authorization","Cookie","X-Team-Id","X-Expected-Team-Id","X-Provider-Source","X-Workshop-Gateway-Key","Forwarded","X-Forwarded-For","Origin"]
        out=json.dumps({"path":self.path,"key":key,"headers":{k:self.headers.get(k) for k in keys}}).encode()
        self.send_response(401 if os.environ["KIND"]=="image" and key!="test-browser" else 200)
        self.send_header("Content-Type","application/json")
        self.send_header("Content-Length",str(len(out)))
        self.end_headers(); self.wfile.write(out)
    def log_message(self,*args):pass
HTTPServer(("0.0.0.0",int(os.environ["PORT"])),Echo).serve_forever()
`;
const privatePaths = [
  platformBase + "internal/job-callback",
  platformBase + "job/callback",
  platformBase + "system/ready",
  imageBase + "reconstruction/execute",
  "/api/text2cad/v1/generation/prompt-check",
  "/api/render/v1/render/frame",
  "/api/v1/job/list",
  "/api/robotic-3d-workbench/v1/job/list",
  "/api/v1/image/segment",
  platformBase + "job/list/",
  imageBase + "job/list",
  platformBase + "image/segment",
];
try {
  docker(["network", "create", network]);
  await start(); // No upstream origin, no backend container, no API relay.
  for (const path of [
    ...platformRoutes.map((r) => platformBase + r),
    ...imageRoutes.map((r) => imageBase + r),
    ...privatePaths,
  ])
    await request(path, 404);
  await request(platformBase + "job/list", 404, {}, "GET");
  for (const path of ["/health", "/health/live", "/health/ready"]) {
    await request(path, 404, {}, "GET");
    await request(path, 404);
  }
  await request("/__workshop_health", 204, {}, "GET");
  assert(
    !docker(["exec", web, "cat", "/tmp/workshop.conf"]).stdout.includes(
      "proxy_pass",
    ),
  );
  const config = await (
    await request(base + "runtime-config.js", 200, {}, "GET")
  ).text();
  assert(
    config.includes("fixtureMode: false") &&
      config.includes(publicKey) &&
      config.includes("promptCheckTimeoutSeconds: 390") &&
      config.includes("imageCadSegmentProcessingSeconds: 120") &&
      config.includes("imageCadPropagateProcessingSeconds: 120") &&
      config.includes("imageCadInteractiveRetryBaseSeconds: 10"),
  );
  assert(
    (await request(base + "editor/new", 200, {}, "GET")).headers
      .get("content-type")
      .includes("text/html"),
  );
  await request(base + "missing.js", 404, {}, "GET");
  stop(web);
  for (const [name, alias, port, kind] of [
    [api, "api", "8000", "platform"],
    [producer, "image-fixture", "8080", "image"],
  ]) {
    docker([
      "run",
      "--pull",
      "never",
      "-d",
      "--rm",
      "--name",
      name,
      "--network",
      network,
      "--network-alias",
      alias,
      ...env({ PORT: port, KIND: kind }),
      python,
      "python",
      "-u",
      "-c",
      echo,
    ]);
    await ready(
      () =>
        docker(
          [
            "exec",
            name,
            "python",
            "-c",
            "import socket; socket.create_connection(('127.0.0.1'," +
              port +
              "),timeout=1).close()",
          ],
          true,
        ).status === 0,
    );
  }
  await start({
    WORKSHOP_ENV: "development",
    WORKSHOP_FIXTURE_MODE: "1",
    IMAGE_CAD_BROWSER_API_KEY: "test-browser",
    WORKSHOP_API_ORIGIN: "http://api:8000",
    WORKSHOP_IMAGE_ORIGIN: "http://image-fixture:8080",
    WORKSHOP_PUBLIC_ORIGIN: origin,
    WORKSHOP_PROMPT_CHECK_TIMEOUT_SECONDS: "420",
    IMAGE_CAD_SEGMENT_TIMEOUT_SECONDS: "180",
    IMAGE_CAD_PROPAGATE_TIMEOUT_SECONDS: "240",
    IMAGE_CAD_INTERACTIVE_RETRY_BASE_SECONDS: "15",
  });
  for (const suffix of imageRoutes) {
    const r = await (
      await request(imageBase + suffix, 200, {
        "X-API-Key": "test-browser",
        Authorization: "Bearer fixture",
        "X-Team-Id": "fixture",
        "X-Provider-Source": "fake",
        "X-Workshop-Gateway-Key": "fake",
        Cookie: "x=y",
      })
    ).json();
    assert.equal(r.path, imageBase + suffix);
    assert.equal(r.key, "test-browser");
    for (const header of [
      "Authorization",
      "Cookie",
      "X-Team-Id",
      "X-Provider-Source",
      "X-Workshop-Gateway-Key",
    ])
      assert.equal(r.headers[header], null);
  }
  for (const suffix of platformRoutes) {
    const r = await (
      await request(platformBase + suffix, 200, {
        Authorization: "Bearer fixture",
        "X-API-Key": "fake",
        "X-Team-Id": "fixture",
        "X-Provider-Source": "fake",
      })
    ).json();
    assert.equal(r.path, platformBase + suffix);
    assert.equal(r.key, null);
    assert.equal(r.headers.Authorization, "Bearer fixture");
    assert.equal(r.headers["X-Team-Id"], "fixture");
    assert.equal(r.headers["X-Provider-Source"], null);
  }
  for (const path of privatePaths) await request(path, 404);
  for (const path of ["/health", "/health/live", "/health/ready"])
    await request(path, 404, {}, "GET");
  await request(imageBase + "image/segment", 401, { "X-API-Key": "wrong" });
  await request(imageBase + "image/segment", 405, {}, "GET");
  await request(platformBase + "job/text-create?x=1", 400);
  await request(imageBase + "image/segment", 403, {
    Origin: "https://other.invalid",
  });
  await request(platformBase + "job/list", 403, {
    "Sec-Fetch-Site": "cross-site",
  });
  assert.match(
    docker(["exec", web, "cat", "/tmp/workshop.conf"]).stdout,
    /location = \/api\/workbench\/v1\/job\/text-create \{[\s\S]*?proxy_read_timeout 480s;/u,
  );
  const fixture = await (
    await request(base + "runtime-config.js", 200, {}, "GET")
  ).text();
  assert(
    fixture.includes("fixtureMode: true") &&
      fixture.includes("promptCheckTimeoutSeconds: 510") &&
      fixture.includes("imageCadSegmentProcessingSeconds: 180") &&
      fixture.includes("imageCadPropagateProcessingSeconds: 240") &&
      fixture.includes("imageCadInteractiveRetryBaseSeconds: 15"),
  );
  assert.match(
    docker(["exec", web, "cat", "/tmp/workshop.conf"]).stdout,
    /location ~ \^\/api\/image2cad\/v1\/[\s\S]*?proxy_read_timeout 275s;/u,
  );
  stop(web);
  for (const values of [
    { WORKSHOP_FIXTURE_MODE: "1" },
    {
      WORKSHOP_FIXTURE_MODE: "1",
      WORKSHOP_ENV: "development",
      IMAGE_CAD_BROWSER_API_KEY: "test-browser",
      WORKSHOP_API_ORIGIN: "http://external:8000",
      WORKSHOP_IMAGE_ORIGIN: "http://image-fixture:8080",
    },
    { IMAGE_CAD_BROWSER_API_KEY: "test-browser" },
    { WORKSHOP_PROMPT_CHECK_GATEWAY_TIMEOUT_SECONDS: "100" },
    { IMAGE_CAD_SEGMENT_TIMEOUT_SECONDS: "0" },
    { IMAGE_CAD_PROPAGATE_TIMEOUT_SECONDS: "901" },
    { IMAGE_CAD_INTERACTIVE_RETRY_BASE_SECONDS: "31" },
  ]) {
    assert.notEqual(
      docker(
        [
          "run",
          "--rm",
          "--network",
          "none",
          ...env({ IMAGE_CAD_BROWSER_API_KEY: publicKey, ...values }),
          image,
        ],
        true,
      ).status,
      0,
    );
  }
  console.log(
    "PASS static-only Web, exact 37 C + 6 A synthetic fixture, private routes denied, headers/timeout and SPA " +
      base,
  );
} finally {
  stop(web);
  stop(api);
  stop(producer);
  docker(["network", "rm", network], true);
}
