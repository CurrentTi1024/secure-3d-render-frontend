import assert from "node:assert/strict";
import test from "node:test";
import { v23Keys, v23Messages } from "../../src/i18n/workshop-v23.ts";
test("V2.3 localized copy covers all 18 storefront locales with stable placeholders", () => {
  assert.equal(Object.keys(v23Messages).length, 18);
  assert.equal(new Set(v23Keys).size, v23Keys.length);
  for (const [locale, messages] of Object.entries(v23Messages)) {
    assert.equal(Object.keys(messages).length, v23Keys.length);
    for (const key of v23Keys) {
      assert(messages[key]?.trim(), locale + ":" + key);
      assert.deepEqual(
        (messages[key].match(/\{\d+\}/gu) ?? []).sort(),
        (key.match(/\{\d+\}/gu) ?? []).sort(),
      );
      if (locale !== "zh-TW")
        assert.notEqual(messages[key], key, locale + ":" + key);
    }
  }
});
