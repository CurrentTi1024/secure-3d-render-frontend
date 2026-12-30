/**
 * Browser playback positions and compositor presentation timestamps are
 * different clocks. Provider PTS are relative integer microseconds.
 */
type Timeline = {
  framePtsUs: readonly number[];
  durationUs: number;
};
export type VideoPresentation = {
  mediaTime: number;
  playbackTime: number;
  presentationTime: number;
};
export type PendingVideoSeek = {
  playbackTime: number;
  startedAt: number;
  completedAt?: number;
};

function relativeUs(origin: number, time: number): number {
  return Math.round((time - origin) * 1_000_000);
}

function frameAtUs(timeline: Timeline, relative: number): number | undefined {
  if (
    !Number.isFinite(relative) ||
    relative < 0 ||
    relative >= timeline.durationUs ||
    !timeline.framePtsUs.length
  )
    return;
  let lo = 0;
  let hi = timeline.framePtsUs.length;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (timeline.framePtsUs[mid] <= relative) lo = mid;
    else hi = mid;
  }
  return lo;
}

/**
 * A presented sample may differ by one microsecond when the browser and
 * provider separately round timestamps relative to the first sample.
 * Prefer the actual neighboring PTS rather than incorrectly flooring one
 * microsecond before its boundary. Ordinary timeline lookup remains a floor.
 */
export function presentedFrameIndex(
  timeline: Timeline,
  origin: number,
  mediaTime: number,
): number | undefined {
  const relative = relativeUs(origin, mediaTime);
  if (relative === -1 && timeline.framePtsUs[0] === 0) return 0;
  const lo = frameAtUs(timeline, relative);
  if (lo === undefined) return;
  const current = timeline.framePtsUs[lo];
  const next = timeline.framePtsUs[lo + 1];
  if (
    next !== undefined &&
    next - relative <= 1 &&
    next - relative < relative - current
  )
    return lo + 1;
  return lo;
}

export function samePlaybackTime(a: number, b: number): boolean {
  // Compare at the provider timestamp's resolution, not with exact binary
  // floating-point equality of DOM media time.
  return (
    Number.isFinite(a) &&
    Number.isFinite(b) &&
    Math.abs(Math.round(a * 1_000_000) - Math.round(b * 1_000_000)) <= 1
  );
}

/**
 * A seek may present its new sample before or after the seeked DOM event.
 * Never discard an already verified presentation when seeking arrives late.
 * Reject unrelated callbacks, and do not infer a presented PTS merely from
 * currentTime. An actual compositor sample that matches the target interval
 * qualifies regardless of callback/event ordering; a fresh sample presented
 * after the seek starts is authoritative when the browser picks a neighbor.
 */
export function seekPresentation(
  timeline: Timeline,
  origin: number,
  seek: PendingVideoSeek,
  presented: VideoPresentation,
): number | undefined {
  const requestedUs = relativeUs(origin, seek.playbackTime);
  // Seeking the end of a video displays the last sample. Allow this playback
  // position, while still requiring an observed sample within the timeline.
  const target = frameAtUs(
    timeline,
    Math.max(0, Math.min(timeline.durationUs - 1, requestedUs)),
  );
  const actual = presentedFrameIndex(timeline, origin, presented.mediaTime);
  if (actual === undefined || target === undefined) return;

  // Also handles seeking within the same already-presented video frame:
  // Chromium need not submit another compositor frame for an unchanged sample.
  if (target === actual) return presented.mediaTime;

  // A newly submitted sample at this exact seek position is stronger
  // evidence than arithmetic prediction (e.g. decoder chooses next sample).
  // An older presentation notification arriving late is never accepted here.
  if (
    seek.completedAt !== undefined &&
    samePlaybackTime(presented.playbackTime, seek.playbackTime) &&
    presented.presentationTime >= seek.startedAt &&
    // If the valid presentation predates seeked, accept only the nearby
    // sample a decoder can report at a seek boundary, never a distant stale
    // frame. A compositor submission after seeked is directly authoritative.
    (presented.presentationTime >= seek.completedAt ||
      Math.abs(actual - target) <= 1)
  )
    return presented.mediaTime;
}
