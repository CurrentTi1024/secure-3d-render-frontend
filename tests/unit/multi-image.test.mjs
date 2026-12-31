import assert from "node:assert/strict";
import test from "node:test";
import { fixtureMediaTypes } from "../e2e/fixtures/media-policy.mjs";
import {
  multiImageLimits,
  multiImageIssue,
  multiPixelLimit,
  mediaLimits,
  mediaSizeValid,
  videoDurationValid,
  mediaTypeAllowed,
  acceptMediaTypes,
  mediaTypesLabel,
} from "../../src/features/generation/multi-image.ts";
const policy = mediaLimits({
  ...fixtureMediaTypes,
  imageMaxBytes: 10_000_000,
  videoMaxBytes: 200_000_000,
  videoMaxSeconds: 180,
});
const enabled = {
  multiImageGeneration: true,
  multiImageMaxImages: 16,
  multiImageMaxBytes: 104857600,
};
test("Browser trusts effective backend values without recalculating a capped aggregate or range", () => {
  assert.deepEqual(multiImageLimits(enabled, policy), {
    maxImages: 16,
    maxBytes: 104857600,
    maxImageBytes: 10_000_000,
    imageFileTypes: fixtureMediaTypes.imageFileTypes,
  });
  assert.deepEqual(
    multiImageLimits({ ...enabled, multiImageGeneration: false }, policy),
    multiImageLimits(enabled, policy),
  );
  for (const input of [
    undefined,
    {},
    { ...enabled, multiImageMaxImages: 1 },
    { ...enabled, multiImageMaxBytes: 0 },
    { ...enabled, multiImageMaxImages: "8" },
  ])
    assert.equal(multiImageLimits(input, policy), undefined);
  const intentionallyChanged = mediaLimits({
    ...policy,
    imageMaxBytes: 31_000_001,
    videoMaxBytes: 300_000_000,
    videoMaxSeconds: 240,
  });
  assert.equal(intentionallyChanged.videoMaxSeconds, 240);
  assert.deepEqual(
    multiImageLimits(
      { ...enabled, multiImageMaxImages: 22, multiImageMaxBytes: 123_456_789 },
      intentionallyChanged,
    ),
    {
      maxImages: 22,
      maxBytes: 123_456_789,
      maxImageBytes: 31_000_001,
      imageFileTypes: fixtureMediaTypes.imageFileTypes,
    },
  );
  assert.equal(
    multiImageLimits({ ...enabled, multiImageMaxBytes: 12_345 }, policy)
      .maxBytes,
    12_345,
  );
});
test("Actual negotiated count, per-file and aggregate limits are enforced exactly", () => {
  const limits = multiImageLimits(enabled, policy);
  const file = { name: "untrusted.dat", type: "image/jpeg", size: 1_000_000 };
  assert.equal(multiImageIssue([file], limits), "count");
  assert.equal(multiImageIssue([file], limits, true), undefined);
  assert.equal(multiImageIssue(Array(16).fill(file), limits), undefined);
  assert.equal(multiImageIssue(Array(17).fill(file), limits), "count");
  assert.equal(
    multiImageIssue(Array(16).fill({ ...file, size: 10_000_000 }), limits),
    "size",
  );
  assert.equal(
    multiImageIssue([{ ...file, size: 10_000_001 }, file], limits),
    "size",
  );
  assert.equal(multiImageIssue([{ ...file, size: 0 }, file], limits), "size");
  assert.equal(
    multiImageIssue([{ ...file, type: "image/png" }, file], limits),
    undefined,
  );
  assert.equal(
    multiImageIssue([{ ...file, type: "application/zip" }, file], limits),
    "type",
  );
});
test("DB policy type metadata drives picker and actual canonical file validation", () => {
  const jpegOnly = mediaLimits({
    ...policy,
    imageFileTypes: [fixtureMediaTypes.imageFileTypes[0]],
    videoFileTypes: [fixtureMediaTypes.videoFileTypes[1]],
  });
  assert.equal(
    acceptMediaTypes(jpegOnly.imageFileTypes),
    "image/jpeg,.jpg,.jpeg",
  );
  assert.equal(mediaTypesLabel(jpegOnly.videoFileTypes), ".webm");
  assert(mediaTypeAllowed("image/jpeg", jpegOnly.imageFileTypes));
  assert(!mediaTypeAllowed("image/png", jpegOnly.imageFileTypes));
  const limits = multiImageLimits(enabled, jpegOnly);
  const valid = { name: "anything.png", type: "image/jpeg", size: 1 };
  assert.equal(multiImageIssue([valid, valid], limits), undefined);
  assert.equal(
    multiImageIssue(
      [{ name: "misleading.jpg", type: "image/png", size: 1 }, valid],
      limits,
    ),
    "type",
  );
  for (const bad of [
    undefined,
    [],
    [{ mimeType: "video/mp4", extensions: [".mp4"] }],
    [{ mimeType: "image/png", extensions: ["png"] }],
  ])
    assert.equal(mediaLimits({ ...policy, imageFileTypes: bad }), undefined);
});
test("Byte and duration checks use the supplied policy; missing/malformed policy fails closed", () => {
  assert.equal(mediaLimits(undefined), undefined);
  for (const data of [
    { imageMaxBytes: 0 },
    { videoMaxBytes: -1 },
    { videoMaxSeconds: NaN },
    { videoMaxSeconds: 1.5 },
  ])
    assert.equal(mediaLimits({ ...policy, ...data }), undefined);
  assert(mediaSizeValid(10_000_000, false, policy));
  assert(!mediaSizeValid(10_000_001, false, policy));
  assert(mediaSizeValid(200_000_000, true, policy));
  assert(!mediaSizeValid(200_000_001, true, policy));
  assert(videoDurationValid(180, policy));
  assert(!videoDurationValid(180.0001, policy));
  assert(!videoDurationValid(Infinity, policy));
  assert(!videoDurationValid(0, policy));
  assert(!mediaSizeValid(1, false, undefined));
});
test("Independent actual image decode resource boundaries remain", () => {
  const maximum = { width: 4096, height: 4096 };
  assert(multiPixelLimit(Array(4).fill(maximum)));
  assert(!multiPixelLimit(Array(5).fill(maximum)));
  assert(!multiPixelLimit([{ width: 8193, height: 1 }]));
  assert(!multiPixelLimit([{ width: 0, height: 1 }]));
  assert(!multiPixelLimit([{ width: 8192, height: 8192 }]));
  assert(multiPixelLimit(Array(16).fill({ width: 2048, height: 2048 })));
  assert(!multiPixelLimit(Array(16).fill({ width: 2049, height: 2049 })));
});
