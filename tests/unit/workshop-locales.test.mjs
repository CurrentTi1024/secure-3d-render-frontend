import assert from "node:assert/strict";
import test from "node:test";
import { workshopKeys, workshopMessages } from "../../src/i18n/workshop.ts";
test("Workshop localized copy covers all 18 storefront locales with stable placeholders", () => {
  assert.equal(Object.keys(workshopMessages).length, 18);
  assert.equal(new Set(workshopKeys).size, workshopKeys.length);
  for (const [locale, messages] of Object.entries(workshopMessages)) {
    assert.equal(Object.keys(messages).length, workshopKeys.length);
    for (const key of workshopKeys) {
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
