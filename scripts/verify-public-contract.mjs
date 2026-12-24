import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  imageRoutes,
  platformRoutes,
} from "../src/shared/public-api-routes.ts";
const directory = process.argv[2];
if (!directory)
  throw new Error(
    "Usage: node --experimental-strip-types scripts/verify-public-contract.mjs <api-repo>/docs/v2.4",
  );
const contracts = [
  "Image2CAD_API_v2.4.openapi.json",
  "Text2CAD_API_v2.4.openapi.json",
  "Render_Service_API_v2.4.openapi.json",
  "Workshop_Platform_API_v2.4.openapi.json",
  "Surface_Cut_API.openapi.json",
];
const privateRoute = (route) =>
  /^\/api\/v1\/(?:render|generation|reconstruction)\//.test(route) ||
  ["/api/v1/job/callback", "/api/v1/system/ready", "/health"].includes(route);
const allBrowser = new Set();
for (const file of contracts) {
  const doc = JSON.parse(readFileSync(path.join(directory, file), "utf8"));
  for (const [route, operation] of Object.entries(doc.paths)) {
    if (!operation.post || privateRoute(route)) continue;
    assert(route.startsWith("/api/v1/"), "Unexpected public prefix: " + route);
    allBrowser.add(route.slice("/api/v1/".length));
  }
}
const expectedImage = [...allBrowser].filter((route) =>
  /^(image|video)\//.test(route),
);
const expectedPlatform = [...allBrowser].filter(
  (route) => !/^(image|video)\//.test(route),
);
assert.deepEqual(
  [...imageRoutes].sort(),
  expectedImage.sort(),
  "A contract/gateway mismatch",
);
assert.deepEqual(
  [...platformRoutes].sort(),
  expectedPlatform.sort(),
  "C contract/gateway mismatch",
);
console.log(
  "PASS cross-repo V2.4 public route union: " +
    imageRoutes.length +
    " A + " +
    platformRoutes.length +
    " C",
);
