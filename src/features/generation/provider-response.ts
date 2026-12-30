/** Provider response metadata may evolve independently from Workbench.
 * Check declared mandatory fields but ignore unrelated additive keys.
 * Callers still validate each security/identity field's value and explicitly
 * project canonical request objects; never forward the extra provider fields.
 */
export function hasRequiredFields(value: unknown, required: string[]) {
  return (
    !!value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    required.every((key) => Object.hasOwn(value, key))
  );
}

const trackingReasons = [
  "INSUFFICIENT_VALID_FRAMES",
  "TRACKING_LOST",
  "INSUFFICIENT_VIEW_COVERAGE",
] as const;
export type TrackingReason =
  | (typeof trackingReasons)[number]
  | "VIDEO_TRACKING_INCOMPLETE";

/**
 * Unknown upstream failure reasons should keep a playable propagation preview
 * useful rather than converting an otherwise valid incomplete result to failure.
 * Do not display arbitrary messages as if they were trusted local UI codes.
 */
export function trackingReason(
  value: unknown,
  validFrameCount: number,
): TrackingReason | undefined {
  if (typeof value !== "string" || !value.trim()) return undefined;
  if (value === "INSUFFICIENT_VALID_FRAMES" && validFrameCount >= 16)
    return undefined;
  return (
    trackingReasons.find((reason) => reason === value) ??
    "VIDEO_TRACKING_INCOMPLETE"
  );
}
