import assert from "node:assert/strict";
import test from "node:test";
import { west } from "../../src/i18n/core-west.ts";
import { asia } from "../../src/i18n/core-asia.ts";
import { extendedWest } from "../../src/i18n/extended-west.ts";
import { extendedAsia } from "../../src/i18n/extended-asia.ts";
import { english } from "../../src/i18n/en-US.ts";

test("all 16 regional dictionaries cover the same 90 core terms", () => {
  const base = { ...west, ...asia },
    more = { ...extendedWest, ...extendedAsia };
  assert.equal(Object.keys(base).length, 16);
  const set = Object.keys({ ...base["ja-JP"], ...more["ja-JP"] }).sort();
  assert.equal(set.length, 90);
  for (const [locale, core] of Object.entries(base)) {
    const built = { ...core, ...more[locale] };
    assert.deepEqual(Object.keys(built).sort(), set, locale);
    assert.ok(
      Object.values(built).every((s) => s.trim()),
      locale,
    );
  }
  assert.ok(Object.keys(english).length >= 400);
  for (const [src, dst] of Object.entries(english)) {
    const slots = (s) => [...s.matchAll(/\{(\d+)\}/gu)].map((x) => x[1]).sort();
    assert.deepEqual(slots(dst), slots(src), src);
  }
});
