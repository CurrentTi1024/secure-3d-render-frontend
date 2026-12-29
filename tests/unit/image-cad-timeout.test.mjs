import assert from "node:assert/strict";
import test from "node:test";
import {
  imageCadInteractiveTimeoutMs,
  resolveImageProcessingSeconds,
} from "../../src/shared/image-cad-timeout.ts";

test("Image2CAD processing defaults and bounded transport headroom", () => {
  assert.equal(resolveImageProcessingSeconds(undefined), 120);
  assert.equal(resolveImageProcessingSeconds(""), 120);
  assert.equal(resolveImageProcessingSeconds("240"), 240);
  assert.equal(imageCadInteractiveTimeoutMs("segment"), 165000);
  assert.equal(imageCadInteractiveTimeoutMs("propagate"), 165000);
  for (const bad of [0, -1, 901, "1.5", "0120", "bad", true, {}])
    assert.throws(() => resolveImageProcessingSeconds(bad));
});
