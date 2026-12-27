import test from "node:test";
import assert from "node:assert/strict";
import { libraryMaintenanceMessages } from "../../src/i18n/library-maintenance.ts";
test("library admin maintenance copy has all 18 localized pairs", () => {
  assert.equal(Object.keys(libraryMaintenanceMessages).length, 18);
  for (const [locale, strings] of Object.entries(libraryMaintenanceMessages)) {
    assert.equal(strings.length, 2, locale);
    assert(strings.every((s) => s.trim().length > 0));
  }
});
