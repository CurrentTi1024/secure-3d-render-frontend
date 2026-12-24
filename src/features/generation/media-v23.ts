import { postWorkshop, QueueRequestError } from "../../shared/stage-http";
import { requireJobReceipt } from "./queue-client";

export type Point = { x: number; y: number; positive: boolean };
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
};
export type VideoHit = {
  objectId: string;
  revision: number;
  width: number;
  height: number;
  mask: FrameMask;
};
export type VideoSelection = {
  objectId: string;
  revision: number;
  width: number;
  height: number;
  frameCount: number;
  masks: FrameMask[];
};
export type Propagation = {
  revision: number;
  frameCount: number;
  validFrameCount: number;
  canGenerate: boolean;
  selected: FrameMask[];
  reasonCode?:
    | "INSUFFICIENT_VALID_FRAMES"
    | "TRACKING_LOST"
    | "INSUFFICIENT_VIEW_COVERAGE";
};
export type MaskBatch = {
  revision: number;
  items: FrameMask[];
  nextStart?: number;
};
const mediaTimeout = 180_000;
const fail = (message: string): never => {
  throw new QueueRequestError(message, "error");
};
export function mediaIssue(file: Pick<File, "size" | "type">, video: boolean) {
  const limit = video ? 200_000_000 : 20 * 1024 * 1024;
  return file.size > 0 && file.size <= limit
    ? ""
    : `Media exceeds the ${video ? "200 MB" : "20 MiB"} limit.`;
}
export async function sha256(file: Blob): Promise<string> {
  const value = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return Array.from(new Uint8Array(value), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}
export function nameSuffix(value: string) {
  const normalized = value.normalize("NFC").trim();
  if (
    !normalized ||
    [...normalized].length > 128 ||
    /^(?:single|assembly)-/i.test(normalized) ||
    /[\\/\u0000-\u001f\u007f]/u.test(normalized)
  )
    throw new QueueRequestError("Invalid model name.", "warning", 422);
  return normalized;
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
function frameMaskValid(mask: FrameMask, session: VideoSession) {
  return (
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
): Promise<ImageSelection> {
  const form = new FormData();
  form.append("requestId", requestId);
  form.append("points", jsonPart(points));
  form.append("file", file);
  const result = await postWorkshop<ImageSelection>("image/segment", form, {
    signal,
    timeout: mediaTimeout,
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
    !dimensionsValid(result.width, result.height) ||
    typeof result.videoId !== "string" ||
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
  points: Point[],
  frameIndex: number,
  requestId: string,
  prior?: VideoHit,
  signal?: AbortSignal,
): Promise<VideoHit> {
  const result = await postWorkshop<VideoHit>(
    "video/segment",
    {
      requestId,
      videoId: session.videoId,
      expectedRevision: prior?.revision ?? 0,
      frameIndex,
      points,
      ...(prior ? { objectId: prior.objectId } : {}),
    },
    { signal, timeout: mediaTimeout },
  );
  if (
    typeof result.objectId !== "string" ||
    (prior && result.objectId !== prior.objectId) ||
    result.revision !== (prior?.revision ?? 0) + 1 ||
    result.width !== session.width ||
    result.height !== session.height ||
    result.mask.frameIndex !== frameIndex ||
    !frameMaskValid(result.mask, session)
  )
    return fail("Invalid mask revision or frame.");
  return result;
}
export async function videoPropagate(
  session: VideoSession,
  hit: VideoHit,
  requestId: string,
  signal?: AbortSignal,
): Promise<VideoSelection> {
  const response = await postWorkshop<Propagation>(
    "video/propagate",
    {
      requestId,
      videoId: session.videoId,
      objectId: hit.objectId,
      revision: hit.revision,
    },
    { signal, timeout: mediaTimeout },
  );
  if (
    !response ||
    response.revision !== hit.revision ||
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
    throw new QueueRequestError(reason, "warning");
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
    objectId: hit.objectId,
    revision: hit.revision,
    width: session.width,
    height: session.height,
    frameCount: session.frameCount,
    masks: response.selected.map((mask) => ({ ...mask })),
  };
}
export async function videoMasks(
  session: VideoSession,
  hit: VideoHit,
  start: number,
  count: number,
  signal?: AbortSignal,
): Promise<MaskBatch> {
  const response = await postWorkshop<MaskBatch>(
    "video/masks",
    {
      videoId: session.videoId,
      objectId: hit.objectId,
      revision: hit.revision,
      start,
      count,
    },
    { signal, timeout: mediaTimeout },
  );
  if (
    !response ||
    response.revision !== hit.revision ||
    !Array.isArray(response.items) ||
    response.items.length > count ||
    !response.items.every(
      (mask, i) =>
        frameMaskValid(mask, session) && mask.frameIndex === start + i,
    ) ||
    (start < session.frameCount && response.items.length === 0) ||
    (start + response.items.length < session.frameCount
      ? response.nextStart !== start + response.items.length
      : response.nextStart !== undefined)
  )
    return fail("Invalid tracked frames.");
  return response;
}
export async function closeVideo(videoId: string) {
  try {
    await postWorkshop("video/close", { videoId }, { timeout: 10000 });
  } catch {
    /* provider TTL covers failed cleanup */
  }
}
export async function createMediaJob(
  file: File,
  sourceType: "image" | "video",
  name: string,
  selection: ImageSelection | VideoSelection,
  requestId: string,
  teamId?: string,
  signal?: AbortSignal,
  expectedWorkspaceId?: string,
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
      expectedWorkspaceId,
      signal,
      timeout: 240000,
    }),
    undefined,
    true,
  );
}
