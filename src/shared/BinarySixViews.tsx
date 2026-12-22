import { issueCopy } from "./issue-copy";
import { useEffect, useState } from "react";
import { t } from "../i18n/locale";
import { SixViewGallery, type OrthoView } from "./SixViewGallery";
import { orthographicViews } from "./workshop-flow";
import { QueueRequestError } from "./stage-http";

export function BinarySixViews({
  fetchView,
  name,
  allowOverview,
  onReady,
}: {
  fetchView: (view: OrthoView, signal: AbortSignal) => Promise<Blob>;
  name: string;
  allowOverview?: boolean;
  onReady?: () => void;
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
        const blob = await fetchView(view, controller.signal);
        if (!controller.signal.aborted) {
          const url = URL.createObjectURL(blob);
          urls.set(view, url);
          const image = new Image();
          image.src = url;
          await image.decode();
        }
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
          onReady?.();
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
  }, [fetchView, attempt, onReady]);
  if (issue)
    return (
      <>
        <p role={issue.severity === "warning" ? "status" : "alert"}>
          {issueCopy(issue)}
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
  if (!images) return <p role="status">{t("載入中…")}</p>;
  return (
    <SixViewGallery
      name={name}
      allowOverview={allowOverview}
      source={(view) => images[view]}
    />
  );
}
