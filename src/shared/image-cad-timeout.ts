// Provider processing budget excludes pre-admission BUSY/backoff.
// The transport includes upload/response and network headroom.
export const DEFAULT_IMAGE_PROCESSING_SECONDS = 120;
export const IMAGE_TRANSPORT_HEADROOM_SECONDS = 45;
export function resolveImageProcessingSeconds(value: unknown): number {
  if (value === undefined || value === null || value === "")
    return DEFAULT_IMAGE_PROCESSING_SECONDS;
  if (typeof value === "string" && !/^[1-9][0-9]{0,3}$/u.test(value))
    throw new Error("Invalid Image2CAD processing timeout");
  if (typeof value !== "string" && typeof value !== "number")
    throw new Error("Invalid Image2CAD processing timeout");
  const seconds = Number(value);
  if (!Number.isInteger(seconds) || seconds < 1 || seconds > 900)
    throw new Error("Invalid Image2CAD processing timeout");
  return seconds;
}
export function imageCadInteractiveTimeoutMs(
  operation: "segment" | "propagate",
): number {
  const runtime =
    typeof window === "undefined" ? undefined : window.workshopDeployment;
  const value =
    operation === "segment"
      ? (runtime?.imageCadSegmentProcessingSeconds ??
        import.meta.env?.VITE_IMAGE_CAD_SEGMENT_TIMEOUT_SECONDS)
      : (runtime?.imageCadPropagateProcessingSeconds ??
        import.meta.env?.VITE_IMAGE_CAD_PROPAGATE_TIMEOUT_SECONDS);
  return (
    (resolveImageProcessingSeconds(value) + IMAGE_TRANSPORT_HEADROOM_SECONDS) *
    1000
  );
}
