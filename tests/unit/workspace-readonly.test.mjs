import test from "node:test";
import assert from "node:assert/strict";
import {
  readOnlyKeys,
  readOnlyMessages,
} from "../../src/i18n/workspace-readonly.ts";
test("all 18 locales cover read-only, competition and team selection copy", () => {
  assert.equal(Object.keys(readOnlyMessages).length, 18);
  for (const [locale, bundle] of Object.entries(readOnlyMessages)) {
    assert.deepEqual(Object.keys(bundle), [...readOnlyKeys]);
    for (const key of readOnlyKeys) {
      assert(bundle[key], locale + ":" + key);
      assert(
        !/semifinal|semi-final|複賽|決賽/i.test(bundle[key]),
        locale + ":" + key,
      );
    }
  }
});
