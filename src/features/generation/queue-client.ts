import { binaryStagePreview } from "../../shared/stage-preview";
import { stageHttp } from "../../shared/stage-http";
export { QueueRequestError } from "../../shared/stage-http";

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

const queueHttp = stageHttp("generation");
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

const requestPreview = binaryStagePreview("generation");
export const queuePreviewImage = requestPreview;
