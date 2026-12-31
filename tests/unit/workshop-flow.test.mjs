import assert from "node:assert/strict";
import test from "node:test";
import {
  copyInstances,
  draftFromModels,
  mergeSources,
  orthographicViews,
} from "../../src/shared/workshop-flow.ts";

const node = (id, name, parentId = "") => ({
  id,
  name,
  parentId,
  assetId: id,
  assetVersion: 1,
  positionMm: [0, 0, 0],
  rotationDeg: [0, 0, 0],
  linkId: "",
  joints: {},
});
const asDraft = (revision, instances, sources = []) => ({
  revision,
  scene: { schemaVersion: 1, instances },
  sources,
});

test("all six unique orthographic views only", () => {
  assert.deepEqual(
    orthographicViews.map(([id]) => id),
    ["front", "back", "left", "right", "top", "bottom"],
  );
});

test("repeated assemblies get unique ids and names while remapping internal relationships", () => {
  const old = node("old", "Robot");
  const parts = [node("r", "Robot"), node("g", "Tool", "r")];
  let n = 0;
  const clone = copyInstances(parts, [old], () => "new" + ++n);
  assert.deepEqual(
    clone.map(({ id, name, parentId }) => [id, name, parentId]),
    [
      ["new1", "Robot 2", ""],
      ["new2", "Tool", "new1"],
    ],
  );
  assert.equal(parts[1].parentId, "r");
  assert.throws(
    () => copyInstances([node("g", "Tool", "missing")], []),
    /失效/,
  );
});

test("duplicate prepared source uses one request and many instances", async () => {
  const calls = [];
  const next = await draftFromModels(
    async (url) => {
      calls.push(url);
      return asDraft(4, [node("r", "Robot")], [{ id: "same id", version: 1 }]);
    },
    [{ id: "same id" }, { id: "same id" }],
    48,
  );
  assert.deepEqual(calls, ["drafts/same%20id"]);
  assert.deepEqual(
    next.scene.instances.map((i) => i.name),
    ["Robot", "Robot 2"],
  );
  assert.equal(next.sources.length, 1);
  assert.equal(
    mergeSources(next.sources, [{ id: "same id", version: 2 }]).length,
    2,
  );
});

test("revision mismatch and expanded capacity do not produce a partial draft", async () => {
  await assert.rejects(
    draftFromModels(
      async (url) => asDraft(url.endsWith("a") ? 1 : 2, [node("r", "Robot")]),
      [{ id: "a" }, { id: "b" }],
      48,
    ),
    /專案已更新/,
  );
  const batch = Array.from({ length: 13 }, (_, index) =>
    node("i" + index, "Robot " + index),
  );
  await assert.rejects(
    draftFromModels(
      async () => asDraft(2, batch),
      [{ id: "a" }, { id: "a" }],
      24,
    ),
    /超過場景物件上限/,
  );
});
