// Policy values are effective backend values; the browser never recalculates
// an independent business maximum or assumes a fixed allowed format list.
export type MediaFileType = { mimeType: string; extensions: readonly string[] };
export type MediaLimits = {
  imageMaxBytes: number;
  videoMaxBytes: number;
  videoMaxSeconds: number;
  imageFileTypes: readonly MediaFileType[];
  videoFileTypes: readonly MediaFileType[];
};
export const MAX_MULTI_IMAGE_PIXELS = 64 * 1024 * 1024;
const positiveInteger = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value > 0;

function validTypes(value: unknown, prefix: string): value is MediaFileType[] {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.every(
      (item) =>
        item &&
        typeof item.mimeType === "string" &&
        item.mimeType.startsWith(prefix + "/") &&
        /^[a-z0-9]+\/[a-z0-9.+-]+$/.test(item.mimeType) &&
        Array.isArray(item.extensions) &&
        item.extensions.length > 0 &&
        item.extensions.every(
          (ext: unknown) =>
            typeof ext === "string" && /^\.[a-z0-9]+$/.test(ext),
        ),
    ) &&
    new Set(value.map((item) => item.mimeType)).size === value.length
  );
}
export function mediaLimits(
  value?: Partial<MediaLimits>,
): MediaLimits | undefined {
  if (
    !value ||
    !positiveInteger(value.imageMaxBytes) ||
    !positiveInteger(value.videoMaxBytes) ||
    !positiveInteger(value.videoMaxSeconds) ||
    !validTypes(value.imageFileTypes, "image") ||
    !validTypes(value.videoFileTypes, "video")
  )
    return;
  return {
    imageMaxBytes: value.imageMaxBytes,
    videoMaxBytes: value.videoMaxBytes,
    videoMaxSeconds: value.videoMaxSeconds,
    imageFileTypes: value.imageFileTypes,
    videoFileTypes: value.videoFileTypes,
  };
}
export function acceptMediaTypes(types: readonly MediaFileType[] = []) {
  return [...new Set(types.flatMap((t) => [t.mimeType, ...t.extensions]))].join(
    ",",
  );
}
export function mediaTypesLabel(types: readonly MediaFileType[] = []) {
  return [...new Set(types.flatMap((t) => t.extensions))].join(" / ");
}
export function mediaTypeAllowed(
  type: string,
  types: readonly MediaFileType[],
) {
  return types.some((t) => t.mimeType === type);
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
  imageFileTypes: readonly MediaFileType[];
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
    !positiveInteger(features.multiImageMaxImages) ||
    features.multiImageMaxImages < 2 ||
    !positiveInteger(features.multiImageMaxBytes)
  )
    return;
  return {
    maxImages: features.multiImageMaxImages!,
    maxBytes: features.multiImageMaxBytes!,
    maxImageBytes: policy.imageMaxBytes,
    imageFileTypes: policy.imageFileTypes,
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
    photos.some((file) => !mediaTypeAllowed(file.type, limits.imageFileTypes))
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
