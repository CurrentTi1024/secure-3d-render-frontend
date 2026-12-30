import test from "node:test";
import assert from "node:assert/strict";
import {
  dragTarget,
  orbitDrag,
  rotatePart,
  isDrag,
  translate,
} from "../../src/features/editor/handles.ts";
test("left rotates, right translates, middle is ignored", () => {
  assert.equal(dragTarget(false, 0), "orbit");
  assert.equal(dragTarget(true, 0), "rotate");
  assert.equal(dragTarget(false, 2), "pan");
  assert.equal(dragTarget(true, 2), "move");
  assert.equal(dragTarget(true, 1), null);
  assert.equal(isDrag(2, 2), false);
  assert.equal(isDrag(4, 0), true);
});
test("pan and move both follow the pointer without modifying the initial coordinates", () => {
  const base = [15, 23, -10],
    delta = [5, -6, 2];
  assert.deepEqual(translate(base, delta, "pan"), [10, 29, -12]);
  assert.deepEqual(translate(base, delta, "move"), [20, 17, -8]);
  assert.deepEqual(base, [15, 23, -10]);
});
test("front horizontal and vertical drags use camera axes", () => {
  const rotate = (x, y, src = [0, 0, 0]) =>
    rotatePart(src, [1, 0, 0], [0, 1, 0], x, y);
  assert.deepEqual(rotate(100, 0), [0, 38, 0]);
  assert.equal(rotate(0, 100)[0], 38);
  assert.equal(rotate(100, 0, [0, 20, 0])[1], 58);
  assert.equal(rotate(100, 0, [0, 52, 0])[1], 90);
});
test("side and top views rotate around different world axes", () => {
  assert.equal(rotatePart([0, 0, 0], [0, 0, -1], [0, 1, 0], 0, 100)[2], -38);
  assert.equal(rotatePart([0, 0, 0], [1, 0, 0], [0, 0, -1], 100, 0)[2], -38);
});

test("camera orbit follows visible drag, inverse to viewing direction", () => {
  assert.deepEqual(orbitDrag(0, 0, 100, 0), { azimuth: -45, elevation: 0 });
  assert.deepEqual(orbitDrag(0, 0, -100, 0), { azimuth: 45, elevation: 0 });
  assert.equal(orbitDrag(0, 0, 0, 100).elevation, 45);
  assert.equal(orbitDrag(0, 0, 0, -100).elevation, -45);
  assert.equal(orbitDrag(-170, 0, 100, 0).azimuth, 145);
  assert.equal(orbitDrag(0, 80, 0, 100).elevation, 89);
});
