import assert from "node:assert/strict";
import test from "node:test";
import {
  hasRequiredFields,
  trackingReason,
} from "../../src/features/generation/provider-response.ts";

test("provider responses permit additive metadata while keeping mandatory fields", () => {
  assert.equal(
    hasRequiredFields({ width: 640, height: 480, providerVersion: 3 }, [
      "width",
      "height",
    ]),
    true,
  );
  assert.equal(
    hasRequiredFields({ width: 640, extra: 480 }, ["width", "height"]),
    false,
  );
  assert.equal(
    hasRequiredFields(Object.create({ width: 640 }), ["width"]),
    false,
  );
  assert.equal(hasRequiredFields([], ["length"]), false);
});

test("incomplete propagation accepts future reason codes without mistaking them for another UI issue", () => {
  assert.equal(
    trackingReason("NEW_PROVIDER_REASON", 15),
    "VIDEO_TRACKING_INCOMPLETE",
  );
  assert.equal(
    trackingReason("MODEL_NAME_INVALID", 15),
    "VIDEO_TRACKING_INCOMPLETE",
  );
  assert.equal(trackingReason("TRACKING_LOST", 15), "TRACKING_LOST");
  assert.equal(trackingReason("INSUFFICIENT_VALID_FRAMES", 16), undefined);
  assert.equal(
    trackingReason("INSUFFICIENT_VALID_FRAMES", 15),
    "INSUFFICIENT_VALID_FRAMES",
  );
  for (const missing of ["", "  ", null, 17, false]) {
    assert.equal(trackingReason(missing, 15), undefined);
  }
});
