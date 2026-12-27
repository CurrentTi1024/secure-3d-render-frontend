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
// Server-authenticated stateless recipe. Do not parse or trust its payload.
const signedPreview = (value: unknown): value is string =>
  typeof value === "string" &&
  value.length <= 16_384 &&
  /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/u.test(value);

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

export function cutReceipt(
  value: unknown,
  assetId: string,
  revision: number,
  view: CutPreviewView,
  now = Date.now(),
): CutReceipt | undefined {
  if (!record(value)) return;
  if (
    !signedPreview(value.previewId) ||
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

export type CutSource = {
  assetId: string;
  revision: number;
  view: CutView;
  projectionId: string;
  width: 1000;
  height: 700;
  spanM: number;
  centerM: CutVec;
  right: CutVec;
  up: CutVec;
  depthMaxMm: number;
  imagePng: string;
  boundsMinM: CutVec;
  boundsMaxM: CutVec;
};

const dot = (a: CutVec, b: CutVec) => a.reduce((n, v, i) => n + v * b[i], 0);
export function cutSource(
  value: unknown,
  assetId: string,
  revision: number,
  view: CutView,
): CutSource | undefined {
  if (
    !record(value) ||
    value.assetId !== assetId ||
    value.revision !== revision ||
    value.view !== view ||
    !views.includes(view) ||
    value.width !== 1000 ||
    value.height !== 700 ||
    typeof value.projectionId !== "string" ||
    !/^[a-f0-9]{64}$/u.test(value.projectionId) ||
    typeof value.spanM !== "number" ||
    !Number.isFinite(value.spanM) ||
    value.spanM <= 0 ||
    value.spanM > 80 ||
    typeof value.depthMaxMm !== "number" ||
    !Number.isFinite(value.depthMaxMm) ||
    value.depthMaxMm < 0.1 ||
    value.depthMaxMm > 40000 ||
    !vec(value.centerM) ||
    !vec(value.right) ||
    !vec(value.up) ||
    Math.abs(dot(value.right, value.right) - 1) > 1e-5 ||
    Math.abs(dot(value.up, value.up) - 1) > 1e-5 ||
    Math.abs(dot(value.right, value.up)) > 1e-5 ||
    !cutCapability({
      enabled: true,
      boundsMinM: value.boundsMinM,
      boundsMaxM: value.boundsMaxM,
    }) ||
    !validPng(value.imagePng)
  )
    return;
  return value as CutSource;
}
