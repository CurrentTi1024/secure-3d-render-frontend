import test from "node:test";
import assert from "node:assert/strict";
import {
  oldRoute,
  routeFor,
  routePath,
} from "../../src/shared/workshop-route.ts";

const parse = (url) => {
  const { pathname, searchParams } = new URL(url, "https://workshop.invalid");
  return routeFor(pathname, searchParams);
};
test("canonical pages round-trip including task, editor, and permissions entry", () => {
  for (const url of [
    "/",
    "/generate/image",
    "/generate/text?tool=tool",
    "/tasks",
    "/tasks/job-1",
    "/models",
    "/models?import=1",
    "/models/assemblies",
    "/library",
    "/library?tool=arm",
    "/library/upload",
    "/editor/new",
    "/editor/new?model=part-1",
    "/editor/models/part-1",
    "/editor/assemblies/assembly-1",
    "/registration",
    "/legacy",
  ]) {
    assert.equal(routePath(parse(url)), url);
  }
});
test("unknown routes and malformed IDs do not become network paths", () => {
  for (const url of [
    "/mr-typo",
    "/tasks/a%2Fb",
    "/tasks/a.b",
    "/tasks/a/b",
    "/editor/models/",
    "/editor/new?model=x%2Fy",
    "/editor/assemblies/b%5Ca",
    "/editor/models/%E6%B8%AC",
    "/tasks/" + "x".repeat(129),
  ]) {
    assert.deepEqual(parse(url), { kind: "not-found" }, url);
  }
});
test("legacy bookmarks preserve registration selection and language", () => {
  assert.equal(
    oldRoute(
      "/",
      new URLSearchParams(
        "view=registration&assemblyId=a&assemblyVersion=2&lang=en-US",
      ),
    ),
    "/registration?assemblyId=a&assemblyVersion=2&lang=en-US",
  );
  assert.equal(
    oldRoute("/", new URLSearchParams("tab=assembly&lang=zh-TW")),
    "/models/assemblies?lang=zh-TW",
  );
  assert.equal(oldRoute("/", new URLSearchParams("legacy")), "/legacy");
  assert.equal(
    oldRoute("/tasks", new URLSearchParams("view=registration")),
    undefined,
  );
});
