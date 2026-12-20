import assert from "node:assert/strict";
import test from "node:test";
import {
  fromMillimetres,
  toMillimetres,
  replaceDimension,
  isLengthUnit,
} from "../../src/features/editor/length-units.ts";
test("metric and imperial length conversions", () => {
  assert.equal(toMillimetres(1, "in"), 25.4);
  assert.equal(toMillimetres(1, "ft"), 304.8);
  assert.equal(toMillimetres(1, "yd"), 914.4);
  assert.equal(toMillimetres(1000, "µm"), 1);
  assert.equal(toMillimetres(1000, "mil"), 25.4);
  assert.equal(fromMillimetres(1000, "m"), 1);
  assert.ok(!isLengthUnit("inch"));
});
test("only the edited axis is converted; linked resizing uses canonical millimetres", () => {
  const mm = [25.4, 12.34567891234, 100];
  assert.deepEqual(replaceDimension(mm, 0, 2, "in", false), [50.8, mm[1], 100]);
  assert.deepEqual(replaceDimension(mm, 0, 2, "in", true), [
    50.8,
    mm[1] * 2,
    200,
  ]);
  assert.deepEqual(mm, [25.4, 12.34567891234, 100]);
});
