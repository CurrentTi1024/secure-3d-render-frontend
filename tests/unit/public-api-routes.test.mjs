import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import {
  imageRoutes,
  platformRoutes,
  publicRoutePattern,
} from "../../src/shared/public-api-routes.ts";

test("public gateway allowlist excludes callbacks, producer execution and private render/readiness", () => {
  const image = new RegExp(publicRoutePattern(imageRoutes));
  const app = new RegExp(publicRoutePattern(platformRoutes));
  assert.equal(imageRoutes.length, 6);
  assert.equal(platformRoutes.length, 29);
  for (const name of imageRoutes) {
    assert(image.test("/api/v1/" + name));
    assert(!app.test("/api/v1/" + name));
  }
  for (const name of platformRoutes) {
    assert(app.test("/api/v1/" + name));
    assert(!image.test("/api/v1/" + name));
  }
  for (const path of [
    "/api/v1/job/callback",
    "/api/v1/system/ready",
    "/api/v1/reconstruction/execute",
    "/api/v1/generation/prompt-check",
    "/api/v1/render/preview-views",
    "/api/v1/job/create/",
    "/api/v1/job/create?x=1",
  ])
    assert(!app.test(path) && !image.test(path), path);
  const template = readFileSync(
    new URL("../../deploy/workshop.conf.template", import.meta.url),
    "utf8",
  );
  assert.match(template, /location ~ \^\/api\/v1\/\(\?:@IMAGE_ROUTES@\)\$/);
  assert.match(template, /location ~ \^\/api\/v1\/\(\?:@PLATFORM_ROUTES@\)\$/);
  assert.match(template, /location \/api\/ \{ return 404; \}/);
});
