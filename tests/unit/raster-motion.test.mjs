import assert from "node:assert/strict";
import test from "node:test";
import {
  rasterAlphaBounds,
  rasterMotionTransform,
} from "../../src/features/editor/raster-motion.ts";

const bounds = { left: 20, top: 10, right: 80, bottom: 60 };
const center = [50, 35];
function project(m, point) {
  return [
    m[0] * point[0] + m[2] * point[1] + m[4],
    m[1] * point[0] + m[3] * point[1] + m[5],
  ];
}

test("motion raster translation honors CSS-to-native image scale and does not move the wrong direction", () => {
  const transform = rasterMotionTransform(
    {
      target: "camera",
      operation: "move",
      offset: [12, -8],
      cssHeight: 50,
    },
    bounds,
    100,
    100,
  );
  assert.deepEqual(transform, [1, 0, 0, 1, 24, -16]);
});

test("raster turn gives signed transient feedback without collapsing at 90 degrees", () => {
  function turn(dx, dy) {
    return rasterMotionTransform(
      {
        target: "object",
        operation: "rotate",
        offset: [dx, dy],
        cssHeight: 100,
      },
      bounds,
      100,
      100,
    );
  }
  assert(project(turn(40, 0), center)[0] > center[0]);
  assert(project(turn(-40, 0), center)[0] < center[0]);
  assert(project(turn(0, 40), center)[1] > center[1]);
  assert(project(turn(0, -40), center)[1] < center[1]);
  const matrix = turn(90 / 0.38, 0);
  assert(matrix[0] > 0 && matrix[3] > 0);
  assert.notDeepEqual(turn(20, 0), turn(40, 0));
});

test("alpha bounds only use visible pixels, with empty transparent fallback", () => {
  const a = new Uint8ClampedArray(4 * 5 * 6);
  a[(2 * 5 + 1) * 4 + 3] = 1;
  a[(4 * 5 + 3) * 4 + 3] = 255;
  assert.deepEqual(rasterAlphaBounds(a, 5, 6), {
    left: 1,
    top: 2,
    right: 4,
    bottom: 5,
  });
  a.fill(0);
  assert.deepEqual(rasterAlphaBounds(a, 5, 6), {
    left: 0,
    top: 0,
    right: 5,
    bottom: 6,
  });
});
