import assert from "node:assert/strict";
import test from "node:test";
import { interviewMessages } from "../../src/i18n/prompt-interview.ts";
test("all 18 locales cover guided Text2CAD controls and invariant Y/N", () => {
  assert.equal(Object.keys(interviewMessages).length, 18);
  const base = Object.keys(interviewMessages["zh-TW"]);
  for (const [locale, copy] of Object.entries(interviewMessages)) {
    assert.deepEqual(Object.keys(copy), base);
    assert(Object.values(copy).every((v) => v.trim()));
    assert.match(copy.confirm, /Y/);
    assert.match(copy.adjust, /N/);
    assert.match(copy.round, /\{0\}/);
    if (locale !== "zh-TW")
      assert.notEqual(copy.start, interviewMessages["zh-TW"].start);
  }
});
