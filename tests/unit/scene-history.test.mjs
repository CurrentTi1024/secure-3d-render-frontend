import assert from "node:assert/strict";
import test from "node:test";
import {
  newSceneHistory,
  sceneHistoryReducer,
  SCENE_HISTORY_LIMIT,
} from "../../src/features/editor/scene-history.ts";
const edit = (state, update, group) =>
  sceneHistoryReducer(state, { type: "edit", update, group });
const undo = (state) => sceneHistoryReducer(state, { type: "undo" });
const redo = (state) => sceneHistoryReducer(state, { type: "redo" });
const original = {
  id: "native",
  position: [0, 0, 0],
  joints: { hinge: 0 },
  pin: { assemblyId: "old", instanceId: "original" },
  parentId: null,
};
test("undo and redo preserve immutable original pin and scene data; new edit abandons redo", () => {
  let history = newSceneHistory([original]);
  history = edit(history, (rows) =>
    rows.map((row) => ({ ...row, position: [3, 0, 0] })),
  );
  history = edit(history, (rows) =>
    rows.map((row) => ({ ...row, joints: { hinge: 0.5 } })),
  );
  assert.deepEqual(undo(history).present[0].joints, { hinge: 0 });
  const initial = undo(undo(history));
  assert.deepEqual(initial.present, [original]);
  assert.deepEqual(redo(redo(initial)).present, history.present);
  assert.deepEqual(original.position, [0, 0, 0]);
  const branch = edit(undo(history), (rows) => rows.filter(() => false));
  assert.equal(branch.future.length, 0);
  assert.deepEqual(undo(branch).present[0].pin, original.pin);
});
test("one numeric focus gesture coalesces changes, semantic no-op and cancellation do not pollute history", () => {
  let history = newSceneHistory([original]);
  const set = (state, n, group) =>
    edit(
      state,
      (rows) => rows.map((row) => ({ ...row, position: [n, 0, 0] })),
      group,
    );
  history = set(history, 1, "a");
  history = set(history, 10, "a");
  history = set(history, 100, "a");
  assert.equal(history.past.length, 1);
  assert.equal(undo(history).present[0].position[0], 0);
  assert.equal(redo(undo(history)).present[0].position[0], 100);
  history = set(history, 0, "a");
  assert.equal(history.past.length, 0);
  assert.equal(set(history, 0, "b"), history);
  history = set(history, 20, "b");
  history = set(history, 30, "c");
  assert.equal(history.past.length, 2);
});
test("history is bounded and reset never retains prior assembly edits", () => {
  let history = newSceneHistory([{ v: 0 }]);
  for (let i = 1; i < 100; i++) history = edit(history, () => [{ v: i }]);
  assert.equal(history.past.length, SCENE_HISTORY_LIMIT);
  for (let i = 0; i < SCENE_HISTORY_LIMIT + 5; i++) history = undo(history);
  assert.equal(history.present[0].v, 99 - SCENE_HISTORY_LIMIT);
  assert.equal(history.future.length, SCENE_HISTORY_LIMIT);
  history = sceneHistoryReducer(history, { type: "reset", rows: [{ v: 7 }] });
  assert.equal(history.past.length, 0);
  assert.equal(history.future.length, 0);
  assert.equal(undo(history), history);
  assert.equal(redo(history), history);
});

import { english } from "../../src/i18n/en-US.ts";
import { extendedWest } from "../../src/i18n/extended-west.ts";
import { extendedAsia } from "../../src/i18n/extended-asia.ts";
test("undo/redo accessible labels exist in all 17 translated locale packs", () => {
  const packs = { "en-US": english, ...extendedWest, ...extendedAsia };
  assert.equal(Object.keys(packs).length, 17);
  for (const [locale, p] of Object.entries(packs)) {
    for (const key of ["復原", "重做"]) {
      assert(p[key]?.trim(), locale + ":" + key);
      assert.notEqual(p[key], key, locale + ":" + key);
    }
  }
});
