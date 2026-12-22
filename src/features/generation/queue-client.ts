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
    route: "list" | "status" | "summary",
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
  };
}
