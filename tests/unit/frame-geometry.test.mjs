import assert from "node:assert/strict";
import test from "node:test";
import {
  containedRasterRect,
  normalizedRasterPoint,
} from "../../src/features/editor/frame-geometry.ts";
test("letterbox and DPR do not distort normalized precision coordinates", () => {
  const box = { left: 100, top: 50, width: 500, height: 500 };
  const rect = containedRasterRect(box, 1000, 700);
  assert.deepEqual(rect, { left: 100, top: 125, width: 500, height: 350 });
  assert.deepEqual(normalizedRasterPoint(rect, 350, 300), [0.5, 0.5]);
  assert.deepEqual(normalizedRasterPoint(rect, 600, 475), [1, 1]);
  assert.deepEqual(normalizedRasterPoint(rect, 100, 125), [0, 0]);
  assert.equal(normalizedRasterPoint(rect, 350, 124), undefined);
  assert.equal(normalizedRasterPoint(rect, 601, 300), undefined);
  assert.equal(normalizedRasterPoint(rect, NaN, 300), undefined);
});
test("pillarboxes and invalid dimensions are rejected", () => {
  const rect = containedRasterRect(
    { left: 0, top: 0, width: 800, height: 350 },
    1000,
    700,
  );
  assert.deepEqual(rect, { left: 150, top: 0, width: 500, height: 350 });
  assert.equal(normalizedRasterPoint(rect, 149, 175), undefined);
  assert.equal(
    containedRasterRect({ left: 0, top: 0, width: 0, height: 350 }, 1000, 700),
    undefined,
  );
  assert.equal(
    normalizedRasterPoint({ left: 0, top: 0, width: 0, height: 350 }, 0, 10),
    undefined,
  );
});
