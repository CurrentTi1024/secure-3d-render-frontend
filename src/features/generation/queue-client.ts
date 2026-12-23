import { postWorkshop } from "../../shared/stage-http";
import type { PreviewView } from "../../shared/SixViewGallery";
import type { PageSize } from "../../shared/types";
import type { TextFormat } from "./text-prompt";
export { QueueRequestError } from "../../shared/stage-http";
export const queuePhases = [
  "uploading",
  "upload_failed",
  "queued",
  "running",
  "pending_review",
  "failed",
  "saved",
  "discarded",
] as const;
export type QueuePhase = (typeof queuePhases)[number];
export type QueueSource = "image" | "video" | "image_video" | "text";
export type QueueJob = {
  jobId: string;
  name: string;
  sourceType: Exclude<QueueSource, "image_video">;
  phase: QueuePhase;
  attemptNo: number;
  progress?: number;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  canRetry: boolean;
  errorCode?: string;
  errorMessage?: string;
  inputExpiresAt?: string;
  availableViews?: PreviewView[];
};
export type QueueSummary = { pendingReview: number; active: number };
export type QueuePage = {
  items: QueueJob[];
  total: number;
  summary: Record<QueuePhase, number>;
};
export type QueueFilter = {
  page: number;
  pageSize: PageSize;
  keyword?: string;
  sourceType?: QueueSource;
  phase?: QueuePhase;
};
export type JobResult = { jobId: string; attemptNo: number; phase: QueuePhase };
export function activeCount(summary: QueuePage["summary"]) {
  return summary.uploading + summary.queued + summary.running;
}
export function queueClient(teamId?: string) {
  const post = <T>(route: string, data: unknown, signal?: AbortSignal) =>
    postWorkshop<T>(`job/${route}`, data, { teamId, signal });
  return {
    list: (filter: QueueFilter, signal?: AbortSignal) =>
      post<QueuePage>("list", filter, signal),
    status: (jobId: string, signal?: AbortSignal) =>
      post<QueueJob>("detail", { jobId }, signal),
    summary: async (signal?: AbortSignal): Promise<QueueSummary> => {
      const { summary } = await post<QueuePage>(
        "list",
        { page: 1, pageSize: 9 },
        signal,
      );
      return {
        pendingReview: summary.pending_review,
        active: activeCount(summary),
      };
    },
    submitText: (
      requestId: string,
      name: string,
      prompt: string,
      format: TextFormat = "glb",
      signal?: AbortSignal,
    ) =>
      post<JobResult>(
        "text-create",
        { requestId, name, prompt, options: { format } },
        signal,
      ),
    retry: (
      jobId: string,
      expectedAttemptNo: number,
      requestId: string,
      signal?: AbortSignal,
    ) =>
      post<JobResult>("retry", { jobId, expectedAttemptNo, requestId }, signal),
    decide: (
      jobId: string,
      attemptNo: number,
      action: "save" | "discard",
      requestId: string,
      signal?: AbortSignal,
      name?: string,
    ) =>
      post<{ assetId: string; state: "saved" | "discarded"; name: string }>(
        "decide",
        {
          jobId,
          attemptNo,
          action,
          requestId,
          ...(action === "save" && name ? { name } : {}),
        },
        signal,
      ),
  };
}
export const queuePreviewImage = (
  jobId: string,
  attemptNo: number,
  view: PreviewView,
  teamId: string | undefined,
  signal: AbortSignal,
) =>
  postWorkshop<Blob>(
    "job/preview",
    { jobId, attemptNo, view },
    { teamId, signal, responseType: "blob" },
  );
