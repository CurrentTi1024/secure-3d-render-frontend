import assert from "node:assert/strict";
import test from "node:test";
import {
  multiImageLimits,
  multiImageIssue,
  multiPixelLimit,
  MAX_IMAGE_BYTES,
  MAX_VIDEO_BYTES,
  mediaLimits,
  mediaSizeValid,
  videoDurationValid,
  MAX_MULTI_IMAGE_BYTES,
} from "../../src/features/generation/multi-image.ts";
const policy = mediaLimits({
  imageMaxBytes: 10_000_000,
  videoMaxBytes: 200_000_000,
  videoMaxSeconds: 180,
});
const enabled = {
  multiImageGeneration: true,
  multiImageMaxImages: 8,
  multiImageMaxBytes: 80_000_000,
};
test("Multi-image capability fails closed without exact backend grant and valid negotiated bounds", () => {
  assert.deepEqual(multiImageLimits(enabled, policy), {
    maxImages: 8,
    maxBytes: 80_000_000,
    maxImageBytes: 10_000_000,
  });
  for (const input of [
    undefined,
    {},
    { multiImageGeneration: true },
    { ...enabled, multiImageGeneration: false },
    { ...enabled, multiImageMaxImages: 17 },
    { ...enabled, multiImageMaxImages: 1 },
    { ...enabled, multiImageMaxBytes: MAX_MULTI_IMAGE_BYTES + 1 },
    { ...enabled, multiImageMaxBytes: 0 },
    { ...enabled, multiImageMaxImages: "8" },
  ])
    assert.equal(multiImageLimits(input, policy), undefined);
});
test("Media limits enforce negotiated JPG/PNG, per-image 10 MB and negotiated aggregate bytes", () => {
  const limits = multiImageLimits(enabled, policy),
    file = { name: "p.JPG", type: "image/jpeg", size: policy.imageMaxBytes };
  assert.equal(multiImageIssue([file], limits), "count");
  assert.equal(multiImageIssue([file], limits, true), undefined);
  assert.equal(
    multiImageIssue(
      Array.from({ length: 8 }, () => file),
      limits,
    ),
    undefined,
  );
  assert.equal(
    multiImageIssue(
      Array.from({ length: 9 }, () => file),
      limits,
    ),
    "count",
  );
  assert.equal(
    multiImageIssue(
      [{ ...file, type: "application/octet-stream" }, file],
      limits,
    ),
    undefined,
  );
  assert.equal(
    multiImageIssue([{ ...file, name: "renamed-image.dat" }, file], limits),
    undefined,
  );
  assert.equal(
    multiImageIssue(
      [{ ...file, name: "bad.zip", type: "application/zip" }, file],
      limits,
    ),
    "type",
  );
  assert.equal(multiImageIssue([{ ...file, size: 0 }, file], limits), "size");
  assert.equal(
    multiImageIssue(
      [{ ...file, size: policy.imageMaxBytes + 1 }, file],
      limits,
    ),
    "size",
  );
  assert.equal(
    multiImageIssue([file, file], {
      maxImages: 2,
      maxBytes: policy.imageMaxBytes,
      maxImageBytes: policy.imageMaxBytes,
    }),
    "size",
  );
  assert.equal(
    multiImageIssue([file, file, file], {
      maxImages: 2,
      maxBytes: MAX_MULTI_IMAGE_BYTES,
      maxImageBytes: policy.imageMaxBytes,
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

test("DB-configured decimal MB policy fails closed and independently governs photos/videos", () => {
  assert.equal(mediaLimits(undefined), undefined);
  for (const p of [
    { imageMaxBytes: 0, videoMaxBytes: MAX_VIDEO_BYTES, videoMaxSeconds: 180 },
    {
      imageMaxBytes: MAX_IMAGE_BYTES + 1,
      videoMaxBytes: MAX_VIDEO_BYTES,
      videoMaxSeconds: 180,
    },
    {
      imageMaxBytes: 10_000_001,
      videoMaxBytes: MAX_VIDEO_BYTES,
      videoMaxSeconds: 180,
    },
    {
      imageMaxBytes: 10_000_000,
      videoMaxBytes: MAX_VIDEO_BYTES,
      videoMaxSeconds: 180 + 1,
    },
  ])
    assert.equal(mediaLimits(p), undefined);
  assert(mediaSizeValid(10_000_000, false, policy));
  assert(!mediaSizeValid(10_000_001, false, policy));
  assert(mediaSizeValid(200_000_000, true, policy));
  assert(!mediaSizeValid(200_000_001, true, policy));
  assert(videoDurationValid(180, policy));
  assert(!videoDurationValid(180.0001, policy));
  assert(!videoDurationValid(Infinity, policy));
  assert(!videoDurationValid(0, policy));
  assert(!mediaSizeValid(1, false, undefined));
  const smaller = mediaLimits({
    imageMaxBytes: 3_000_000,
    videoMaxBytes: 55_000_000,
    videoMaxSeconds: 60,
  });
  assert(!mediaSizeValid(10_000_000, false, smaller));
  assert.deepEqual(
    multiImageLimits(
      { ...enabled, multiImageMaxImages: 3, multiImageMaxBytes: 9_000_000 },
      smaller,
    ),
    { maxImages: 3, maxBytes: 9_000_000, maxImageBytes: 3_000_000 },
  );
  assert.equal(multiImageLimits(enabled, smaller), undefined);
});

test("Sixteen-view policy accepts the count boundary, rejects 17, and preserves aggregate and pixel safety", () => {
  const limits = multiImageLimits(
    {
      multiImageGeneration: true,
      multiImageMaxImages: 16,
      multiImageMaxBytes: MAX_MULTI_IMAGE_BYTES,
    },
    policy,
  );
  assert.deepEqual(limits, {
    maxImages: 16,
    maxBytes: MAX_MULTI_IMAGE_BYTES,
    maxImageBytes: 10_000_000,
  });
  const file = { name: "angle.png", type: "image/png", size: 1_000_000 };
  assert.equal(
    multiImageIssue(
      Array.from({ length: 16 }, () => file),
      limits,
    ),
    undefined,
  );
  assert.equal(
    multiImageIssue(
      Array.from({ length: 17 }, () => file),
      limits,
    ),
    "count",
  );
  assert.equal(
    multiImageIssue(
      Array.from({ length: 16 }, () => ({ ...file, size: 10_000_000 })),
      limits,
    ),
    "size",
  );
  assert.equal(
    multiImageLimits(
      { ...enabled, multiImageMaxImages: 16, multiImageMaxBytes: 160_000_000 },
      policy,
    ),
    undefined,
  );
  assert(
    multiPixelLimit(
      Array.from({ length: 16 }, () => ({ width: 2048, height: 2048 })),
    ),
  );
  assert(
    !multiPixelLimit(
      Array.from({ length: 16 }, () => ({ width: 2049, height: 2049 })),
    ),
  );
});
