export const MAX_IMAGE_BYTES = 20_000_000;
export const MAX_VIDEO_BYTES = 200_000_000;
export const MAX_MULTI_IMAGE_COUNT = 16;
export const MAX_MULTI_IMAGE_BYTES = 100 * 1024 * 1024;
export const MAX_MULTI_IMAGE_PIXELS = 64 * 1024 * 1024;

export type MediaLimits = {
  imageMaxBytes: number;
  videoMaxBytes: number;
  videoMaxSeconds: number;
};
export function mediaLimits(
  value?: Partial<MediaLimits>,
): MediaLimits | undefined {
  if (
    !value ||
    !Number.isSafeInteger(value.videoMaxSeconds) ||
    value.videoMaxSeconds! < 1 ||
    value.videoMaxSeconds! > 180 ||
    !Number.isSafeInteger(value.imageMaxBytes) ||
    !Number.isSafeInteger(value.videoMaxBytes) ||
    value.imageMaxBytes! < 1_000_000 ||
    value.imageMaxBytes! > MAX_IMAGE_BYTES ||
    value.imageMaxBytes! % 1_000_000 !== 0 ||
    value.videoMaxBytes! < 1_000_000 ||
    value.videoMaxBytes! > MAX_VIDEO_BYTES ||
    value.videoMaxBytes! % 1_000_000 !== 0
  )
    return;
  return {
    imageMaxBytes: value.imageMaxBytes!,
    videoMaxBytes: value.videoMaxBytes!,
    videoMaxSeconds: value.videoMaxSeconds!,
  };
}
export function mediaSizeValid(
  size: number,
  video: boolean,
  policy?: MediaLimits,
) {
  return (
    !!policy &&
    Number.isSafeInteger(size) &&
    size > 0 &&
    size <= (video ? policy.videoMaxBytes : policy.imageMaxBytes)
  );
}
export function videoDurationValid(duration: number, policy?: MediaLimits) {
  return (
    !!policy &&
    Number.isFinite(duration) &&
    duration > 0 &&
    duration <= policy.videoMaxSeconds
  );
}
export type MultiImageLimits = {
  maxImages: number;
  maxBytes: number;
  maxImageBytes: number;
};

export function multiImageLimits(
  features?: {
    multiImageGeneration?: boolean;
    multiImageMaxImages?: number;
    multiImageMaxBytes?: number;
  },
  policy?: MediaLimits,
): MultiImageLimits | undefined {
  if (
    !policy ||
    features?.multiImageGeneration !== true ||
    !Number.isSafeInteger(features.multiImageMaxImages) ||
    features.multiImageMaxImages! < 2 ||
    features.multiImageMaxImages! > MAX_MULTI_IMAGE_COUNT ||
    !Number.isSafeInteger(features.multiImageMaxBytes) ||
    features.multiImageMaxBytes! <= 0 ||
    features.multiImageMaxBytes! !==
      Math.min(
        MAX_MULTI_IMAGE_BYTES,
        policy.imageMaxBytes * features.multiImageMaxImages!,
      )
  )
    return;
  return {
    maxImages: features.multiImageMaxImages!,
    maxBytes: features.multiImageMaxBytes!,
    maxImageBytes: policy.imageMaxBytes,
  };
}
export function multiImageBoundsIssue(
  photos: readonly Pick<File, "size">[],
  limits: MultiImageLimits,
  allowIncomplete = false,
): "count" | "size" | undefined {
  if (
    (!allowIncomplete && photos.length < 2) ||
    photos.length > limits.maxImages
  )
    return "count";
  if (
    photos.some((file) => file.size <= 0 || file.size > limits.maxImageBytes) ||
    photos.reduce((sum, file) => sum + file.size, 0) > limits.maxBytes
  )
    return "size";
}

export function multiImageIssue(
  photos: readonly Pick<File, "name" | "size" | "type">[],
  limits: MultiImageLimits,
  allowIncomplete = false,
): "count" | "size" | "type" | undefined {
  const bounds = multiImageBoundsIssue(photos, limits, allowIncomplete);
  if (bounds) return bounds;
  if (
    photos.some(
      (file) =>
        !/\.(png|jpe?g)$/i.test(file.name) &&
        !["image/png", "image/jpeg"].includes(file.type),
    )
  )
    return "type";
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
