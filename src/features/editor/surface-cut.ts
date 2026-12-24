export type CutVec = [number, number, number];
export type CutView = "front" | "back" | "left" | "right" | "top" | "bottom";
export type CutPreviewView = CutView | "iso";
export type CutBounds = { min: CutVec; max: CutVec };
export type CutReceipt = {
  previewId: string;
  assetId: string;
  revision: number;
  sourceFaces: number;
  resultFaces: number;
  view: CutPreviewView;
  previewPng: string;
  sourcePreviewPng: string;
  expiresAt: string;
  anchorCompensationM: CutVec;
};
const views = ["front", "back", "left", "right", "top", "bottom", "iso"];
// Absolute transport safety limit. The deployment-specific source cap is independently
// enforced by the server capability; do not infer that a dense asset is eligible.
const MAX_RECEIPT_TRIANGLES = 1_000_000;
const vec = (value: unknown): value is CutVec =>
  Array.isArray(value) &&
  value.length === 3 &&
  value.every((n) => typeof n === "number" && Number.isFinite(n));
const record = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);
const decodedBytes = (value: string) =>
  (value.length * 3) / 4 -
  (value.endsWith("==") ? 2 : value.endsWith("=") ? 1 : 0);
const validPng = (value: unknown): value is string => {
  if (
    typeof value !== "string" ||
    value.length < 32 ||
    value.length > 4 * 1024 * 1024 ||
    value.length % 4 !== 0 ||
    decodedBytes(value) > 3 * 1024 * 1024 ||
    !/^iVBORw0KGgo[A-Za-z0-9+/]*={0,2}$/u.test(value)
  )
    return false;
  // Check the first IHDR before invoking the browser image decoder.
  const header = atob(value.slice(0, 32));
  const uint32 = (offset: number) =>
    header.charCodeAt(offset) * 0x1000000 +
    header.charCodeAt(offset + 1) * 0x10000 +
    header.charCodeAt(offset + 2) * 0x100 +
    header.charCodeAt(offset + 3);
  return (
    header.slice(12, 16) === "IHDR" &&
    uint32(8) === 13 &&
    uint32(16) === 1000 &&
    uint32(20) === 700
  );
};
const uuid = (value: unknown): value is string =>
  typeof value === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu.test(
    value,
  );

export function cutCapability(value: unknown): CutBounds | undefined {
  if (!record(value) || value.enabled !== true) return;
  const { boundsMinM: min, boundsMaxM: max } = value;
  if (
    vec(min) &&
    vec(max) &&
    min.every(
      (n, i) => n <= max[i] && Math.abs(n) <= 20 && Math.abs(max[i]) <= 20,
    ) &&
    min.some((n, i) => n < max[i])
  )
    return { min, max };
}

/** Authored metres, no scene-space inference. Empty fields never coerce to zero. */
export function cutBox(
  minFields: string[],
  maxFields: string[],
  bounds: CutBounds,
): CutBounds | undefined {
  const parse = (fields: string[]) =>
    fields.map((s) => (s.trim() === "" ? NaN : Number(s)));
  const min = parse(minFields),
    max = parse(maxFields);
  if (!vec(min) || !vec(max)) return;
  if (
    !min.every(
      (n, i) =>
        Math.abs(n) <= 20 &&
        Math.abs(max[i]) <= 20 &&
        max[i] - n >= 0.0001 - 1e-12 &&
        n < bounds.max[i] &&
        max[i] > bounds.min[i],
    )
  )
    return;
  if (min.every((n, i) => n <= bounds.min[i] && max[i] >= bounds.max[i]))
    return;
  return { min, max };
}

export function cutReceipt(
  value: unknown,
  assetId: string,
  revision: number,
  view: CutPreviewView,
  now = Date.now(),
): CutReceipt | undefined {
  if (!record(value)) return;
  if (
    !uuid(value.previewId) ||
    value.assetId !== assetId ||
    value.revision !== revision ||
    value.view !== view ||
    !views.includes(view) ||
    typeof value.sourceFaces !== "number" ||
    !Number.isSafeInteger(value.sourceFaces) ||
    value.sourceFaces < 1 ||
    value.sourceFaces > MAX_RECEIPT_TRIANGLES ||
    typeof value.resultFaces !== "number" ||
    !Number.isSafeInteger(value.resultFaces) ||
    value.resultFaces < 1 ||
    value.resultFaces > MAX_RECEIPT_TRIANGLES ||
    !vec(value.anchorCompensationM) ||
    typeof value.expiresAt !== "string" ||
    !Number.isFinite(Date.parse(value.expiresAt)) ||
    Date.parse(value.expiresAt) <= now ||
    !validPng(value.previewPng) ||
    !validPng(value.sourcePreviewPng) ||
    decodedBytes(value.previewPng) + decodedBytes(value.sourcePreviewPng) >
      3.5 * 1024 * 1024
  )
    return;
  return value as CutReceipt;
}
export function cutApplied(value: unknown, assetId: string, revision: number) {
  return (
    record(value) &&
    value.id === assetId &&
    typeof value.revision === "number" &&
    Number.isSafeInteger(value.revision) &&
    value.revision === revision + 1
  );
}

// Orthographic camera axes match Render ANGLES and Y-up camera up vectors.
// Schematic is normalized model bounds, not a ray cast or a rendered pixel selection.
const projectionAxes: Record<
  CutView,
  [number, number, number, number, number]
> = {
  front: [0, 1, 2, 1, -1],
  back: [0, 1, 2, -1, -1],
  right: [2, 1, 0, -1, -1],
  left: [2, 1, 0, 1, -1],
  top: [0, 2, 1, 1, 1],
  bottom: [0, 2, 1, -1, 1],
};
export function projectCutBox(
  view: CutView,
  start: [number, number],
  end: [number, number],
  bounds: CutBounds,
): CutBounds | undefined {
  const [u, v, d, us, vs] = projectionAxes[view];
  if (![...start, ...end].every((n) => Number.isFinite(n) && n >= 0 && n <= 1))
    return;
  const min = [...bounds.min] as CutVec,
    max = [...bounds.max] as CutVec;
  for (const [axis, coordinate, sign] of [
    [u, 0, us],
    [v, 1, vs],
  ] as const) {
    const extent = max[axis] - min[axis];
    if (extent <= 0) return;
    const at = (n: number) => min[axis] + extent * (sign > 0 ? n : 1 - n);
    const a = at(start[coordinate]),
      b = at(end[coordinate]);
    min[axis] = Math.min(a, b);
    max[axis] = Math.max(a, b);
  }
  const pad = Math.max(0.001, (max[d] - min[d]) * 0.01);
  min[d] = Math.max(-20, min[d] - pad);
  max[d] = Math.min(20, max[d] + pad);
  if (min[d] >= bounds.min[d] || max[d] <= bounds.max[d]) return;
  return cutBox(min.map(String), max.map(String), bounds);
}

/** Visualize current region against the bounds schematic, never the protected model image. */
export function cutSchematicRect(
  view: CutView,
  box: CutBounds,
  bounds: CutBounds,
): [[number, number], [number, number]] | undefined {
  const [u, v, , us, vs] = projectionAxes[view];
  const unit = (axis: number, n: number, sign: number) => {
    const extent = bounds.max[axis] - bounds.min[axis];
    if (extent <= 0) return NaN;
    const value = (n - bounds.min[axis]) / extent;
    return Math.min(1, Math.max(0, sign > 0 ? value : 1 - value));
  };
  const a: [number, number] = [
    unit(u, box.min[u], us),
    unit(v, box.min[v], vs),
  ];
  const b: [number, number] = [
    unit(u, box.max[u], us),
    unit(v, box.max[v], vs),
  ];
  return [...a, ...b].every(Number.isFinite) ? [a, b] : undefined;
}
