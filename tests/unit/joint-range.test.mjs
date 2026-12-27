import assert from "node:assert/strict";
import test from "node:test";
import { normalizeJointSlider } from "../../src/features/editor/joint-range.ts";

test("vendor 2π limits survive actual Chromium range serialization", () => {
  const upper = 2 * Math.PI;
  assert.equal(normalizeJointSlider(6.28318530717959, -upper, upper), upper);
  assert.equal(normalizeJointSlider(-6.28318530717959, -upper, upper), -upper);
  assert.equal(normalizeJointSlider(0.5, -upper, upper), 0.5);
});
test("real overshoot, non-finite input and invalid bound are rejected", () => {
  assert.equal(
    normalizeJointSlider(6.2831853072, -2 * Math.PI, 2 * Math.PI),
    undefined,
  );
  assert.equal(normalizeJointSlider(-0.001, 0, 0.01), undefined);
  assert.equal(normalizeJointSlider(Infinity, -1, 1), undefined);
  assert.equal(normalizeJointSlider(NaN, -1, 1), undefined);
  assert.equal(normalizeJointSlider(0, Infinity, Infinity), undefined);
  assert.equal(normalizeJointSlider(0, 1, -1), undefined);
});

test("snaps native Chromium Home/End rounding just inside authored pi limits", () => {
  assert.equal(
    normalizeJointSlider(-3.14159265358979, -Math.PI, Math.PI),
    -Math.PI,
  );
  assert.equal(
    normalizeJointSlider(3.14159265358979, -Math.PI, Math.PI),
    Math.PI,
  );
  assert.equal(
    normalizeJointSlider(Math.PI - 1e-10, -Math.PI, Math.PI),
    Math.PI - 1e-10,
  );
  assert.equal(
    normalizeJointSlider(Math.PI + 1e-10, -Math.PI, Math.PI),
    undefined,
  );
});
