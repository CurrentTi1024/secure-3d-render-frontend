import { postWorkshop } from "./stage-http";
import type { PreviewView } from "./SixViewGallery";
export function binaryStagePreview(
  module: "generation" | "robot-library" | "assets" | "assemblies",
) {
  return (
    assetId: string,
    view: PreviewView,
    teamId: string | undefined,
    signal: AbortSignal,
    revision?: number,
    includeUnlisted = false,
    includeDeleted = false,
  ): Promise<Blob> => {
    if (module === "generation") {
      if (!Number.isSafeInteger(revision) || revision! < 1)
        return Promise.reject(new Error("An attempt is required."));
      return postWorkshop<Blob>(
        "job/preview",
        { jobId: assetId, attemptNo: revision, view },
        { teamId, signal, responseType: "blob" },
      );
    }
    return postWorkshop<Blob>(
      "asset/preview",
      {
        assetId,
        view,
        source: module === "robot-library" ? "library" : "workspace",
        expectedRevision: revision,
        ...(includeDeleted ? { includeDeleted: true } : {}),
        ...(module === "robot-library" && includeUnlisted
          ? { includeUnlisted: true }
          : {}),
      },
      { teamId, signal, responseType: "blob" },
    );
  };
}
