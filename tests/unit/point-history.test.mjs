import { test } from "node:test";
import assert from "node:assert/strict";
import {
  pointHistory,
  editPoints,
  undoPoints,
  redoPoints,
  erasePoint,
} from "../../src/features/generation/point-history.ts";

const a = { x: 0.1, y: 0.1, positive: true };
const b = { x: 0.5, y: 0.7, positive: false };
test("independent reversible point history and no-op erase", () => {
  const first = editPoints(pointHistory(), [a]);
  const second = editPoints(first, [a, b]);
  assert.deepEqual(undoPoints(second).points, [a]);
  assert.deepEqual(redoPoints(undoPoints(second)).points, [a, b]);
  assert.deepEqual(editPoints(undoPoints(second), []).future, []);
  assert.equal(first.points.length, 1);
  assert.deepEqual(erasePoint([a, b], 0.51, 0.71, 500, 325), [a]);
  assert.deepEqual(erasePoint([a, b], 0.51, 0.71, 180, 325), [a]);
  const pts = [a, b];
  assert.equal(erasePoint(pts, 0.9, 0.9, 500, 325), pts);
});
test("local annotation can exceed existing provider count and be undone", () => {
  let history = pointHistory();
  for (let i = 0; i < 70; i++)
    history = editPoints(history, [...history.points, a]);
  assert.equal(history.points.length, 70);
  for (let i = 0; i < 7; i++) history = undoPoints(history);
  assert.equal(history.points.length, 63);
});
