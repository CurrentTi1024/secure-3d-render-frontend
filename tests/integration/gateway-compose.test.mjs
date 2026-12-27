import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import net from "node:net";

const image = process.env.WORKSHOP_WEB_IMAGE ?? "workshop-web:v24-test";
const upstreamImage =
  process.env.WORKSHOP_GATEWAY_TEST_PYTHON ?? "python:3.12-slim-bookworm";
const base = process.env.WORKSHOP_TEST_BASE_PATH ?? "/";
const prefix = "workshop-gate-" + randomBytes(5).toString("hex");
const upstream = prefix + "-up";
const web = prefix + "-web";
const secret = randomBytes(48).toString("base64url");
const browserKey = randomBytes(48).toString("base64url");
const server = net.createServer();
await new Promise((resolve, reject) => {
  server.once("error", reject);
  server.listen(0, "127.0.0.1", resolve);
});
const port = server.address().port;
await new Promise((resolve) => server.close(resolve));
const origin = "http://127.0.0.1:" + port;
const echo = `
import json, os
from http.server import BaseHTTPRequestHandler, HTTPServer
class Echo(BaseHTTPRequestHandler):
    def do_POST(self):
        self.rfile.read(int(self.headers.get("Content-Length",0)))
        names=["Authorization","Cookie","X-Workspace-Id","X-Expected-Workspace-Id","X-Workshop","X-Workshop-Gateway-Key","Forwarded","X-Forwarded-For","Origin"]
        keys=self.headers.get_all("X-API-Key", [])
        valid=keys==[os.environ["TEST_BROWSER_KEY"]]
        dev=keys==["test-browser"]
        a_route=self.path.startswith("/api/v1/image/") or self.path.startswith("/api/v1/video/")
        body=json.dumps({"path":self.path,"headers":{name:bool(self.headers.get(name)) for name in names},"keyCount":len(keys),"validBrowserKey":valid,"developmentKey":dev,"providerSource":bool(self.headers.get("X-Provider-Source"))}).encode()
        self.send_response(200 if not a_route or valid or dev else 401)
        self.send_header("Content-Type","application/json")
        self.send_header("Content-Length",str(len(body)))
        self.end_headers()
        self.wfile.write(body)
    def log_message(self,*args): pass
HTTPServer(("0.0.0.0",8080),Echo).serve_forever()
`;
function docker(...args) {
  const result = spawnSync("docker", args, {
    encoding: "utf8",
    timeout: 30_000,
  });
  if (result.status !== 0)
    throw new Error(
      "Docker command failed (" +
        args[0] +
        "): " +
        (result.stderr || result.error || ""),
    );
  return result.stdout.trim();
}
function cleanup(...args) {
  spawnSync("docker", args, { encoding: "utf8", timeout: 30_000 });
}
async function webStart(key, config = {}) {
  docker(
    "run",
    "--pull",
    "never",
    "-d",
    "--rm",
    "--name",
    web,
    "--network",
    prefix,
    "--read-only",
    "--tmpfs",
    "/tmp:rw,nosuid,nodev,size=64m",
    "-p",
    "127.0.0.1:" + port + ":8080",
    "-e",
    "WORKSHOP_API_ORIGIN=http://echo:8080",
    "-e",
    "WORKSHOP_IMAGE_ORIGIN=http://echo:8080",
    "-e",
    "WORKSHOP_PUBLIC_ORIGIN=" + origin,
    "-e",
    "WORKSHOP_FIXTURE_MODE=0",
    "-e",
    "WORKSHOP_ENV=production",
    "-e",
    "IMAGE_CAD_BROWSER_API_KEY=" + browserKey,
    "-e",
    "WORKSHOP_GATEWAY_SHARED_SECRET=" + key,
    ...Object.entries(config).flatMap(([name, value]) => [
      "-e",
      `${name}=${value}`,
    ]),
    image,
  );
  for (let i = 0; i < 60; i++) {
    try {
      if (
        (
          await fetch(origin + "/__workshop_health", {
            signal: AbortSignal.timeout(1000),
          })
        ).status === 204
      )
        return;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error("Gateway did not become healthy");
}
async function request(path, status, headers = {}, method = "POST") {
  const response = await fetch(origin + path, {
    method,
    headers: {
      ...headers,
      ...(method === "POST" ? { "Content-Type": "application/json" } : {}),
    },
    ...(method === "POST" ? { body: "{}" } : {}),
    signal: AbortSignal.timeout(10_000),
  });
  assert.equal(response.status, status, method + " " + path);
  return response;
}
let networkCreated = false;
try {
  docker("network", "create", prefix);
  networkCreated = true;
  docker(
    "run",
    "--pull",
    "never",
    "-d",
    "--rm",
    "--name",
    upstream,
    "--network",
    prefix,
    "--network-alias",
    "echo",
    "-e",
    "TEST_BROWSER_KEY=" + browserKey,
    upstreamImage,
    "python",
    "-c",
    echo,
  );
  // Container running is not HTTP readiness. CI can start nginx faster than the
  // Python echo server binds its port, producing a spurious first upstream 502.
  let upstreamReady = false;
  for (let i = 0; i < 60; i++) {
    const check = spawnSync(
      "docker",
      [
        "exec",
        upstream,
        "python",
        "-c",
        "import urllib.request as u; r=u.Request('http://127.0.0.1:8080/api/v1/job/list',data=b'{}',method='POST'); assert u.urlopen(r,timeout=1).status==200",
      ],
      { encoding: "utf8", timeout: 3000 },
    );
    if (check.status === 0) {
      upstreamReady = true;
      break;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  assert(upstreamReady, "Independent echo upstream did not become HTTP-ready");
  await webStart("");
  await request("/api/v1/image/segment", 403);
  await request("/api/v1/job/list", 200);
  docker("stop", web);
  await webStart(secret);
  const key = { "X-Workshop-Gateway-Key": secret };
  await request("/api/v1/image/segment", 403, { "X-API-Key": browserKey });
  await request("/api/v1/image/segment", 401, key);
  await request("/api/v1/image/segment", 401, { ...key, "X-API-Key": "wrong" });
  await request("/api/v1/image/segment", 403, {
    "X-Workshop-Gateway-Key": "invalid",
  });
  await request("/api/v1/image/segment", 403, {
    "X-Workshop-Gateway-Key":
      secret === secret.toUpperCase()
        ? secret.toLowerCase()
        : secret.toUpperCase(),
  });
  const imageResult = await (
    await request("/api/v1/image/segment", 200, {
      ...key,
      "X-API-Key": browserKey,
      "X-Provider-Source": "text",
      Authorization: "Bearer synthetic",
      Cookie: "session=fixture",
      Origin: origin,
      "X-Workspace-Id": "fixture",
      "X-Expected-Workspace-Id": "fixture",
      "X-Workshop": "fixture",
      Forwarded: "for=fixture",
    })
  ).json();
  assert.equal(imageResult.path, "/api/v1/image/segment");
  assert(
    imageResult.validBrowserKey &&
      imageResult.keyCount === 1 &&
      !imageResult.providerSource,
  );
  for (const path of [
    "/api/v1/video/upload",
    "/api/v1/video/segment",
    "/api/v1/video/propagate",
    "/api/v1/video/masks",
    "/api/v1/video/close",
  ]) {
    const videoResult = await (
      await request(path, 200, { ...key, "X-API-Key": browserKey })
    ).json();
    assert(videoResult.validBrowserKey && videoResult.keyCount === 1);
  }
  assert(
    Object.values(imageResult.headers).every((value) => value === false),
    "A leaked a credential or forwarded header",
  );
  const result = await (
    await request("/api/v1/access/context", 200, {
      ...key,
      Authorization: "Bearer synthetic",
      "X-Workspace-Id": "fixture",
      Origin: origin,
    })
  ).json();
  assert.equal(result.headers.Authorization, true);
  assert.equal(result.headers["X-Workspace-Id"], true);
  assert.equal(result.headers["X-Workshop-Gateway-Key"], false);
  assert.equal(result.keyCount, 0);
  assert.equal(result.providerSource, false);
  for (const path of [
    "/api/v1/job/callback",
    "/api/v1/generation/prompt-check",
    "/api/v1/render/preview-views",
    "/api/v1/system/ready",
    "/api/v1/image/segment/",
  ])
    await request(path, 404, key);
  await request("/api/v1/image/segment?x=1", 400, key);
  await request("/api/v1/image/segment", 403, {
    ...key,
    Origin: "https://invalid.example",
  });
  await request("/api/v1/image/segment", 403, {
    ...key,
    "Sec-Fetch-Site": "cross-site",
  });
  await request("/api/v1/image/segment", 405, key, "GET");
  const runtime = await (
    await request(base + "runtime-config.js", 200, {}, "GET")
  ).text();
  assert(runtime.includes("fixtureMode: false") && !runtime.includes(secret));
  assert(runtime.includes('imageCadBrowserApiKey: "' + browserKey + '"'));
  assert(runtime.includes("development: false"));
  assert(!runtime.includes("authMode"));
  assert(runtime.includes("promptCheckTimeoutSeconds: 390"));
  const defaultConf = docker("exec", web, "cat", "/tmp/workshop.conf");
  assert.match(
    defaultConf,
    /location = \/api\/v1\/job\/text-create \{[\s\S]*?proxy_read_timeout 360s;/u,
  );
  await request("/api/v1/job/text-create", 200, {
    Authorization: "Bearer synthetic",
  });
  await request("/api/v1/job/text-create?x=1", 400);
  await request("/api/v1/job/text-create/", 404);
  await request("/api/v1/job/text-create", 405, {}, "GET");
  const frozen = await fetch(origin + base + "workshop-demo.html?lang=zh-TW", {
    redirect: "manual",
  });
  assert.equal(frozen.status, 302);
  assert.equal(
    frozen.headers.get("location"),
    base + "workshop-live-demo.html?lang=zh-TW",
    "Proxy-relative Location must not expose internal port",
  );
  assert.equal(
    new URL(frozen.headers.get("location"), origin).pathname,
    base + "workshop-live-demo.html",
  );
  assert.equal(
    new URL(frozen.headers.get("location"), origin).searchParams.get("lang"),
    "zh-TW",
  );
  const liveDemo = await (
    await request(base + "workshop-live-demo.html", 200, {}, "GET")
  ).text();
  assert(
    liveDemo.includes('id="root"') && !liveDemo.includes("resultViewImages"),
  );
  const html = await (await request(base + "tasks", 200, {}, "GET")).text();
  assert(html.includes('id="root"'));
  await request(base + "assets/missing.js", 404, {}, "GET");
  if (base !== "/") await request("/tasks", 404, {}, "GET");
  docker("stop", web);
  await webStart(secret, {
    WORKSHOP_PROMPT_CHECK_TIMEOUT_SECONDS: "420",
  });
  const custom = await (
    await request(base + "runtime-config.js", 200, {}, "GET")
  ).text();
  assert(custom.includes("promptCheckTimeoutSeconds: 510"));
  assert(!custom.includes("authMode"));
  const customConf = docker("exec", web, "cat", "/tmp/workshop.conf");
  assert.match(
    customConf,
    /location = \/api\/v1\/job\/text-create \{[\s\S]*?proxy_read_timeout 480s;/u,
  );
  assert.equal(
    (customConf.match(/proxy_read_timeout 180s;/gu) ?? []).length,
    2,
  );
  docker("stop", web);
  const invalid = spawnSync(
    "docker",
    [
      "run",
      "--rm",
      "--network",
      "none",
      "-e",
      "WORKSHOP_PROMPT_CHECK_TIMEOUT_SECONDS=300",
      "-e",
      "WORKSHOP_PROMPT_CHECK_GATEWAY_TIMEOUT_SECONDS=100",
      image,
    ],
    { encoding: "utf8", timeout: 10_000 },
  );
  assert.notEqual(invalid.status, 0);
  assert.match(invalid.stderr, /Gateway timeout needs at least 30 seconds/u);
  const badConfig = (config) =>
    spawnSync(
      "docker",
      [
        "run",
        "--rm",
        "--network",
        "none",
        "-e",
        "WORKSHOP_API_ORIGIN=http://echo:8080",
        "-e",
        "WORKSHOP_IMAGE_ORIGIN=http://echo:8080",
        "-e",
        "WORKSHOP_PUBLIC_ORIGIN=" + origin,
        ...Object.entries(config).flatMap(([k, v]) => ["-e", k + "=" + v]),
        image,
      ],
      { encoding: "utf8", timeout: 10_000 },
    );
  for (const config of [
    {},
    { IMAGE_CAD_BROWSER_API_KEY: "test-browser" },
    { IMAGE_CAD_BROWSER_API_KEY: "bad;key" },
    { WORKSHOP_ENV: "dev", IMAGE_CAD_BROWSER_API_KEY: browserKey },
  ]) {
    const rejected = badConfig(config);
    assert.notEqual(rejected.status, 0);
    assert.match(
      rejected.stderr,
      /Invalid (?:IMAGE_CAD_BROWSER_API_KEY|WORKSHOP_ENV)/u,
    );
  }
  await webStart(secret, {
    WORKSHOP_ENV: "development",
    IMAGE_CAD_BROWSER_API_KEY: "test-browser",
  });
  const development = await (
    await request("/api/v1/image/segment", 200, {
      ...key,
      "X-API-Key": "test-browser",
    })
  ).json();
  assert(development.developmentKey && development.keyCount === 1);
  assert(
    (
      await (await request(base + "runtime-config.js", 200, {}, "GET")).text()
    ).includes('imageCadBrowserApiKey: "test-browser", development: true'),
  );
  await request("/api/v1/image/segment", 403, { "X-API-Key": "test-browser" });
  docker("stop", web);
  console.log(
    "PASS browser public X-API-Key: six A routes, no bearer/private source forwarding, C stripping, public runtime key, prod invalid config, dev test retains gateway gate",
  );
  console.log(
    "PASS Prompt Check runtime config: default 300/360/390, override 420/480/510, invalid ordering refused, other routes unchanged",
  );
  console.log(
    "PASS actual nginx: fail-closed missing gateway proof or wrong browser key, exact A/C split, private credential stripping, private denial, CORS/origin, GET, SPA base " +
      base,
  );
} finally {
  cleanup("stop", web);
  cleanup("stop", upstream);
  if (networkCreated) cleanup("network", "rm", prefix);
}
