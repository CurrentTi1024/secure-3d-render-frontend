import { useCallback } from "react";
import { BinarySixViews } from "../../shared/BinarySixViews";
import type { PreviewView } from "../../shared/SixViewGallery";
import { queuePreviewImage } from "./queue-client";
export function QueueSixViews({
  jobId,
  attemptNo,
  name,
  teamId,
  expectedTeamId,
  onReady,
  availableViews,
}: {
  jobId: string;
  attemptNo: number;
  name: string;
  teamId?: string;
  expectedTeamId?: string;
  onReady: () => void;
  availableViews?: PreviewView[];
}) {
  const fetchView = useCallback(
    (view: PreviewView, signal: AbortSignal) =>
      queuePreviewImage(jobId, attemptNo, view, teamId, signal, expectedTeamId),
    [jobId, attemptNo, teamId, expectedTeamId],
  );
  return (
    <BinarySixViews
      name={name}
      fetchView={fetchView}
      onReady={onReady}
      availableViews={availableViews}
    />
  );
}
