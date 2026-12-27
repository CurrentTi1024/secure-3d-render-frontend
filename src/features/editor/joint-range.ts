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
  const distanceLower = Math.abs(value - lower);
  const distanceUpper = Math.abs(value - upper);
  const nearLower =
    distanceLower <= 8 * Number.EPSILON * Math.max(1, Math.abs(lower));
  const nearUpper =
    distanceUpper <= 8 * Number.EPSILON * Math.max(1, Math.abs(upper));
  // Native range values can round just inside OR just outside authored limits.
  // If both limits are within machine precision, choose the nearer one.
  if (nearLower && (!nearUpper || distanceLower <= distanceUpper)) return lower;
  if (nearUpper) return upper;
  if (value < lower || value > upper) return undefined;
  return value;
}
