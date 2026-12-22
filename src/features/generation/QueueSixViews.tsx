import { useCallback } from "react";
import { BinarySixViews } from "../../shared/BinarySixViews";
import type { OrthoView } from "../../shared/SixViewGallery";
import { queuePreviewImage } from "./queue-client";
export function QueueSixViews({
  assetId,
  name,
  teamId,
  onReady,
}: {
  assetId: string;
  name: string;
  teamId?: string;
  onReady: () => void;
}) {
  const fetchView = useCallback(
    (view: OrthoView, signal: AbortSignal) =>
      queuePreviewImage(assetId, view, teamId, signal),
    [assetId, teamId],
  );
  return <BinarySixViews name={name} fetchView={fetchView} onReady={onReady} />;
}
