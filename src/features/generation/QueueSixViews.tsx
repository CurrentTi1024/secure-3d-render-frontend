import { useEffect, useState } from "react";
import { t } from "../../i18n/locale";
import { SixViewGallery, type OrthoView } from "../../shared/SixViewGallery";
import { orthographicViews } from "../../shared/workshop-flow";
import { queuePreviewImage, QueueRequestError } from "./queue-client";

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
  // The parent remounts this component when team/asset/attempt changes so a
  // previously authorized object URL cannot be used in the new selection.
  const [images, setImages] = useState<Record<OrthoView, string>>();
  const [issue, setIssue] = useState<QueueRequestError>();
  const [attempt, retry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const urls = new Map<OrthoView, string>();
    const entries = [...orthographicViews];
    async function worker() {
      for (
        let next = entries.shift();
        next && !controller.signal.aborted;
        next = entries.shift()
      ) {
        const view = next[0];
        const blob = await queuePreviewImage(
          assetId,
          view,
          teamId,
          controller.signal,
        );
        if (!controller.signal.aborted)
          urls.set(view, URL.createObjectURL(blob));
      }
    }
    function revoke() {
      urls.forEach((url) => URL.revokeObjectURL(url));
      urls.clear();
    }
    void Promise.all([worker(), worker()])
      .then(() => {
        if (!controller.signal.aborted) {
          setImages(Object.fromEntries(urls) as Record<OrthoView, string>);
          onReady();
        }
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          controller.abort();
          revoke();
          setIssue(
            error instanceof QueueRequestError
              ? error
              : new QueueRequestError("Invalid preview response.", "error"),
          );
        }
      });
    return () => {
      controller.abort();
      revoke();
    };
  }, [assetId, teamId, attempt, onReady]);
  if (issue)
    return (
      <>
        <p role={issue.severity === "warning" ? "status" : "alert"}>
          {issue.message}
        </p>
        <button
          type="button"
          onClick={() => {
            setIssue(undefined);
            retry((n) => n + 1);
          }}
        >
          {t("重試")}
        </button>
      </>
    );
  if (!images) return <p role="status">{t("載入中")}</p>;
  return <SixViewGallery name={name} source={(view) => images[view]} />;
}
