import assert from "node:assert/strict";
import test from "node:test";
import {
  cutApplied,
  cutCapability,
  cutReceipt,
  cutSource,
} from "../../src/features/editor/surface-cut.ts";
import {
  boxFromPoints,
  validSelection,
  simplePolygon,
  moveSelection,
  resizeSelection,
  selectionWidthHeightMm,
  rasterPointer,
} from "../../src/features/editor/surface-cut-selection.ts";
import {
  surfaceCutKeys,
  surfaceCutMessages,
} from "../../src/i18n/surface-cut.ts";
const bounds = { min: [-1, 0, -0.4], max: [1, 2, 0.4] };
const good = { enabled: true, boundsMinM: bounds.min, boundsMaxM: bounds.max };
const png = Buffer.from([
  137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 3, 232, 0,
  0, 2, 188,
]).toString("base64");
test("explicit capability with authored coordinate bounds", () => {
  assert.deepEqual(cutCapability(good), bounds);
  for (const v of [
    null,
    {},
    { ...good, enabled: "true" },
    { ...good, boundsMinM: [-1, 0] },
    { ...good, boundsMaxM: [1, 2, NaN] },
    { ...good, boundsMaxM: [-2, 2, 0.4] },
  ])
    assert.equal(cutCapability(v), undefined);
});
const source = {
  assetId: "asset",
  revision: 5,
  view: "front",
  projectionId: "a".repeat(64),
  width: 1000,
  height: 700,
  spanM: 2.8,
  centerM: [0, 1, 0],
  right: [1, 0, 0],
  up: [0, 1, 0],
  boundsMinM: bounds.min,
  boundsMaxM: bounds.max,
  depthMaxMm: 800,
  imagePng: png,
};
test("source projection is revision/view bound, finite orthonormal and exact raster", () => {
  assert.equal(cutSource(source, "asset", 5, "front"), source);
  for (const change of [
    { assetId: "other" },
    { revision: 4 },
    { view: "back" },
    { projectionId: "bad" },
    { spanM: NaN },
    { spanM: 0 },
    { spanM: 99 },
    { width: 900 },
    { height: 701 },
    { right: [2, 0, 0] },
    { up: [1, 0, 0] },
    { centerM: [NaN, 0, 1] },
    { depthMaxMm: 0 },
    { depthMaxMm: 40001 },
    { boundsMaxM: [-2, 2, 0.4] },
    { imagePng: "glTF" },
  ]) {
    assert.equal(
      cutSource({ ...source, ...change }, "asset", 5, "front"),
      undefined,
      JSON.stringify(change),
    );
  }
});
test("rectangle ellipse and circle use physical raster pixels, never guessed GLB bounds", () => {
  const box = boxFromPoints([0.2, 0.3], [0.6, 0.5], true);
  assert.ok(
    Math.abs((box[2] - box[0]) * 1000 - (box[3] - box[1]) * 700) < 1e-3,
  );
  const edge = boxFromPoints([0.95, 0.96], [1, 1], true);
  assert.ok(
    Math.abs((edge[2] - edge[0]) * 1000 - (edge[3] - edge[1]) * 700) < 1e-3,
  );
  assert(validSelection({ shape: "rectangle", bbox: [0.2, 0.3, 0.6, 0.5] }));
  assert(validSelection({ shape: "ellipse", bbox: box }));
  assert(!validSelection({ shape: "rectangle", bbox: [0.2, 0.3, 0.2, 0.5] }));
  assert(!validSelection({ shape: "rectangle", bbox: [-0.1, 0.3, 0.2, 0.5] }));
  const s = { shape: "ellipse", bbox: [0.2, 0.2, 0.4, 0.4] };
  const resized = resizeSelection(s, "se", [0.6, 0.6], true);
  assert.ok(
    Math.abs(
      (resized.bbox[2] - resized.bbox[0]) * 1000 -
        (resized.bbox[3] - resized.bbox[1]) * 700,
    ) < 1e-3,
  );
  const moved = moveSelection(s, 10, -9);
  assert.deepEqual(moved.bbox, [0.8, 0, 1, 0.2]);
  const [w, h] = selectionWidthHeightMm(
    { shape: "rectangle", bbox: [0.1, 0.2, 0.6, 0.7] },
    source,
  );
  assert.ok(Math.abs(w - 2000) < 1e-8);
  assert.ok(Math.abs(h - 1400) < 1e-8);
});
test("polygon rejects crossing, duplicate, overlapping and excessive edges; concave shape accepted", () => {
  const l = [
    [0.2, 0.2],
    [0.7, 0.2],
    [0.7, 0.4],
    [0.4, 0.4],
    [0.4, 0.7],
    [0.2, 0.7],
  ];
  assert(simplePolygon(l, true));
  assert(validSelection({ shape: "polygon", points: l }));
  assert.equal(
    moveSelection({ shape: "polygon", points: l }, 0.1, 0.1).points.length,
    6,
  );
  for (const pts of [
    [
      [0.1, 0.1],
      [0.8, 0.8],
      [0.8, 0.1],
      [0.1, 0.8],
    ],
    [
      [0.1, 0.1],
      [0.8, 0.2],
      [0.1, 0.1],
    ],
    [
      [0.1, 0.1],
      [0.8, 0.1],
      [0.3, 0.1],
      [0.5, 0.6],
    ],
    [
      [0.1, 0.1],
      [0.2, 0.1],
      [0.3, 0.1],
    ],
    Array.from({ length: 65 }, (_, i) => [
      0.5 + 0.4 * Math.cos((i * Math.PI) / 32.5),
      0.5 + 0.4 * Math.sin((i * Math.PI) / 32.5),
    ]),
  ])
    assert(!simplePolygon(pts, true));
});
test("actual inverse CTM rejects visual padding and clamps captured drag; no DPR assumption", () => {
  const svg = {
    getScreenCTM: () => ({ inverse: () => ({}) }),
    createSVGPoint: () => ({
      x: 0,
      y: 0,
      matrixTransform() {
        return { x: (this.x - 100) * 2, y: (this.y - 60) * 2 };
      },
    }),
  };
  assert.equal(rasterPointer(svg, 99, 100), undefined);
  assert.deepEqual(rasterPointer(svg, 350, 235), [0.5, 0.5]);
  assert.deepEqual(rasterPointer(svg, 99, 600, true), [0, 1]);
});
test("preview validates ownership/revision/view, expiry, PNG marker and face caps", () => {
  const now = 100000,
    data = {
      previewId: "12345678-1234-1234-1234-123456789abc",
      assetId: "asset",
      revision: 5,
      sourceFaces: 300,
      resultFaces: 330,
      view: "front",
      previewPng: png,
      sourcePreviewPng: png,
      expiresAt: new Date(now + 10000).toISOString(),
      anchorCompensationM: [0, 0, 0],
    };
  assert.equal(cutReceipt(data, "asset", 5, "front", now), data);
  const dense = { ...data, sourceFaces: 1000000, resultFaces: 1000000 };
  assert.equal(cutReceipt(dense, "asset", 5, "front", now), dense);
  for (const change of [
    { revision: 4 },
    { assetId: "other" },
    { view: "back" },
    { expiresAt: new Date(now).toISOString() },
    { previewPng: "glTF" },
    { sourcePreviewPng: undefined },
    { sourcePreviewPng: "glTF" },
    { previewId: "http://bad" },
    { sourceFaces: 1000001 },
    { resultFaces: 1000001 },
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
test("all feature-local copy in all 18 languages", () => {
  assert.equal(Object.keys(surfaceCutMessages).length, 18);
  for (const [locale, copy] of Object.entries(surfaceCutMessages))
    for (const key of surfaceCutKeys) {
      assert(copy[key]?.trim(), locale + ":" + key);
      if (locale !== "zh-TW") assert.notEqual(copy[key], key);
    }
});
