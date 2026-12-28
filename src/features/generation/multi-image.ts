export const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
export const MAX_MULTI_IMAGE_BYTES = 100 * 1024 * 1024;
export const MAX_MULTI_IMAGE_PIXELS = 64 * 1024 * 1024;

export type MultiImageLimits = { maxImages: number; maxBytes: number };

export function multiImageLimits(features?: {
  multiImageGeneration?: boolean;
  multiImageMaxImages?: number;
  multiImageMaxBytes?: number;
}): MultiImageLimits | undefined {
  if (
    features?.multiImageGeneration !== true ||
    !Number.isSafeInteger(features.multiImageMaxImages) ||
    features.multiImageMaxImages! < 2 ||
    features.multiImageMaxImages! > 8 ||
    !Number.isSafeInteger(features.multiImageMaxBytes) ||
    features.multiImageMaxBytes! <= 0 ||
    features.multiImageMaxBytes! > MAX_MULTI_IMAGE_BYTES
  )
    return;
  return {
    maxImages: features.multiImageMaxImages!,
    maxBytes: features.multiImageMaxBytes!,
  };
}
export function multiImageIssue(
  photos: readonly Pick<File, "name" | "size" | "type">[],
  limits: MultiImageLimits,
  allowIncomplete = false,
): "count" | "size" | "type" | undefined {
  if (
    (!allowIncomplete && photos.length < 2) ||
    photos.length > limits.maxImages
  )
    return "count";
  if (
    photos.some(
      (file) =>
        !/\.(png|jpe?g)$/i.test(file.name) ||
        (file.type && !["image/png", "image/jpeg"].includes(file.type)),
    )
  )
    return "type";
  if (
    photos.some((file) => file.size <= 0 || file.size > MAX_IMAGE_BYTES) ||
    photos.reduce((sum, file) => sum + file.size, 0) > limits.maxBytes
  )
    return "size";
}

export function multiPixelLimit(
  dimensions: readonly { width: number; height: number }[],
) {
  return (
    dimensions.every(
      (d) =>
        Number.isSafeInteger(d.width) &&
        Number.isSafeInteger(d.height) &&
        d.width > 0 &&
        d.height > 0 &&
        d.width <= 8192 &&
        d.height <= 8192 &&
        d.width * d.height <= 16_777_216,
    ) &&
    dimensions.reduce((sum, { width, height }) => sum + width * height, 0) <=
      MAX_MULTI_IMAGE_PIXELS
  );
}
