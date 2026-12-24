import type { CutSource } from "./surface-cut";

export type CutPoint = [number, number];
export type CutBox = [number, number, number, number];
export type CutShape = "rectangle" | "ellipse" | "polygon";
export type CutSelection =
  | { shape: "rectangle" | "ellipse"; bbox: CutBox }
  | { shape: "polygon"; points: CutPoint[] };

export const CUT_WIDTH = 1000;
export const CUT_HEIGHT = 700;
export const MAX_CUT_POINTS = 64;
const EPS = 1e-9;
const clamp = (n: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, n));
const round = (n: number) => Number(n.toFixed(7));
export const cutPoint = (x: number, y: number): CutPoint => [
  round(clamp(x)),
  round(clamp(y)),
];
export const cutPixelDistance = (a: CutPoint, b: CutPoint) =>
  Math.hypot((a[0] - b[0]) * CUT_WIDTH, (a[1] - b[1]) * CUT_HEIGHT);
function coordinate(p: unknown): p is CutPoint {
  return (
    Array.isArray(p) &&
    p.length === 2 &&
    p.every(
      (n) => typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 1,
    )
  );
}
export function selectionBox(selection: CutSelection): CutBox {
  if (selection.shape !== "polygon") return selection.bbox;
  return [
    Math.min(...selection.points.map((p) => p[0])),
    Math.min(...selection.points.map((p) => p[1])),
    Math.max(...selection.points.map((p) => p[0])),
    Math.max(...selection.points.map((p) => p[1])),
  ];
}
export function boxFromPoints(
  a: CutPoint,
  b: CutPoint,
  circle = false,
): CutBox {
  let end = b;
  if (circle) {
    const sx = Math.sign(b[0] - a[0]) || 1,
      sy = Math.sign(b[1] - a[1]) || 1;
    const size = Math.min(
      Math.max(
        Math.abs(b[0] - a[0]) * CUT_WIDTH,
        Math.abs(b[1] - a[1]) * CUT_HEIGHT,
      ),
      CUT_WIDTH * (sx > 0 ? 1 - a[0] : a[0]),
      CUT_HEIGHT * (sy > 0 ? 1 - a[1] : a[1]),
    );
    end = cutPoint(
      a[0] + (sx * size) / CUT_WIDTH,
      a[1] + (sy * size) / CUT_HEIGHT,
    );
  }
  return [
    round(Math.min(a[0], end[0])),
    round(Math.min(a[1], end[1])),
    round(Math.max(a[0], end[0])),
    round(Math.max(a[1], end[1])),
  ];
}
const orient = (a: CutPoint, b: CutPoint, c: CutPoint) =>
  (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const onSegment = (a: CutPoint, b: CutPoint, p: CutPoint) =>
  Math.abs(orient(a, b, p)) <= EPS &&
  p[0] >= Math.min(a[0], b[0]) - EPS &&
  p[0] <= Math.max(a[0], b[0]) + EPS &&
  p[1] >= Math.min(a[1], b[1]) - EPS &&
  p[1] <= Math.max(a[1], b[1]) + EPS;
const segmentsCross = (a: CutPoint, b: CutPoint, c: CutPoint, d: CutPoint) => {
  const x = orient(a, b, c),
    y = orient(a, b, d),
    z = orient(c, d, a),
    w = orient(c, d, b);
  return (
    (x * y < 0 && z * w < 0) ||
    onSegment(a, b, c) ||
    onSegment(a, b, d) ||
    onSegment(c, d, a) ||
    onSegment(c, d, b)
  );
};
// Reject degenerate edges, repeated non-adjacent points, and any crossing before preview.
// The backend remains authoritative for actual model intersection and triangle quality.
export function simplePolygon(points: CutPoint[], closed: boolean): boolean {
  if (
    points.length > MAX_CUT_POINTS ||
    (closed && points.length < 3) ||
    points.some((p) => !coordinate(p))
  )
    return false;
  const n = points.length,
    edges = closed ? n : n - 1;
  for (let i = 0; i < edges; i++) {
    const a = points[i],
      b = points[(i + 1) % n];
    if (cutPixelDistance(a, b) < 2 - 1e-4) return false;
    if (i > 0 || closed) {
      const prev = points[(i + n - 1) % n];
      // Reject immediate backtracking/overlap, allow ordinary collinear forward edges.
      if (
        Math.abs(orient(prev, a, b)) <= EPS &&
        (onSegment(prev, a, b) || onSegment(a, b, prev))
      )
        return false;
    }
    for (let j = i + 1; j < edges; j++) {
      if (j === i + 1 || (closed && i === 0 && j === edges - 1)) continue;
      if (segmentsCross(a, b, points[j], points[(j + 1) % n])) return false;
    }
  }
  if (!closed) return true;
  const area =
    (Math.abs(
      points.reduce((sum, a, i) => {
        const b = points[(i + 1) % n];
        return sum + a[0] * b[1] - a[1] * b[0];
      }, 0),
    ) *
      CUT_WIDTH *
      CUT_HEIGHT) /
    2;
  return area >= 4 - 1e-5;
}
export function validSelection(
  selection?: CutSelection,
): selection is CutSelection {
  if (!selection) return false;
  if (selection.shape === "polygon")
    return simplePolygon(selection.points, true);
  const [l, t, r, b] = selection.bbox;
  return (
    coordinate([l, t]) &&
    coordinate([r, b]) &&
    (r - l) * CUT_WIDTH >= 2 - 1e-4 &&
    (b - t) * CUT_HEIGHT >= 2 - 1e-4
  );
}
export function moveSelection(
  selection: CutSelection,
  dx: number,
  dy: number,
): CutSelection {
  const [l, t, r, b] = selectionBox(selection),
    x = clamp(dx, -l, 1 - r),
    y = clamp(dy, -t, 1 - b);
  if (selection.shape === "polygon")
    return {
      shape: "polygon",
      points: selection.points.map((p) => cutPoint(p[0] + x, p[1] + y)),
    };
  return {
    shape: selection.shape,
    bbox: [round(l + x), round(t + y), round(r + x), round(b + y)],
  };
}
export function resizeSelection(
  selection: CutSelection,
  handle: string,
  point: CutPoint,
  circle: boolean,
): CutSelection {
  if (selection.shape === "polygon") {
    const i = Number(handle.slice(1));
    return {
      shape: "polygon",
      points: selection.points.map((p, k) => (i === k ? point : p)),
    };
  }
  const [l, t, r, b] = selection.bbox;
  const anchor: CutPoint = [
    handle.includes("w") ? r : l,
    handle.includes("n") ? b : t,
  ];
  return {
    shape: selection.shape,
    bbox: boxFromPoints(anchor, point, selection.shape === "ellipse" && circle),
  };
}
export const selectionWidthHeightMm = (
  selection: CutSelection,
  source: CutSource,
) => {
  const [l, t, r, b] = selectionBox(selection),
    span = source.spanM * 1000;
  return [((r - l) * span * CUT_WIDTH) / CUT_HEIGHT, (b - t) * span] as const;
};
// The SVG's actual viewBox CTM handles device-pixel-ratio, CSS scaling and letterboxing.
// Begin gestures only inside the rendered raster. Once captured, clamp drags to its edge.
export function rasterPointer(
  svg: SVGSVGElement,
  clientX: number,
  clientY: number,
  captured = false,
): CutPoint | undefined {
  const transform = svg.getScreenCTM();
  if (!transform) return;
  const p = svg.createSVGPoint();
  p.x = clientX;
  p.y = clientY;
  const q = p.matrixTransform(transform.inverse()),
    x = q.x / CUT_WIDTH,
    y = q.y / CUT_HEIGHT;
  if (
    !Number.isFinite(x) ||
    !Number.isFinite(y) ||
    (!captured && (x < -EPS || x > 1 + EPS || y < -EPS || y > 1 + EPS))
  )
    return;
  return cutPoint(x, y);
}
