import { imageCadInteractiveTimeoutMs } from "../../shared/image-cad-timeout";
import { presentedFrameIndex } from "./video-presentation";
import {
  normalizeWorkspaceName,
  workspaceNameProblem,
} from "../../shared/model-names";
import { sha256Blob } from "../../shared/browser-crypto";
import { postWorkshop, QueueRequestError } from "../../shared/stage-http";
import { requireJobReceipt } from "./queue-client";
import { normalizeSupportedMedia } from "./media-file";
import {
  hasRequiredFields,
  trackingReason,
  type TrackingReason,
} from "./provider-response";
import {
  mediaSizeValid,
  mediaTypeAllowed,
  type MediaLimits,
  multiImageIssue,
  multiPixelLimit,
  type MultiImageLimits,
} from "./multi-image";

import {
  validPropagationId,
  validVideoPrompts,
  type Point,
  type VideoPrompt,
} from "./video-prompts";
export type { Point, VideoPrompt } from "./video-prompts";
export type ImageSelection = {
  width: number;
  height: number;
  maskBase64: string;
};
export type FrameMask = {
  frameIndex: number;
  ptsUs: number;
  maskBase64: string;
};
export type VideoSession = {
  videoId: string;
  width: number;
  height: number;
  frameCount: number;
  framePtsUs: number[];
  durationUs: number;
  expiresAt: string;
  frameRateMode: "constant" | "variable";
  averageFps?: number;
};
export type VideoHit = {
  width: number;
  height: number;
  mask: FrameMask;
};
type FrameImage = FrameMask & {
  imageBase64: string;
  imageContentType: "image/jpeg" | "image/png";
};
type ValidatedFrame = FrameMask & {
  file: File;
  mediaSha256: string;
  maskSha256: string;
};
export type VideoSelection = {
  propagationId: string;
  width: number;
  height: number;
  frameCount: number;
  views: ValidatedFrame[];
};
export type Propagation = {
  propagationId: string;
  frameCount: number;
  validFrameCount: number;
  canGenerate: boolean;
  selected: FrameImage[];
  reasonCode?: string;
};
export type PropagationResult = {
  propagationId: string;
  validFrameCount: number;
  selection?: VideoSelection;
  reasonCode?: TrackingReason;
};
const mediaTimeout = 180_000;
const fail = (message: string): never => {
  throw new QueueRequestError(message, "error");
};
export function mediaIssue(
  file: Pick<File, "size" | "type">,
  video: boolean,
  policy?: MediaLimits,
) {
  return !policy || !mediaSizeValid(file.size, video, policy)
    ? "Media size exceeds the configured limit."
    : mediaTypeAllowed(
          file.type,
          video ? policy.videoFileTypes : policy.imageFileTypes,
        )
      ? ""
      : "Media file type is not enabled by the current upload policy.";
}
export const sha256 = sha256Blob;
export function nameSuffix(value: string) {
  const problem = workspaceNameProblem(value);
  if (problem)
    throw new QueueRequestError(
      problem === "required" ? "Invalid model name." : "MODEL_NAME_INVALID",
      "warning",
      422,
    );
  return normalizeWorkspaceName(value);
}
const jsonPart = (value: unknown) =>
  new Blob([JSON.stringify(value)], { type: "application/json" });
function maskValid(data: string, width: number, height: number) {
  try {
    if (
      typeof data !== "string" ||
      data.length > 2796204 ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(data)
    )
      return false;
    const raw = atob(data.slice(0, 44));
    if (
      raw.length < 29 ||
      !raw.startsWith("\x89PNG\r\n\x1a\n") ||
      raw.slice(12, 16) !== "IHDR"
    )
      return false;
    const u32 = (at: number) =>
      raw.charCodeAt(at) * 16777216 +
      raw.charCodeAt(at + 1) * 65536 +
      raw.charCodeAt(at + 2) * 256 +
      raw.charCodeAt(at + 3);
    return (
      u32(16) === width &&
      u32(20) === height &&
      raw.charCodeAt(24) === 8 &&
      raw.charCodeAt(25) === 0
    );
  } catch {
    return false;
  }
}
const dimensionsValid = (w: number, h: number) =>
  Number.isSafeInteger(w) &&
  Number.isSafeInteger(h) &&
  w > 0 &&
  h > 0 &&
  w <= 8192 &&
  h <= 8192 &&
  w * h <= 16777216;
function frameMaskValid(mask: FrameMask, session: VideoSession, image = false) {
  return (
    !!mask &&
    hasRequiredFields(mask, [
      "frameIndex",
      "ptsUs",
      "maskBase64",
      ...(image ? ["imageBase64", "imageContentType"] : []),
    ]) &&
    Number.isSafeInteger(mask.frameIndex) &&
    mask.frameIndex >= 0 &&
    mask.frameIndex < session.frameCount &&
    session.framePtsUs[mask.frameIndex] === mask.ptsUs &&
    maskValid(mask.maskBase64, session.width, session.height)
  );
}
// A tracked frame is never a screenshot of the MP4 preview. The provider
// returns the native source image and its corresponding mask. Validate before
// retaining, cap decoded pixels, and decode one image/mask at a time.
const VIDEO_FRAME_BYTES = 2 * 1024 * 1024;
const VIDEO_IMAGES_BYTES = 32 * 1024 * 1024;
function decodeFrameBytes(data: string): Uint8Array<ArrayBuffer> {
  if (
    typeof data !== "string" ||
    data.length === 0 ||
    data.length % 4 !== 0 ||
    data.length > Math.ceil(VIDEO_FRAME_BYTES / 3) * 4 ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(data)
  )
    return fail("Invalid tracked frames.");
  const size =
    (data.length / 4) * 3 -
    (data.endsWith("==") ? 2 : data.endsWith("=") ? 1 : 0);
  if (size <= 0 || size > VIDEO_FRAME_BYTES)
    return fail("Invalid tracked frames.");
  const decoded = atob(data);
  const bytes = new Uint8Array(size);
  for (let i = 0; i < size; i++) bytes[i] = decoded.charCodeAt(i);
  return bytes;
}
function frameDimensions(
  bytes: Uint8Array,
  mime: string,
): [number, number] | undefined {
  const u32 = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (mime === "image/png") {
    if (
      bytes.length < 33 ||
      bytes[24] !== 8 ||
      bytes[25] !== 2 ||
      ![137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82].every(
        (value, i) => bytes[i] === value,
      )
    )
      return;
    // RGB still image, not an animation nor a transparency-bearing frame.
    let p = 8;
    while (p <= bytes.length - 12) {
      const length = u32.getUint32(p);
      if (length > bytes.length - p - 12) return;
      const type = String.fromCharCode(...bytes.subarray(p + 4, p + 8));
      p += length + 12;
      if (type === "acTL" || type === "tRNS") return;
      if (type === "IEND")
        return length === 0 && p === bytes.length
          ? [u32.getUint32(16), u32.getUint32(20)]
          : undefined;
    }
    return;
  }
  if (
    mime !== "image/jpeg" ||
    bytes.length < 4 ||
    bytes[0] !== 255 ||
    bytes[1] !== 216 ||
    bytes[bytes.length - 2] !== 255 ||
    bytes[bytes.length - 1] !== 217
  )
    return;
  // Inspect the SOF before handing arbitrary data to a native decoder. JPEG
  // markers contain a big-endian segment length, inclusive of its own bytes.
  let p = 2;
  while (p < bytes.length) {
    if (bytes[p++] !== 255) return;
    while (bytes[p] === 255) p++;
    const marker = bytes[p++];
    if (
      marker === 0xda ||
      marker === 0xd9 ||
      marker === 0 ||
      p + 2 > bytes.length
    )
      return;
    const length = u32.getUint16(p);
    if (length < 2 || p + length > bytes.length) return;
    if (
      [
        0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce,
        0xcf,
      ].includes(marker)
    ) {
      if (length < 8 || bytes[p + 2] !== 8 || bytes[p + 7] !== 3) return;
      return [u32.getUint16(p + 5), u32.getUint16(p + 3)];
    }
    p += length;
  }
}
async function validateFrameBitmap(
  blob: Blob,
  width: number,
  height: number,
  mask: boolean,
  signal?: AbortSignal,
) {
  signal?.throwIfAborted();
  let bitmap: ImageBitmap | undefined;
  try {
    bitmap = await createImageBitmap(blob);
    signal?.throwIfAborted();
    if (bitmap.width !== width || bitmap.height !== height)
      return fail("Invalid tracked frames.");
    if (mask) {
      // Read a bounded stripe instead of materializing 16 full RGBA masks.
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = Math.min(height, 64);
      try {
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) return fail("Invalid tracked frames.");
        let nonempty = false;
        for (let y = 0; y < height; y += canvas.height) {
          signal?.throwIfAborted();
          const rows = Math.min(canvas.height, height - y);
          ctx.clearRect(0, 0, width, canvas.height);
          ctx.drawImage(bitmap, 0, y, width, rows, 0, 0, width, rows);
          const pixels = ctx.getImageData(0, 0, width, rows).data;
          for (let i = 0; i < pixels.length; i += 4) {
            const v = pixels[i];
            if (
              (v !== 0 && v !== 255) ||
              pixels[i + 1] !== v ||
              pixels[i + 2] !== v ||
              pixels[i + 3] !== 255
            )
              return fail("Invalid tracked frames.");
            if (v === 255) nonempty = true;
          }
        }
        if (!nonempty) return fail("Invalid tracked frames.");
      } finally {
        canvas.width = canvas.height = 0;
      }
    }
  } catch (cause) {
    signal?.throwIfAborted();
    if (cause instanceof QueueRequestError) throw cause;
    return fail("Invalid tracked frames.");
  } finally {
    bitmap?.close();
  }
}
async function validateTrackedFrame(
  frame: FrameImage,
  session: VideoSession,
  signal?: AbortSignal,
): Promise<ValidatedFrame> {
  const image = decodeFrameBytes(frame.imageBase64);
  const dims = frameDimensions(image, frame.imageContentType);
  if (!dims || dims[0] !== session.width || dims[1] !== session.height)
    return fail("Invalid tracked frames.");
  const f = new File(
    [image],
    `frame-${String(frame.frameIndex).padStart(5, "0")}.${frame.imageContentType === "image/png" ? "png" : "jpg"}`,
    { type: frame.imageContentType },
  );
  await validateFrameBitmap(f, session.width, session.height, false, signal);
  const maskBlob = new Blob([decodeFrameBytes(frame.maskBase64)], {
    type: "image/png",
  });
  await validateFrameBitmap(
    maskBlob,
    session.width,
    session.height,
    true,
    signal,
  );
  const mediaSha256 = await sha256(f);
  const maskSha256 = await sha256(maskBlob);
  signal?.throwIfAborted();
  return {
    file: f,
    frameIndex: frame.frameIndex,
    ptsUs: frame.ptsUs,
    maskBase64: frame.maskBase64,
    mediaSha256,
    maskSha256,
  };
}
export function frameForTime(
  session: VideoSession,
  firstMediaTime: number,
  mediaTime: number,
): number {
  const index = presentedFrameIndex(session, firstMediaTime, mediaTime);
  if (index === undefined)
    return fail(
      "Video display timeline cannot be matched. Please transcode the video.",
    );
  return index;
}
export async function imageSegment(
  file: File,
  points: Point[],
  requestId: string,
  signal?: AbortSignal,
  inlineIssue = false,
): Promise<ImageSelection> {
  const form = new FormData();
  const media = await normalizeSupportedMedia(file, false);
  signal?.throwIfAborted();
  if (!media) return fail("Unsupported media content.");
  form.append("requestId", requestId);
  form.append("points", JSON.stringify(points));
  form.append("file", media);
  const result = await postWorkshop<ImageSelection>("image/segment", form, {
    signal,
    timeout: imageCadInteractiveTimeoutMs("segment"),
    inlineIssue,
  });
  if (
    !hasRequiredFields(result, ["width", "height", "maskBase64"]) ||
    !dimensionsValid(result.width, result.height) ||
    !maskValid(result.maskBase64, result.width, result.height)
  )
    return fail("Invalid segmentation response.");
  return {
    width: result.width,
    height: result.height,
    maskBase64: result.maskBase64,
  };
}
export async function videoUpload(
  file: File,
  requestId: string,
  policy: MediaLimits,
  signal?: AbortSignal,
): Promise<VideoSession> {
  const form = new FormData();
  const media = await normalizeSupportedMedia(file, true);
  signal?.throwIfAborted();
  if (!media) return fail("Unsupported media content.");
  form.append("requestId", requestId);
  form.append("file", media);
  const result = await postWorkshop<VideoSession>("video/upload", form, {
    signal,
    timeout: mediaTimeout,
  });
  if (
    !result ||
    !hasRequiredFields(result, [
      "videoId",
      "width",
      "height",
      "frameCount",
      "framePtsUs",
      "durationUs",
      "expiresAt",
      "frameRateMode",
    ]) ||
    typeof result.expiresAt !== "string" ||
    !result.expiresAt.endsWith("Z") ||
    !Number.isFinite(Date.parse(result.expiresAt)) ||
    !["constant", "variable"].includes(result.frameRateMode) ||
    (result.averageFps !== undefined &&
      (!Number.isFinite(result.averageFps) ||
        result.averageFps <= 0 ||
        result.averageFps > 240)) ||
    !dimensionsValid(result.width, result.height) ||
    typeof result.videoId !== "string" ||
    !/^[A-Za-z0-9_-]{22,128}$/u.test(result.videoId) ||
    !Number.isSafeInteger(result.frameCount) ||
    result.frameCount < 1 ||
    result.frameCount > 18000 ||
    !Number.isSafeInteger(result.durationUs) ||
    result.durationUs <= 0 ||
    result.durationUs > policy.videoMaxSeconds * 1_000_000 ||
    result.width * result.height * result.frameCount > 12_000_000_000 ||
    !Array.isArray(result.framePtsUs) ||
    result.framePtsUs.length !== result.frameCount ||
    result.framePtsUs[0] !== 0 ||
    !result.framePtsUs.every(
      (pts, i) =>
        Number.isSafeInteger(pts) &&
        pts >= 0 &&
        pts < result.durationUs &&
        (i === 0 || pts > result.framePtsUs[i - 1]),
    )
  )
    return fail("Invalid video display timeline.");
  return {
    videoId: result.videoId,
    width: result.width,
    height: result.height,
    frameCount: result.frameCount,
    framePtsUs: result.framePtsUs,
    durationUs: result.durationUs,
    expiresAt: result.expiresAt,
    frameRateMode: result.frameRateMode,
    ...(result.averageFps === undefined
      ? {}
      : { averageFps: result.averageFps }),
  };
}
export async function videoSegment(
  session: VideoSession,
  prompts: VideoPrompt[],
  frameIndex: number,
  signal?: AbortSignal,
): Promise<VideoHit> {
  if (
    !validVideoPrompts(prompts, session.frameCount) ||
    !prompts.some((frame) => frame.frameIndex === frameIndex)
  )
    return fail("Invalid video prompt snapshot.");
  const result = await postWorkshop<VideoHit>(
    "video/segment",
    { videoId: session.videoId, frameIndex, prompts },
    { signal, timeout: imageCadInteractiveTimeoutMs("segment") },
  );
  if (
    !result ||
    !hasRequiredFields(result, ["width", "height", "mask"]) ||
    !hasRequiredFields(result.mask, ["frameIndex", "ptsUs", "maskBase64"])
  )
    return fail("VIDEO_SEGMENT_RESPONSE_SCHEMA");
  if (result.width !== session.width || result.height !== session.height)
    return fail("VIDEO_SEGMENT_RESPONSE_DIMENSIONS");
  if (
    result.mask.frameIndex !== frameIndex ||
    result.mask.ptsUs !== session.framePtsUs[frameIndex]
  )
    return fail("VIDEO_SEGMENT_RESPONSE_FRAME");
  if (!frameMaskValid(result.mask, session))
    return fail("VIDEO_SEGMENT_RESPONSE_MASK");
  return {
    width: result.width,
    height: result.height,
    mask: {
      frameIndex: result.mask.frameIndex,
      ptsUs: result.mask.ptsUs,
      maskBase64: result.mask.maskBase64,
    },
  };
}
export async function videoPropagate(
  session: VideoSession,
  prompts: VideoPrompt[],
  requestId: string,
  signal?: AbortSignal,
): Promise<PropagationResult> {
  if (!validVideoPrompts(prompts, session.frameCount))
    return fail("Invalid video prompt snapshot.");
  const response = await postWorkshop<Propagation>(
    "video/propagate",
    {
      requestId,
      videoId: session.videoId,
      prompts,
    },
    { signal, timeout: imageCadInteractiveTimeoutMs("propagate") },
  );
  if (
    !response ||
    !hasRequiredFields(response, [
      "propagationId",
      "frameCount",
      "validFrameCount",
      "canGenerate",
      "selected",
    ]) ||
    !validPropagationId(response.propagationId) ||
    response.frameCount !== session.frameCount ||
    typeof response.canGenerate !== "boolean" ||
    !Number.isSafeInteger(response.validFrameCount) ||
    response.validFrameCount < 0 ||
    response.validFrameCount > session.frameCount ||
    !Array.isArray(response.selected)
  )
    return fail("Invalid tracked frames.");
  if (!response.canGenerate) {
    const reason = trackingReason(
      response.reasonCode,
      response.validFrameCount,
    );
    if (response.selected.length !== 0 || !reason)
      return fail("Invalid tracked frames.");
    return {
      propagationId: response.propagationId,
      validFrameCount: response.validFrameCount,
      reasonCode: reason,
    };
  }
  if (
    response.reasonCode !== undefined ||
    response.validFrameCount < 16 ||
    response.selected.length !== 16 ||
    !dimensionsValid(session.width, session.height) ||
    !response.selected.every(
      (mask, i, masks) =>
        frameMaskValid(mask, session, true) &&
        (i === 0 || masks[i - 1].frameIndex < mask.frameIndex),
    )
  )
    return fail("Invalid tracked frames.");
  const views: ValidatedFrame[] = [];
  let bytes = 0;
  for (const selected of response.selected) {
    const frame = await validateTrackedFrame(selected, session, signal);
    bytes += frame.file.size;
    if (bytes > VIDEO_IMAGES_BYTES) return fail("Invalid tracked frames.");
    views.push(frame);
  }
  signal?.throwIfAborted();
  return {
    propagationId: response.propagationId,
    validFrameCount: response.validFrameCount,
    selection: {
      propagationId: response.propagationId,
      width: session.width,
      height: session.height,
      frameCount: session.frameCount,
      views,
    },
  };
}
export async function videoPreview(
  session: VideoSession,
  propagationId: string,
  signal?: AbortSignal,
): Promise<Blob> {
  if (!validPropagationId(propagationId))
    return fail("Invalid tracked frames.");
  return postWorkshop<Blob>(
    "video/preview",
    { videoId: session.videoId, propagationId },
    { signal, timeout: mediaTimeout, responseType: "blob" },
  );
}
export async function createMediaJob(
  file: File,
  sourceType: "image",
  name: string,
  selection: ImageSelection,
  requestId: string,
  teamId?: string,
  signal?: AbortSignal,
  expectedTeamId?: string,
) {
  const media = await normalizeSupportedMedia(file, false);
  signal?.throwIfAborted();
  if (!media) return fail("Unsupported media content.");
  const digest = await sha256(media);
  signal?.throwIfAborted();
  const form = new FormData();
  form.append("requestId", requestId);
  form.append("name", nameSuffix(name));
  form.append("sourceType", sourceType);
  form.append("mediaSha256", digest);
  form.append("selection", jsonPart(selection));
  form.append("file", media);
  return requireJobReceipt(
    await postWorkshop<unknown>("job/create", form, {
      teamId,
      expectedTeamId,
      signal,
      timeout: 240000,
    }),
    undefined,
    true,
  );
}

/** Submit only the frozen, validated frame files—not the provider-uploaded
 * original video or the visually annotated preview. Multipart order binds each
 * file to its corresponding selection view and SHA-256. */
export async function createVideoJob(
  selection: VideoSelection,
  name: string,
  requestId: string,
  teamId?: string,
  signal?: AbortSignal,
  expectedTeamId?: string,
) {
  signal?.throwIfAborted();
  const { propagationId, width, height, frameCount, views } = selection;
  if (
    !validPropagationId(propagationId) ||
    views.length !== 16 ||
    !dimensionsValid(width, height) ||
    views.some(
      (view, i) =>
        view.file.size <= 0 ||
        view.file.size > VIDEO_FRAME_BYTES ||
        !["image/png", "image/jpeg"].includes(view.file.type) ||
        !/^[a-f0-9]{64}$/.test(view.mediaSha256) ||
        !Number.isSafeInteger(view.frameIndex) ||
        view.frameIndex < 0 ||
        view.frameIndex >= frameCount ||
        !Number.isSafeInteger(view.ptsUs) ||
        view.ptsUs < 0 ||
        (i > 0 &&
          (view.frameIndex <= views[i - 1].frameIndex ||
            view.ptsUs <= views[i - 1].ptsUs)),
    ) ||
    views.reduce((total, view) => total + view.file.size, 0) >
      VIDEO_IMAGES_BYTES
  )
    return fail("Invalid tracked frames.");
  const form = new FormData();
  form.append("requestId", requestId);
  form.append("name", nameSuffix(name));
  form.append("sourceType", "video");
  form.append(
    "selection",
    jsonPart({
      propagationId,
      width,
      height,
      frameCount,
      views: views.map(({ frameIndex, ptsUs, mediaSha256, maskBase64 }) => ({
        frameIndex,
        ptsUs,
        mediaSha256,
        maskBase64,
      })),
    }),
  );
  views.forEach(({ file }) => form.append("file", file));
  return requireJobReceipt(
    await postWorkshop<unknown>("job/create", form, {
      teamId,
      expectedTeamId,
      signal,
      timeout: 240000,
    }),
    undefined,
    true,
  );
}

/** A separate, backward-compatible multi-image variant of the same job/create. */
export async function createMultiImageJob(
  photos: readonly { file: File; mask: ImageSelection }[],
  name: string,
  requestId: string,
  limits: MultiImageLimits,
  teamId?: string,
  signal?: AbortSignal,
  expectedTeamId?: string,
) {
  if (
    multiImageIssue(
      photos.map((photo) => photo.file),
      limits,
    ) ||
    !multiPixelLimit(photos.map((photo) => photo.mask))
  )
    return fail("Invalid multi-image media.");
  const views: Array<ImageSelection & { mediaSha256: string }> = [];
  const digests = new Set<string>();
  const normalizedFiles: File[] = [];
  for (const photo of photos) {
    signal?.throwIfAborted();
    if (!maskValid(photo.mask.maskBase64, photo.mask.width, photo.mask.height))
      return fail("Invalid segmentation response.");
    const media = await normalizeSupportedMedia(photo.file, false);
    signal?.throwIfAborted();
    if (!media) return fail("Unsupported media content.");
    const mediaSha256 = await sha256(media);
    signal?.throwIfAborted();
    normalizedFiles.push(media);
    if (digests.has(mediaSha256)) return fail("Duplicate photo content.");
    digests.add(mediaSha256);
    views.push({
      mediaSha256,
      width: photo.mask.width,
      height: photo.mask.height,
      maskBase64: photo.mask.maskBase64,
    });
  }
  const form = new FormData();
  form.append("requestId", requestId);
  form.append("name", nameSuffix(name));
  form.append("sourceType", "image");
  // Multipart metadata must precede all repeated files; their wire order
  // corresponds exactly to the views array. No top-level scalar mediaSha256.
  form.append("selection", jsonPart({ views }));
  normalizedFiles.forEach((file) => form.append("file", file));
  return requireJobReceipt(
    await postWorkshop<unknown>("job/create", form, {
      teamId,
      expectedTeamId,
      signal,
      timeout: 240000,
      inlineIssue: true,
    }),
    undefined,
    true,
  );
}
