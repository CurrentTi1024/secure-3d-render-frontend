import assert from "node:assert/strict";
import test from "node:test";
import {
  validateTextPrompt,
  TEXT_PROMPT_LIMIT,
} from "../../src/features/generation/text-prompt.ts";
import { textFormatMessages } from "../../src/i18n/text-format.ts";

test("prompt accepts exact Unicode scalars including supplementary planes and combining marks", () => {
  const prompt = "晶圓 🤖 e\u0301\n\t夹爪";
  assert.deepEqual(validateTextPrompt("  " + prompt + "\r\n"), {
    value: prompt,
    issue: undefined,
  });
  assert.equal(
    validateTextPrompt("🤖".repeat(TEXT_PROMPT_LIMIT)).issue,
    undefined,
  );
  assert.ok(validateTextPrompt("🤖".repeat(TEXT_PROMPT_LIMIT + 1)).issue);
  assert.equal(
    validateTextPrompt("字".repeat(TEXT_PROMPT_LIMIT)).issue,
    undefined,
  );
  assert.ok(validateTextPrompt("字".repeat(TEXT_PROMPT_LIMIT + 1)).issue);
  assert.ok(validateTextPrompt(" \r\n\t ").issue);
});
test("prompt rejects NUL, disallowed controls, DEL and lone surrogate, not tab CR LF", () => {
  for (const char of [
    "\0",
    "\u001f",
    "\u000b",
    "\u000c",
    "\u007f",
    "\ud800",
    "\udfff",
  ]) {
    assert.ok(validateTextPrompt("abc" + char + "xyz").issue);
    assert.ok(validateTextPrompt(char + "abc").issue);
  }
  assert.equal(validateTextPrompt("a\tb\r\nc").issue, undefined);
});
test("all 18 locales localize format and validation messages", () => {
  assert.equal(Object.keys(textFormatMessages).length, 18);
  const keys = Object.keys(textFormatMessages["zh-TW"]);
  for (const [locale, messages] of Object.entries(textFormatMessages)) {
    assert.deepEqual(Object.keys(messages), keys);
    for (const key of keys) {
      assert.ok(messages[key].trim());
      if (locale !== "zh-TW")
        assert.notEqual(messages[key], key, locale + ":" + key);
    }
  }
});
