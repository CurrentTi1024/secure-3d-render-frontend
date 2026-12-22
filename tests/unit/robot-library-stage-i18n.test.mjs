import { test } from "node:test";
import assert from "node:assert/strict";
import { robotLibraryStageMessages } from "../../src/i18n/robot-library-stage.ts";
test("all 18 locales provide unpublished and publish labels", () => {
  assert.equal(Object.keys(robotLibraryStageMessages).length, 18);
  for (const values of Object.values(robotLibraryStageMessages)) {
    assert.equal(values.length, 2);
    assert(values.every((value) => value.trim()));
  }
});
