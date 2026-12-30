/** Browser-owned video prompt snapshots. No provider mutation or revision is needed. */
export type Point = { x: number; y: number; positive: boolean };
export type VideoPrompt = { frameIndex: number; points: Point[] };
export const MAX_VIDEO_KEYFRAMES = 64;
export const MAX_VIDEO_POINTS = 64;

export function replaceFramePrompt(
  prompts: VideoPrompt[],
  frameIndex: number,
  points: Point[],
): VideoPrompt[] {
  const otherFrames = prompts.filter(
    (frame) => frame.frameIndex !== frameIndex,
  );
  // An incomplete (negative-only) draft stays in the focused UI, never in the
  // provider snapshot. Clearing a frame also removes it from the snapshot.
  if (!points.some((point) => point.positive)) return otherFrames;
  // Draft annotation can exceed the existing provider wire cap. Validate the
  // complete snapshot at API submission; do not discard marks while editing.
  return [
    ...otherFrames,
    { frameIndex, points: points.map((point) => ({ ...point })) },
  ].sort((a, b) => a.frameIndex - b.frameIndex);
}

export function validVideoPrompts(
  prompts: VideoPrompt[],
  frameCount: number,
): boolean {
  return (
    Array.isArray(prompts) &&
    prompts.length > 0 &&
    prompts.length <= MAX_VIDEO_KEYFRAMES &&
    prompts.every(
      (frame, index) =>
        !!frame &&
        Number.isSafeInteger(frame.frameIndex) &&
        frame.frameIndex >= 0 &&
        frame.frameIndex < frameCount &&
        (index === 0 || frame.frameIndex > prompts[index - 1].frameIndex) &&
        Array.isArray(frame.points) &&
        frame.points.length > 0 &&
        frame.points.length <= MAX_VIDEO_POINTS &&
        frame.points.some((point) => point?.positive === true) &&
        frame.points.every(
          (point) =>
            !!point &&
            typeof point.positive === "boolean" &&
            Number.isFinite(point.x) &&
            point.x >= 0 &&
            point.x <= 1 &&
            Number.isFinite(point.y) &&
            point.y >= 0 &&
            point.y <= 1,
        ),
    )
  );
}

export const validPropagationId = (id: unknown): id is string =>
  typeof id === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u.test(
    id,
  );
