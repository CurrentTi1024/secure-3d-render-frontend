import assert from "node:assert/strict";
import test from "node:test";
import {
  recommended,
  startMount,
  chooseTarget,
  validDraft,
  validPose,
  mountScene,
} from "../../src/features/editor/mount-model.ts";
import {
  newSceneHistory,
  sceneHistoryReducer,
} from "../../src/features/editor/scene-history.ts";
const arm = {
  id: "arm",
  name: "Arm",
  locations: ["base", "flange", "tool0"],
  mountPoints: [{ linkId: "flange", kind: "flange" }],
};
const dual = {
  id: "dual",
  name: "Dual",
  locations: ["base", "left", "right"],
  mountPoints: [
    { linkId: "left", kind: "left_flange" },
    { linkId: "right", kind: "right_flange" },
  ],
};
test("single verified target and flange preselect without exposing all links", () => {
  const d = startMount("tool", [arm]);
  assert.equal(d.parentId, "arm");
  assert.equal(d.linkId, "flange");
  assert(validDraft(d, [arm]));
  assert.deepEqual(d.positionMm, [0, 0, 0]);
  assert.deepEqual(d.rotationDeg, [0, 0, 0]);
});
test("ambiguous and legacy links never guess last joint or an unverified mount", () => {
  const unknown = { id: "old", name: "Old", locations: ["base", "tool0"] };
  assert.equal(startMount("tool", [unknown]).linkId, "");
  assert.equal(startMount("tool", [dual]).linkId, "");
  assert.equal(startMount("tool", [dual, arm]).parentId, "");
  assert.equal(
    chooseTarget(startMount("tool", [dual, arm]), arm).linkId,
    "flange",
  );
  assert.equal(
    recommended({
      ...arm,
      mountPoints: [{ linkId: "missing", kind: "flange" }],
    }).length,
    0,
  );
});
test("preview is immutable and a single confirm is one reversible history operation", () => {
  const old = [
    {
      id: "tool",
      parentId: null,
      linkId: null,
      positionMm: [200, 0, 0],
      rotationDeg: [0, 0, 10],
      joints: { grip: 1 },
    },
    {
      id: "arm",
      parentId: null,
      linkId: null,
      positionMm: [12, 0, 0],
      rotationDeg: [10, 0, 0],
    },
  ];
  const d = startMount("tool", [arm]);
  const candidate = mountScene(old, d);
  assert.equal(old[0].parentId, null);
  assert.equal(candidate[0].linkId, "flange");
  assert.equal(old[1], candidate[1]);
  let state = newSceneHistory(old);
  assert.equal(state.past.length, 0);
  state = sceneHistoryReducer(state, { type: "edit", update: () => candidate });
  assert.equal(state.past.length, 1);
  assert.deepEqual(sceneHistoryReducer(state, { type: "undo" }).present, old);
  assert.deepEqual(candidate[0].joints, { grip: 1 });
});
test("manual and existing arbitrary link attachments remain available", () => {
  const old = {
    ...startMount("tool", [arm]),
    linkId: "base",
    positionMm: [1, 2, 3],
  };
  assert.deepEqual(startMount("tool", [arm], old), old);
  assert(validDraft(old, [arm]));
  assert(!validDraft({ ...old, linkId: "unavailable" }, [arm]));
  assert(!validPose({ ...old, positionMm: [Number.NaN, 0, 0] }));
});
