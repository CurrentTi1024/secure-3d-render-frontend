import assert from "node:assert/strict";
import test from "node:test";
import { resolvePromptCheckTimeoutSeconds } from "../../src/shared/prompt-check-config.ts";
test("Prompt check wait defaults to 390 seconds and accepts safe deployment overrides", () => {
  assert.equal(resolvePromptCheckTimeoutSeconds(undefined), 390);
  assert.equal(resolvePromptCheckTimeoutSeconds(""), 390);
  assert.equal(resolvePromptCheckTimeoutSeconds("450"), 450);
  assert.equal(resolvePromptCheckTimeoutSeconds(600), 600);
  for (const bad of [0, -1, 1501, "abc", "1.5", "0300", true, {}])
    assert.throws(() => resolvePromptCheckTimeoutSeconds(bad));
});
