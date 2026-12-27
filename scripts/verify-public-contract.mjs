import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  imageBase,
  imageRoutes,
  platformBase,
  platformRoutes,
} from "../src/shared/public-api-routes.ts";
const directory = process.argv[2];
if (!directory) throw Error("Pass <api-repo>/docs/v2.4");
const read = (file) =>
  JSON.parse(readFileSync(path.join(directory, file), "utf8"));
const internal = read("Workshop_Platform_API_v2.4.openapi.json");
const c = new Set();
for (const [route, operation] of Object.entries(internal.paths)) {
  if (["/health", "/health/live", "/health/ready"].includes(route)) {
    assert(
      operation.get && !operation.post,
      "Infrastructure GET only: " + route,
    );
    continue;
  }
  assert(operation.post, "Unexpected non-POST business route: " + route);
  assert(
    route.startsWith(platformBase),
    "Non-Workbench path in internal schema: " + route,
  );
  const suffix = route.slice(platformBase.length);
  if (!["internal/job-callback", "system/ready"].includes(suffix))
    c.add(suffix);
}
const a = new Set();
for (const [route, operation] of Object.entries(
  read("Image2CAD_API_v2.4.openapi.json").paths,
)) {
  if (!route.startsWith(imageBase)) continue; // frozen provider docs also include illustrative Workbench callback examples
  assert(operation.post, "Unexpected Image2CAD non-POST: " + route);
  const suffix = route.slice(imageBase.length);
  if (!suffix.startsWith("reconstruction/")) a.add(suffix);
}
assert.deepEqual([...imageRoutes].sort(), [...a].sort(), "A route mismatch");
assert.deepEqual([...platformRoutes].sort(), [...c].sort(), "C route mismatch");
console.log(
  "PASS separate canonical internal and frozen Image2CAD route inventories: " +
    a.size +
    " A + " +
    c.size +
    " C",
);
