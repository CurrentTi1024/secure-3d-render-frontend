import { postWorkshop, QueueRequestError } from "../../shared/stage-http";
import type { PreviewView } from "../../shared/SixViewGallery";
import type { PageSize } from "../../shared/types";
import type { Locale } from "../../i18n/locale";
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
  executionState?:
    | "queued"
    | "dispatching"
    | "running"
    | "verifying"
    | "succeeded"
    | "failed";
  paused?: boolean;
  updatedBy?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  canRetry: boolean;
  canDelete?: boolean;
  canCancel?: boolean;
  errorCode?: string;
  errorMessage?: string;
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
const opaqueId = (value: unknown): value is string =>
  typeof value === "string" && /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(value);
export function requireJobReceipt(
  data: unknown,
  expected?: { id: string; attemptNo: number },
  allowUploading = false,
): JobResult {
  const r = data as Partial<JobResult> | null;
  const uploading = r?.phase === "uploading" || r?.phase === "upload_failed";
  if (
    !r ||
    !opaqueId(r.jobId) ||
    !r.phase ||
    !queuePhases.includes(r.phase) ||
    !Number.isSafeInteger(r.attemptNo) ||
    r.attemptNo! < 0 ||
    r.attemptNo! > 2147483647 ||
    (uploading ? !allowUploading || r.attemptNo !== 0 : r.attemptNo! < 1) ||
    (expected &&
      (r.jobId !== expected.id || r.attemptNo !== expected.attemptNo))
  )
    throw new QueueRequestError("Invalid generation receipt.", "error");
  return r as JobResult;
}
export function requireDecisionReceipt(
  data: unknown,
  action: "save" | "discard",
) {
  const r = data as {
    assetId?: unknown;
    state?: unknown;
    name?: unknown;
  } | null;
  if (
    !r ||
    !opaqueId(r.assetId) ||
    r.state !== (action === "save" ? "saved" : "discarded") ||
    typeof r.name !== "string" ||
    !r.name.startsWith("SINGLE-") ||
    r.name.length <= 7
  )
    throw new QueueRequestError("Invalid generation receipt.", "error");
  return { assetId: r.assetId, state: r.state, name: r.name };
}
export type PromptMessage = { role: "user" | "assistant"; content: string };
export type PromptStage = "question" | "confirm";
export type TextSubmitResult =
  | { stage: PromptStage; passed: false; feedback: string }
  | { stage: "passed"; passed: true; feedback: "" };

function validFeedback(value: unknown): value is string {
  return (
    typeof value === "string" &&
    !/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\uD800-\uDFFF]/u.test(
      value,
    ) &&
    Array.from(value).length <= 32_000
  );
}
export function requireTextSubmitReceipt(data: unknown): TextSubmitResult {
  const result = data as {
    stage?: unknown;
    passed?: unknown;
    feedback?: unknown;
  } | null;
  if (!result || typeof result !== "object" || !validFeedback(result.feedback))
    throw new QueueRequestError("Invalid prompt quality receipt.", "error");
  if (
    (result.stage === "question" || result.stage === "confirm") &&
    result.passed === false &&
    result.feedback.trim() &&
    Object.keys(result).length === 3
  )
    return { stage: result.stage, passed: false, feedback: result.feedback };
  if (
    result.stage === "passed" &&
    result.passed === true &&
    result.feedback === "" &&
    Object.keys(result).length === 3
  )
    return {
      stage: "passed",
      passed: true,
      feedback: "",
    };
  throw new QueueRequestError("Invalid prompt quality receipt.", "error");
}
export function activeCount(summary: QueuePage["summary"]) {
  return summary.uploading + summary.queued + summary.running;
}
export function queueClient(teamId?: string, expectedTeamId?: string) {
  const post = <T>(route: string, data: unknown, signal?: AbortSignal) =>
    postWorkshop<T>(`job/${route}`, data, {
      teamId,
      expectedTeamId,
      signal,
    });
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
    checkPrompt: async (
      conversationId: string,
      requestId: string,
      name: string,
      messages: readonly PromptMessage[],
      locale: Locale,
      signal?: AbortSignal,
    ): Promise<TextSubmitResult> =>
      requireTextSubmitReceipt(
        await postWorkshop<unknown>(
          "job/text-create",
          { conversationId, requestId, name, messages, locale },
          { teamId, expectedTeamId, signal },
        ),
      ),
    submitText: async (
      requestId: string,
      name: string,
      prompt: string,
      signal?: AbortSignal,
    ): Promise<JobResult> =>
      requireJobReceipt(
        await post<unknown>(
          "text-create",
          { requestId, name, prompt, options: { format: "urdf" } },
          signal,
        ),
      ),
    retry: async (
      jobId: string,
      expectedAttemptNo: number,
      requestId: string,
      signal?: AbortSignal,
    ) =>
      requireJobReceipt(
        await post<unknown>(
          "retry",
          { jobId, expectedAttemptNo, requestId },
          signal,
        ),
        { id: jobId, attemptNo: expectedAttemptNo + 1 },
      ),
    remove: async (
      jobId: string,
      expectedAttemptNo: number,
      action: "delete" | "cancel",
      expectedPhase: QueuePhase,
      signal?: AbortSignal,
    ): Promise<void> => {
      const result = await postWorkshop<unknown>(
        `job/${action}`,
        { jobId, expectedAttemptNo, expectedPhase },
        { teamId, expectedTeamId, signal, inlineIssue: true },
      );
      const r = result as {
        jobId?: unknown;
        deleted?: unknown;
        cancelled?: unknown;
        attemptNo?: unknown;
      } | null;
      if (
        !r ||
        r.jobId !== jobId ||
        (action === "delete"
          ? r.deleted !== true
          : r.cancelled !== true || r.attemptNo !== expectedAttemptNo)
      )
        throw new QueueRequestError("Invalid generation receipt.", "error");
    },
    decide: async (
      jobId: string,
      attemptNo: number,
      action: "save" | "discard",
      requestId: string,
      signal?: AbortSignal,
      name?: string,
    ) =>
      requireDecisionReceipt(
        await post<unknown>(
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
        action,
      ),
  };
}
export const queuePreviewImage = (
  jobId: string,
  attemptNo: number,
  view: PreviewView,
  teamId: string | undefined,
  signal: AbortSignal,
  expectedTeamId?: string,
) =>
  postWorkshop<Blob>(
    "job/preview",
    { jobId, attemptNo, view },
    { teamId, expectedTeamId, signal, responseType: "blob" },
  );
