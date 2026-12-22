import axios from "axios";

export const queuePhases = [
  "queued",
  "ai_running",
  "needs_reconcile",
  "collecting",
  "delivered",
  "delivery_failed",
  "failed",
  "canceled",
] as const;
export type QueuePhase = (typeof queuePhases)[number];
export type QueueSource = "image_video" | "text";
export type QueueCursor = { createdAt: string; id: string };
export type QueueJob = {
  id: string;
  sourceType: QueueSource;
  phase: QueuePhase;
  modelName: string | null;
  attemptNo: number;
  createdAt: string;
  updatedAt: string;
  assetId: string | null;
  assetState: string | null;
};
export type QueuePage = { items: QueueJob[]; nextCursor: QueueCursor | null };
export type QueueSummary = { pendingReview: number; active: number };
export type QueueFilter = {
  sourceType?: QueueSource;
  phase?: QueuePhase;
  search?: string;
  limit?: number;
  cursor?: QueueCursor;
};

export class QueueRequestError extends Error {
  constructor(
    message: string,
    readonly severity: "error" | "warning",
  ) {
    super(message);
    this.name = "QueueRequestError";
  }
}
export const queueHttp = axios.create({
  baseURL: "/api/generation/v1/",
  headers: { "X-Workshop": "1" },
  timeout: 15000,
  validateStatus: (status) => status === 200,
});
queueHttp.interceptors.response.use(
  (response) => {
    const envelope = response.data;
    if (
      !envelope ||
      typeof envelope !== "object" ||
      !Number.isSafeInteger(envelope.code) ||
      typeof envelope.message !== "string" ||
      !Object.hasOwn(envelope, "data")
    ) {
      throw new QueueRequestError("Invalid API response.", "error");
    }
    if (envelope.code !== 0)
      throw new QueueRequestError(envelope.message, "warning");
    return { ...response, data: envelope.data };
  },
  (cause: unknown) => {
    if (axios.isCancel(cause)) throw cause;
    throw new QueueRequestError(
      cause instanceof Error ? cause.message : "Request failed.",
      "error",
    );
  },
);

export function queueClient(teamId?: string) {
  async function post<R>(
    route: "list" | "status" | "summary" | "decision" | "submit" | "retry",
    body: Record<string, unknown>,
    signal?: AbortSignal,
  ): Promise<R> {
    const res = await queueHttp.post<R>(route, body, {
      params: teamId === undefined ? undefined : { teamId },
      signal,
    });
    return res.data;
  }
  return {
    list: (filter: QueueFilter, signal?: AbortSignal) =>
      post<QueuePage>("list", filter, signal),
    status: (jobId: string, signal?: AbortSignal) =>
      post<QueueJob>("status", { jobId }, signal),
    summary: (signal?: AbortSignal) =>
      post<QueueSummary>("summary", {}, signal),
    submitText: (
      clientRequestId: string,
      modelName: string,
      prompt: string,
      signal: AbortSignal,
    ) =>
      post<{ jobId: string }>(
        "submit",
        { clientRequestId, sourceType: "text", modelName, prompt },
        signal,
      ),
    retry: (jobId: string, expectedAttempt: number, signal: AbortSignal) =>
      post<{ jobId: string; attemptNo: number }>(
        "retry",
        { jobId, expectedAttempt },
        signal,
      ),
    decide: (
      jobId: string,
      expectedAttempt: number,
      action: "save" | "discard",
      signal: AbortSignal,
    ) =>
      post<{ assetId: string; assetState: string; scaleXYZ: number[] }>(
        "decision",
        { jobId, expectedAttempt, action },
        signal,
      ),
  };
}

const previewClient = axios.create(queueHttp.defaults);
export async function queuePreviewImage(
  assetId: string,
  view: "front" | "back" | "left" | "right" | "top" | "bottom",
  teamId: string | undefined,
  signal: AbortSignal,
): Promise<Blob> {
  try {
    const response = await previewClient.post<Blob>(
      "preview",
      { assetId, view },
      {
        params: teamId === undefined ? undefined : { teamId },
        responseType: "blob",
        signal,
      },
    );
    const blob = response.data;
    if (
      (blob.type === "image/png" || blob.type === "image/jpeg") &&
      blob.size > 0
    )
      return blob;
    if (blob.type.startsWith("application/json") && blob.size <= 65536) {
      const body = await blob.text();
      let envelope;
      try {
        envelope = JSON.parse(body);
      } catch {}
      if (
        envelope &&
        Number.isSafeInteger(envelope.code) &&
        envelope.code !== 0 &&
        typeof envelope.message === "string" &&
        Object.hasOwn(envelope, "data")
      )
        throw new QueueRequestError(envelope.message, "warning");
    }
    throw new QueueRequestError("Invalid preview response.", "error");
  } catch (cause) {
    if (axios.isCancel(cause) || cause instanceof QueueRequestError)
      throw cause;
    throw new QueueRequestError(
      cause instanceof Error ? cause.message : "Request failed.",
      "error",
    );
  }
}
