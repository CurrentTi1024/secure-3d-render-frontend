import { useCallback } from "react";
import { BinarySixViews } from "../../shared/BinarySixViews";
import type { OrthoView } from "../../shared/SixViewGallery";
import { queuePreviewImage } from "./queue-client";
export function QueueSixViews({
  jobId,
  attemptNo,
  name,
  teamId,
  onReady,
}: {
  jobId: string;
  attemptNo: number;
  name: string;
  teamId?: string;
  onReady: () => void;
}) {
  const fetchView = useCallback(
    (view: OrthoView, signal: AbortSignal) =>
      queuePreviewImage(jobId, attemptNo, view, teamId, signal),
    [jobId, attemptNo, teamId],
  );
  return <BinarySixViews name={name} fetchView={fetchView} onReady={onReady} />;
}
