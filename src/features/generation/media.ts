import { workspaceNameProblem } from "../../shared/model-names";
import { sha256Blob } from "../../shared/browser-crypto";
import { postWorkshop, QueueRequestError } from "../../shared/stage-http";
import { requireJobReceipt } from "./queue-client";
import {
  mediaSizeValid,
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
export type VideoSelection = {
  propagationId: string;
  width: number;
  height: number;
  frameCount: number;
  masks: FrameMask[];
};
export type Propagation = {
  propagationId: string;
  frameCount: number;
  validFrameCount: number;
  canGenerate: boolean;
  selected: FrameMask[];
  reasonCode?:
    | "INSUFFICIENT_VALID_FRAMES"
    | "TRACKING_LOST"
    | "INSUFFICIENT_VIEW_COVERAGE";
};
export type PropagationResult = {
  propagationId: string;
  validFrameCount: number;
  selection?: VideoSelection;
  reasonCode?: Propagation["reasonCode"];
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
  return mediaSizeValid(file.size, video, policy)
    ? ""
    : "Media size exceeds the configured limit.";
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
  return value.normalize("NFKC").trim();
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
function hasShape(value: unknown, required: string[], optional: string[] = []) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  return (
    required.every((key) => Object.hasOwn(value, key)) &&
    Object.keys(value).every(
      (key) => required.includes(key) || optional.includes(key),
    )
  );
}
function frameMaskValid(mask: FrameMask, session: VideoSession) {
  return (
    !!mask &&
    hasShape(mask, ["frameIndex", "ptsUs", "maskBase64"]) &&
    Number.isSafeInteger(mask.frameIndex) &&
    mask.frameIndex >= 0 &&
    mask.frameIndex < session.frameCount &&
    session.framePtsUs[mask.frameIndex] === mask.ptsUs &&
    maskValid(mask.maskBase64, session.width, session.height)
  );
}
export function frameForTime(
  session: VideoSession,
  firstMediaTime: number,
  mediaTime: number,
): number {
  const relative = Math.round((mediaTime - firstMediaTime) * 1_000_000);
  if (
    !Number.isFinite(relative) ||
    relative < 0 ||
    relative >= session.durationUs
  )
    return fail(
      "Video display timeline cannot be matched. Please transcode the video.",
    );
  let lo = 0,
    hi = session.frameCount;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (session.framePtsUs[mid] <= relative) lo = mid;
    else hi = mid;
  }
  return lo;
}
export async function imageSegment(
  file: File,
  points: Point[],
  requestId: string,
  signal?: AbortSignal,
  inlineIssue = false,
): Promise<ImageSelection> {
  const form = new FormData();
  form.append("requestId", requestId);
  form.append("points", JSON.stringify(points));
  form.append("file", file);
  const result = await postWorkshop<ImageSelection>("image/segment", form, {
    signal,
    timeout: mediaTimeout,
    inlineIssue,
  });
  if (
    !dimensionsValid(result.width, result.height) ||
    !maskValid(result.maskBase64, result.width, result.height)
  )
    return fail("Invalid segmentation response.");
  return result;
}
export async function videoUpload(
  file: File,
  requestId: string,
  signal?: AbortSignal,
): Promise<VideoSession> {
  const form = new FormData();
  form.append("requestId", requestId);
  form.append("file", file);
  const result = await postWorkshop<VideoSession>("video/upload", form, {
    signal,
    timeout: mediaTimeout,
  });
  if (
    !result ||
    !hasShape(
      result,
      [
        "videoId",
        "width",
        "height",
        "frameCount",
        "framePtsUs",
        "durationUs",
        "expiresAt",
        "frameRateMode",
      ],
      ["averageFps"],
    ) ||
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
    result.durationUs > 180_000_000 ||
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
  return result;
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
    { signal, timeout: mediaTimeout },
  );
  if (
    !result ||
    !hasShape(result, ["width", "height", "mask"]) ||
    result.width !== session.width ||
    result.height !== session.height ||
    result.mask?.frameIndex !== frameIndex ||
    !frameMaskValid(result.mask, session)
  )
    return fail("Invalid preview mask or frame.");
  return result;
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
    { signal, timeout: mediaTimeout },
  );
  if (
    !response ||
    !hasShape(
      response,
      [
        "propagationId",
        "frameCount",
        "validFrameCount",
        "canGenerate",
        "selected",
      ],
      ["reasonCode"],
    ) ||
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
    const reason = response.reasonCode;
    if (
      response.selected.length !== 0 ||
      !reason ||
      ![
        "INSUFFICIENT_VALID_FRAMES",
        "TRACKING_LOST",
        "INSUFFICIENT_VIEW_COVERAGE",
      ].includes(reason) ||
      (reason === "INSUFFICIENT_VALID_FRAMES" && response.validFrameCount >= 16)
    )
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
    !response.selected.every(
      (mask, i, masks) =>
        frameMaskValid(mask, session) &&
        (i === 0 || masks[i - 1].frameIndex < mask.frameIndex),
    )
  )
    return fail("Invalid tracked frames.");
  return {
    propagationId: response.propagationId,
    validFrameCount: response.validFrameCount,
    selection: {
      propagationId: response.propagationId,
      width: session.width,
      height: session.height,
      frameCount: session.frameCount,
      masks: response.selected.map((mask) => ({ ...mask })),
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
  sourceType: "image" | "video",
  name: string,
  selection: ImageSelection | VideoSelection,
  requestId: string,
  teamId?: string,
  signal?: AbortSignal,
  expectedTeamId?: string,
) {
  const digest = await sha256(file);
  if (signal?.aborted) throw signal.reason;
  const form = new FormData();
  form.append("requestId", requestId);
  form.append("name", nameSuffix(name));
  form.append("sourceType", sourceType);
  form.append("mediaSha256", digest);
  form.append("selection", jsonPart(selection));
  form.append("file", file);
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
  for (const photo of photos) {
    signal?.throwIfAborted();
    if (!maskValid(photo.mask.maskBase64, photo.mask.width, photo.mask.height))
      return fail("Invalid segmentation response.");
    const mediaSha256 = await sha256(photo.file);
    signal?.throwIfAborted();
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
  photos.forEach((photo) => form.append("file", photo.file));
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
