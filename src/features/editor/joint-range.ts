/** Chromium range input serializes binary64 limits to ~15 significant digits.
 * Snap only representational drift at the boundary; reject real overshoot. */
export function normalizeJointSlider(
  value: number,
  lower: number,
  upper: number,
): number | undefined {
  if (
    !Number.isFinite(value) ||
    !Number.isFinite(lower) ||
    !Number.isFinite(upper) ||
    lower > upper
  )
    return undefined;
  if (value < lower)
    return lower - value <= 8 * Number.EPSILON * Math.max(1, Math.abs(lower))
      ? lower
      : undefined;
  if (value > upper)
    return value - upper <= 8 * Number.EPSILON * Math.max(1, Math.abs(upper))
      ? upper
      : undefined;
  return value;
}
