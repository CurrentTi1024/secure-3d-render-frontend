import assert from "node:assert/strict";
import test from "node:test";
import {
  availablePreviewViews,
  adjacentPreviewView,
  previewViews,
} from "../../src/shared/preview-views.ts";
import { workbenchFixMessages } from "../../src/i18n/workbench-fixes.ts";
import { previewMessages } from "../../src/i18n/preview-views.ts";
const ids = (value) => availablePreviewViews(value).map(([id]) => id);
const legacy = ["front", "back", "left", "right", "top", "bottom"];
const current = ["iso", ...legacy];
test("V2.4 uses only the advertised views, in canonical order", () => {
  assert.deepEqual(ids(undefined), legacy);
  assert.deepEqual(ids(legacy), legacy);
  assert.deepEqual(ids(current.slice().reverse()), current);
  assert.deepEqual(ids(["iso", "iso", "unknown", "front"]), ["iso", "front"]);
  assert.deepEqual(ids([]), []);
  assert.deepEqual(ids(null), []);
  assert.deepEqual(ids("iso"), []);
  assert.deepEqual(
    previewViews.map(([id]) => id),
    current,
  );
});
test("Wheel navigation wraps without requesting missing isometric images", () => {
  assert.equal(adjacentPreviewView(current, "bottom", 1), "iso");
  assert.equal(adjacentPreviewView(current, "iso", 1), "front");
  assert.equal(adjacentPreviewView(current, "front", -1), "iso");
  assert.equal(adjacentPreviewView(legacy, "front", -1), "bottom");
  assert.equal(adjacentPreviewView(legacy, "iso", 1), undefined);
  assert.equal(adjacentPreviewView([], "iso", 1), undefined);
});
test("V2.4 multi-view copy is localized in all 18 supported languages", () => {
  assert.equal(Object.keys(previewMessages).length, 18);
  const keys = Object.keys(previewMessages["zh-TW"]);
  for (const [locale, messages] of Object.entries(previewMessages)) {
    assert.deepEqual(Object.keys(messages), keys);
    for (const key of keys) {
      assert.ok(messages[key].trim(), locale + ":" + key);
      if (locale !== "zh-TW")
        assert.notEqual(messages[key], key, locale + ":" + key);
    }
  }
});

test("December editor and video copy is complete in all 18 locales", () => {
  const entries = Object.entries(workbenchFixMessages);
  assert.equal(entries.length, 18);
  const keys = Object.keys(workbenchFixMessages["zh-TW"]);
  for (const [locale, messages] of entries) {
    assert.deepEqual(Object.keys(messages), keys);
    for (const key of keys)
      assert.equal(
        typeof messages[key] === "string" && messages[key].trim().length > 0,
        true,
        locale + ":" + key,
      );
  }
});
