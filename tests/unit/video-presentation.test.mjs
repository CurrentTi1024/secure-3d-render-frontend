import { test } from "node:test";
import assert from "node:assert/strict";
import {
  presentedFrameIndex,
  seekPresentation,
} from "../../src/features/generation/video-presentation.ts";

const timeline = {
  framePtsUs: [0, 200000, 300000, 700000, 1200000, 1700000],
  durationUs: 1800000,
};
test("actual compositor sample resolves microsecond boundary rounding", () => {
  assert.equal(presentedFrameIndex(timeline, 0, 0.199999), 1);
  assert.equal(presentedFrameIndex(timeline, 0.01, 0.209999), 1);
  assert.equal(presentedFrameIndex(timeline, 0, 0.299999), 2);
  assert.equal(presentedFrameIndex(timeline, 0, 0.7), 3);
  assert.equal(presentedFrameIndex(timeline, 0, -0.01), undefined);
});
test("callback before seeking/seeked and repeated seek within one frame retain actual PTS", () => {
  assert.equal(
    seekPresentation(
      timeline,
      0,
      { playbackTime: 0.21, startedAt: 110 },
      { mediaTime: 0.2, playbackTime: 0.21, presentationTime: 100 },
    ),
    0.2,
  );
  // No new compositor frame was emitted by a seek within the same sample.
  assert.equal(
    seekPresentation(
      timeline,
      0,
      { playbackTime: 0.22, startedAt: 150 },
      { mediaTime: 0.2, playbackTime: 0.21, presentationTime: 100 },
    ),
    0.2,
  );
});
test("unrelated stale callbacks cannot revive an earlier frame", () => {
  const seek = { playbackTime: 0.21, startedAt: 100, completedAt: 120 };
  assert.equal(
    seekPresentation(timeline, 0, seek, {
      mediaTime: 0.7,
      playbackTime: 0.75,
      presentationTime: 99,
    }),
    undefined,
  );
  assert.equal(
    seekPresentation(timeline, 0, seek, {
      mediaTime: 0.7,
      playbackTime: 0.21,
      presentationTime: 99,
    }),
    undefined,
  );
  // Old distant sample submitted before seeked is not the target sample.
  assert.equal(
    seekPresentation(timeline, 0, seek, {
      mediaTime: 0.7,
      playbackTime: 0.21,
      presentationTime: 105,
    }),
    undefined,
  );
  assert.equal(
    seekPresentation(timeline, 0, seek, {
      mediaTime: 0.2,
      playbackTime: 0.21,
      presentationTime: 109,
    }),
    0.2,
  );
});
test("new compositor sample after seek confirms the actual decoded neighbor", () => {
  const seek = { playbackTime: 0.25, startedAt: 100, completedAt: 120 };
  // Decoder may choose neighboring sample at a midpoint. Do not force the
  // preview to our predicted timeline index instead of actual observed PTS.
  assert.equal(
    seekPresentation(timeline, 0, seek, {
      mediaTime: 0.3,
      playbackTime: 0.25,
      presentationTime: 121,
    }),
    0.3,
  );
  assert.equal(
    seekPresentation(timeline, 0, seek, {
      mediaTime: 0.3,
      playbackTime: 0.25,
      presentationTime: 110,
    }),
    0.3,
  );
  assert.equal(
    seekPresentation(
      timeline,
      0,
      { ...seek, completedAt: undefined },
      { mediaTime: 0.3, playbackTime: 0.25, presentationTime: 110 },
    ),
    undefined,
  );
});
