import { orthographicViews } from "./workshop-flow.ts";

export const previewViews = [
  ...orthographicViews,
  ["iso", "等角視圖"],
] as const;
export type OrthoView = (typeof orthographicViews)[number][0];
export type PreviewView = (typeof previewViews)[number][0];

// Older stored assets may lack view metadata. An explicit array is authoritative:
// do not guess an isometric view for a legacy asset or request unknown views.
export function availablePreviewViews(value?: readonly unknown[] | null) {
  return value === undefined
    ? orthographicViews
    : previewViews.filter(([id]) => Array.isArray(value) && value.includes(id));
}
export function adjacentPreviewView(
  ids: readonly PreviewView[],
  current: PreviewView,
  direction: number,
): PreviewView | undefined {
  const index = ids.indexOf(current);
  if (index < 0 || !ids.length) return undefined;
  return ids[(index + Math.sign(direction) + ids.length) % ids.length];
}
