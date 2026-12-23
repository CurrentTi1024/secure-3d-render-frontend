import assert from "node:assert/strict";
import test from "node:test";
import {
  libraryVisibilityMessages,
  robotLibraryStageMessages,
} from "../../src/i18n/robot-library-stage.ts";
test("admin catalog visibility actions have 18 native locale bundles", () => {
  assert.equal(Object.keys(libraryVisibilityMessages).length, 18);
  assert.deepEqual(
    Object.keys(libraryVisibilityMessages),
    Object.keys(robotLibraryStageMessages),
  );
  for (const [locale, messages] of Object.entries(libraryVisibilityMessages)) {
    assert.equal(messages.length, 3);
    for (const [index, value] of messages.entries()) {
      assert(value.trim(), locale + ":" + index);
      if (locale !== "zh-TW")
        assert.notEqual(
          value,
          libraryVisibilityMessages["zh-TW"][index],
          locale + ":" + index,
        );
    }
  }
});
