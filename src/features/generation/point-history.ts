import type { Point } from "./video-prompts";

export type PointHistory = {
  past: Point[][];
  points: Point[];
  future: Point[][];
};
export const pointHistory = (points: Point[] = []): PointHistory => ({
  past: [],
  points,
  future: [],
});

export function editPoints(history: PointHistory, next: Point[]): PointHistory {
  if (next === history.points) return history;
  return { past: [...history.past, history.points], points: next, future: [] };
}
export function undoPoints(history: PointHistory): PointHistory {
  if (!history.past.length) return history;
  return {
    past: history.past.slice(0, -1),
    points: history.past.at(-1)!,
    future: [history.points, ...history.future],
  };
}
export function redoPoints(history: PointHistory): PointHistory {
  if (!history.future.length) return history;
  return {
    past: [...history.past, history.points],
    points: history.future[0],
    future: history.future.slice(1),
  };
}
// Hit-test screen distance rather than source pixels or normalized units so
// a marker remains equally easy to remove in landscape and portrait media.
export function erasePoint(
  points: Point[],
  x: number,
  y: number,
  width: number,
  height: number,
): Point[] {
  let selected = -1;
  let distance = 18;
  points.forEach((p, index) => {
    const d = Math.hypot((p.x - x) * width, (p.y - y) * height);
    if (d <= distance) {
      selected = index;
      distance = d;
    }
  });
  return selected === -1
    ? points
    : points.filter((_, index) => index !== selected);
}
