import assert from "node:assert/strict";
import test from "node:test";
import {
  multiImageLimits,
  multiImageIssue,
  multiPixelLimit,
  MAX_IMAGE_BYTES,
  MAX_MULTI_IMAGE_BYTES,
} from "../../src/features/generation/multi-image.ts";
const enabled = {
  multiImageGeneration: true,
  multiImageMaxImages: 8,
  multiImageMaxBytes: MAX_MULTI_IMAGE_BYTES,
};
test("Multi-image capability fails closed without exact backend grant and valid negotiated bounds", () => {
  assert.deepEqual(multiImageLimits(enabled), {
    maxImages: 8,
    maxBytes: MAX_MULTI_IMAGE_BYTES,
  });
  for (const input of [
    undefined,
    {},
    { multiImageGeneration: true },
    { ...enabled, multiImageGeneration: false },
    { ...enabled, multiImageMaxImages: 9 },
    { ...enabled, multiImageMaxImages: 1 },
    { ...enabled, multiImageMaxBytes: MAX_MULTI_IMAGE_BYTES + 1 },
    { ...enabled, multiImageMaxBytes: 0 },
    { ...enabled, multiImageMaxImages: "8" },
  ])
    assert.equal(multiImageLimits(input), undefined);
});
test("Media limits enforce 2–8 JPG/PNG, per-image 20 MiB and negotiated aggregate bytes", () => {
  const limits = multiImageLimits(enabled),
    file = { name: "p.JPG", type: "image/jpeg", size: MAX_IMAGE_BYTES };
  assert.equal(multiImageIssue([file], limits), "count");
  assert.equal(multiImageIssue([file], limits, true), undefined);
  assert.equal(
    multiImageIssue(
      Array.from({ length: 5 }, () => file),
      limits,
    ),
    undefined,
  );
  assert.equal(
    multiImageIssue(
      Array.from({ length: 6 }, () => file),
      limits,
    ),
    "size",
  );
  assert.equal(
    multiImageIssue([{ ...file, type: "video/webm" }, file], limits),
    "type",
  );
  assert.equal(
    multiImageIssue([{ ...file, name: "bad.zip" }, file], limits),
    "type",
  );
  assert.equal(multiImageIssue([{ ...file, size: 0 }, file], limits), "size");
  assert.equal(
    multiImageIssue([{ ...file, size: MAX_IMAGE_BYTES + 1 }, file], limits),
    "size",
  );
  assert.equal(
    multiImageIssue([file, file], { maxImages: 2, maxBytes: MAX_IMAGE_BYTES }),
    "size",
  );
  assert.equal(
    multiImageIssue([file, file, file], {
      maxImages: 2,
      maxBytes: MAX_MULTI_IMAGE_BYTES,
    }),
    "count",
  );
});
test("Pixel limits use actual image bounds and aggregate 64 Mi pixels", () => {
  const maximum = { width: 4096, height: 4096 };
  assert(multiPixelLimit(Array.from({ length: 4 }, () => maximum)));
  assert(!multiPixelLimit(Array.from({ length: 5 }, () => maximum)));
  assert(!multiPixelLimit([{ width: 8193, height: 1 }]));
  assert(!multiPixelLimit([{ width: 0, height: 1 }]));
  assert(!multiPixelLimit([{ width: 8192, height: 8192 }]));
});
