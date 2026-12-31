import assert from "node:assert/strict";
import test from "node:test";
import {
  canAddSceneInstances,
  sceneInstanceLimit,
} from "../../src/shared/scene-capacity.ts";
test("only the current valid positive integral server capacity governs additions", () => {
  for (const bad of [
    undefined,
    null,
    {},
    { maxSceneInstances: 0 },
    { maxSceneInstances: -1 },
    { maxSceneInstances: 1.5 },
    { maxSceneInstances: "48" },
    { maxSceneInstances: NaN },
    { maxSceneInstances: Infinity },
  ])
    assert.equal(sceneInstanceLimit(bad), undefined);
  assert.equal(sceneInstanceLimit({ maxSceneInstances: 24 }), 24);
  assert.equal(sceneInstanceLimit({ maxSceneInstances: 48 }), 48);
  assert.equal(sceneInstanceLimit({ maxSceneInstances: 60 }), 60);
  assert.equal(canAddSceneInstances(24, 24, 48), true);
  assert.equal(canAddSceneInstances(24, 25, 48), false);
  assert.equal(canAddSceneInstances(48, 1, 48), false);
  assert.equal(canAddSceneInstances(24, 1, 24), false);
  assert.equal(canAddSceneInstances(24, 1, undefined), false);
  assert.equal(canAddSceneInstances(24, 25, 60), true);
});
