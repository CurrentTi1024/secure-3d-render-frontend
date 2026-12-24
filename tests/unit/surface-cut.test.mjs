import assert from "node:assert/strict";
import test from "node:test";
import {
  cutApplied,
  cutBox,
  cutCapability,
  cutReceipt,
  projectCutBox,
  cutSchematicRect,
} from "../../src/features/editor/surface-cut.ts";
import {
  surfaceCutKeys,
  surfaceCutMessages,
} from "../../src/i18n/surface-cut.ts";

const bounds = { min: [-1, 0, -0.4], max: [1, 2, 0.4] };
const good = { enabled: true, boundsMinM: bounds.min, boundsMaxM: bounds.max };
test("surface edit requires explicit capability and authored coordinate bounds", () => {
  assert.deepEqual(cutCapability(good), bounds);
  for (const malformed of [
    null,
    {},
    { ...good, enabled: "true" },
    { ...good, boundsMinM: [-1, 0] },
    { ...good, boundsMaxM: [1, 2, NaN] },
    { ...good, boundsMaxM: [-2, 2, 0.4] },
  ])
    assert.equal(cutCapability(malformed), undefined);
});
test("surface cut validates authored metres and incomplete or non-overlapping ranges", () => {
  assert.deepEqual(
    cutBox(["-0.2", "0.5", "-0.5"], ["0.2", "1.5", "0.5"], bounds),
    { min: [-0.2, 0.5, -0.5], max: [0.2, 1.5, 0.5] },
  );
  for (const [min, max] of [
    [
      ["", "0.5", "-0.5"],
      ["0.2", "1.5", "0.5"],
    ],
    [
      ["NaN", "0.5", "-0.5"],
      ["0.2", "1.5", "0.5"],
    ],
    [
      ["-21", "0.5", "-0.5"],
      ["0.2", "1.5", "0.5"],
    ],
    [
      ["-0.2", "0.5", "-0.5"],
      ["-0.19999", "1.5", "0.5"],
    ],
    [
      ["2", "0.5", "-0.5"],
      ["3", "1.5", "0.5"],
    ],
    [
      ["-2", "-1", "-1"],
      ["2", "3", "1"],
    ],
  ])
    assert.equal(cutBox(min, max, bounds), undefined);
  assert(
    cutBox(["-0.2", "0.5", "-0.5"], ["0.2", "1.5", "0.5"], {
      min: [-1, 0, 0],
      max: [1, 2, 0],
    }),
  );
});
test("preview validates ownership/revision/view, expiry, PNG marker, and face caps", () => {
  const now = 100000;
  const header = Buffer.from([
    137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 3, 232,
    0, 0, 2, 188,
  ]).toString("base64");
  const data = {
    previewId: "12345678-1234-1234-1234-123456789abc",
    assetId: "asset",
    revision: 5,
    sourceFaces: 300,
    resultFaces: 330,
    view: "front",
    previewPng: header,
    sourcePreviewPng: header,
    expiresAt: new Date(now + 10000).toISOString(),
    anchorCompensationM: [0, 0, 0],
  };
  assert.equal(cutReceipt(data, "asset", 5, "front", now), data);
  const denseReceipt = {
    ...data,
    sourceFaces: 1_000_000,
    resultFaces: 1_000_000,
  };
  assert.equal(
    cutReceipt(denseReceipt, "asset", 5, "front", now),
    denseReceipt,
  );
  for (const change of [
    { revision: 4 },
    { assetId: "other" },
    { view: "back" },
    { expiresAt: new Date(now).toISOString() },
    { previewPng: "glTF" },
    { sourcePreviewPng: undefined },
    { sourcePreviewPng: "glTF" },
    { previewId: "http://bad" },
    { sourceFaces: 1_000_001 },
    { resultFaces: 1_000_001 },
    { resultFaces: 0 },
    { anchorCompensationM: [NaN, 0, 0] },
  ])
    assert.equal(
      cutReceipt({ ...data, ...change }, "asset", 5, "front", now),
      undefined,
    );
  assert(cutApplied({ id: "asset", revision: 6 }, "asset", 5));
  assert(!cutApplied({ id: "asset", revision: 5 }, "asset", 5));
  assert(!cutApplied({ id: "different", revision: 6 }, "asset", 5));
});
test("feature-local static copy is present in all 18 locales", () => {
  assert.equal(Object.keys(surfaceCutMessages).length, 18);
  for (const [locale, copy] of Object.entries(surfaceCutMessages))
    for (const key of surfaceCutKeys) {
      assert(copy[key]?.trim(), locale + ":" + key);
      if (locale !== "zh-TW") assert.notEqual(copy[key], key);
    }
});

test("schematic projects each actual orthographic axis, pads depth and rejects full or degenerate range", () => {
  const expected = { front: 2, back: 2, right: 0, left: 0, top: 1, bottom: 1 };
  for (const [view, d] of Object.entries(expected)) {
    const box = projectCutBox(view, [0.2, 0.3], [0.6, 0.8], bounds);
    assert(box, view);
    assert(box.min[d] < bounds.min[d] && box.max[d] > bounds.max[d], view);
    const rect = cutSchematicRect(view, box, bounds);
    assert(rect.flat().every((n) => n >= 0 && n <= 1));
    assert(Math.abs(Math.abs(rect[1][0] - rect[0][0]) - 0.4) < 1e-9);
    assert(Math.abs(Math.abs(rect[1][1] - rect[0][1]) - 0.5) < 1e-9);
    assert.equal(projectCutBox(view, [0, 0], [1, 1], bounds), undefined);
  }
  assert.equal(
    projectCutBox("front", [0.5, 0.5], [0.5, 0.5], bounds),
    undefined,
  );
  assert.equal(
    projectCutBox("front", [0.2, 0.3], [0.6, 0.8], {
      min: [-1, 0, -20],
      max: [1, 2, 20],
    }),
    undefined,
  );
});
