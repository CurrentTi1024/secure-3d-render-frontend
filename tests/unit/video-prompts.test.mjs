import { videoPromptUi } from "../../src/i18n/video-tracking.ts";
import test from "node:test";
import assert from "node:assert/strict";
import {
  replaceFramePrompt,
  validVideoPrompts,
  validPropagationId,
} from "../../src/features/generation/video-prompts.ts";
const keep = { x: 0.5, y: 0.5, positive: true };
const exclude = { x: 0.1, y: 0.1, positive: false };
test("video prompts are a sorted snapshot; replace one frame without mutating others", () => {
  const first = replaceFramePrompt([], 9, [keep]);
  const two = replaceFramePrompt(first, 1, [keep, exclude]);
  assert.deepEqual(
    two.map((frame) => frame.frameIndex),
    [1, 9],
  );
  const changed = replaceFramePrompt(two, 9, [keep, exclude]);
  assert.equal(changed[0].points.length, 2);
  assert.equal(changed[1].points.length, 2);
  assert.equal(first[0].points.length, 1);
  assert.deepEqual(replaceFramePrompt(changed, 9, []), [two[0]]);
  assert.deepEqual(replaceFramePrompt(changed, 9, [exclude]), [two[0]]);
});
test("reject noncanonical, incomplete, invalid or oversized independent snapshots", () => {
  const one = { frameIndex: 0, points: [keep] };
  assert(validVideoPrompts([one], 2));
  for (const invalid of [
    [],
    [one, one],
    [{ ...one, frameIndex: 2 }],
    [{ ...one, points: [exclude] }],
    [{ ...one, points: [{ ...keep, x: NaN }] }],
    [{ ...one, points: Array(65).fill(keep) }],
    [null],
  ]) {
    assert(!validVideoPrompts(invalid, 2));
  }
  const max = Array.from({ length: 64 }, (_, frameIndex) => ({
    frameIndex,
    points: [keep],
  }));
  assert(validVideoPrompts(max, 65));
  const over = replaceFramePrompt(max, 64, [keep]);
  assert.equal(over.length, 65);
  assert(!validVideoPrompts(over, 65));
  assert(validVideoPrompts(replaceFramePrompt(over, 64, []), 65));
});
test("propagation ID must be canonical lowercase UUID v4", () => {
  assert(validPropagationId("fe000000-0000-4000-8000-000000000001"));
  for (const value of [
    "FE000000-0000-4000-8000-000000000001",
    "fe000000-0000-3000-8000-000000000001",
    "legacy revision",
    null,
  ])
    assert(!validPropagationId(value));
});

test("all 18 locales identify annotated frames and explain the prompt limit", () => {
  assert.equal(Object.keys(videoPromptUi).length, 18);
  for (const [count, limit] of Object.values(videoPromptUi)) {
    assert.match(count, /\{0\}/u);
    assert.match(count, /\{1\}/u);
    assert(limit.length > 0);
  }
});
