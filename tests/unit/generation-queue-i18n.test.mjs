import { test } from "node:test";
import assert from "node:assert/strict";
import {
  generationQueueMessages,
  queueMessageKeys,
} from "../../src/i18n/generation-queue.ts";
test("all 18 generation queue locale packs cover every stage key", () => {
  assert.equal(Object.keys(generationQueueMessages).length, 18);
  for (const [locale, messages] of Object.entries(generationQueueMessages)) {
    assert.deepEqual(Object.keys(messages), [...queueMessageKeys], locale);
    assert(
      Object.values(messages).every(
        (text) => typeof text === "string" && text.trim(),
      ),
      locale,
    );
  }
});
