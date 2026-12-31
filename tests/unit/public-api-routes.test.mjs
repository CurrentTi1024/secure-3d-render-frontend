import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import {
  imageBase,
  imageRoutes,
  platformBase,
  platformRoutes,
  publicRoutePattern,
} from "../../src/shared/public-api-routes.ts";
test("public local fixture allowlist rejects private and retired prefixes", () => {
  const image = new RegExp(publicRoutePattern(imageBase, imageRoutes));
  const app = new RegExp(publicRoutePattern(platformBase, platformRoutes));
  assert.equal(imageRoutes.length, 5);
  assert.equal(platformRoutes.length, 40);
  assert(app.test(platformBase + "library/display-prepare"));
  for (const name of imageRoutes) {
    assert(image.test(imageBase + name));
    assert(!app.test(imageBase + name));
    assert(!app.test(platformBase + name));
  }
  for (const name of platformRoutes) {
    assert(app.test(platformBase + name));
    assert(!image.test(platformBase + name));
    assert(!image.test(imageBase + name));
  }
  for (const role of ["role/list", "role/create", "role/delete"])
    assert(app.test(platformBase + role));
  for (const path of [
    platformBase + "editor/surface-cut-cancel",
    platformBase + "team/create",
    platformBase + "team/update",
    platformBase + "team/delete",
    platformBase + "internal/job-callback",
    platformBase + "job/callback",
    platformBase + "system/ready",
    imageBase + "reconstruction/execute",
    imageBase + "video/close",
    imageBase + "video/masks",
    "/api/text2cad/v1/generation/prompt-check",
    "/api/render/v1/render/preview-views",
    "/api/v1/job/create",
    "/api/robotic-3d-workbench/v1/job/list",
    "/api/v1/image/segment",
    platformBase + "job/create/",
    platformBase + "job/create?x=1",
  ])
    assert(!app.test(path) && !image.test(path), path);
  const fixture = readFileSync(
    new URL("../../deploy/workshop-fixture.conf.template", import.meta.url),
    "utf8",
  );
  assert(fixture.includes("location ~ ^" + imageBase + "(?:@IMAGE_ROUTES@)$"));
  assert(
    fixture.includes("location ~ ^" + platformBase + "(?:@PLATFORM_ROUTES@)$"),
  );
  assert.match(fixture, /location \/api\/ \{ return 404; \}/);
});
test("official Web serves static files and denies all API", () => {
  const template = readFileSync(
    new URL("../../deploy/workshop.conf.template", import.meta.url),
    "utf8",
  );
  assert.match(template, /location \^~ \/api\/ \{ return 404; \}/);
  assert.match(template, /location = \/api \{ return 404; \}/);
  assert.match(template, /location = \/health \{ return 404; \}/);
  assert.match(template, /location \^~ \/health\/ \{ return 404; \}/);
  assert.match(template, /location = \/__workshop_health \{/);
  assert.doesNotMatch(
    template,
    /proxy_pass|WORKSHOP_API_ORIGIN|WORKSHOP_IMAGE_ORIGIN/,
  );
  const startup = readFileSync(
    new URL("../../deploy/start-workshop.sh", import.meta.url),
    "utf8",
  );
  for (const guard of [
    "Fixture mode requires WORKSHOP_ENV=development",
    "Fixture mode requires the isolated API service",
    "Fixture mode requires the isolated image-fixture service",
  ])
    assert(startup.includes(guard));
});
