import { RobotLoading } from "./RobotRunner";
import { issueCopy } from "./issue-copy";
import { useEffect, useState } from "react";
import { t } from "../i18n/locale";
import { SixViewGallery, type PreviewView } from "./SixViewGallery";
import { availablePreviewViews } from "./preview-views";
import { QueueRequestError } from "./stage-http";

type Props = {
  fetchView: (view: PreviewView, signal: AbortSignal) => Promise<Blob>;
  name: string;
  availableViews?: readonly PreviewView[];
  allowOverview?: boolean;
  onReady?: () => void;
};

export function BinarySixViews(props: Props) {
  const ids = availablePreviewViews(props.availableViews).map(([id]) => id);
  if (!ids.length) return <p role="status">{t("暫無預覽")}</p>;
  return <BinaryViewsSession key={ids.join(",")} {...props} ids={ids} />;
}

function BinaryViewsSession({
  fetchView,
  name,
  allowOverview,
  onReady,
  ids,
}: Props & { ids: PreviewView[] }) {
  // The parent remounts this component when team/asset/attempt changes so a
  // previously authorized object URL cannot be used in the new selection.
  const [images, setImages] = useState<Partial<Record<PreviewView, string>>>();
  const [issue, setIssue] = useState<QueueRequestError>();
  const [attempt, retry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const urls = new Map<PreviewView, string>();
    const entries = [...ids];
    async function worker() {
      for (
        let next = entries.shift();
        next && !controller.signal.aborted;
        next = entries.shift()
      ) {
        const view = next;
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
          setImages(
            Object.fromEntries(urls) as Partial<Record<PreviewView, string>>,
          );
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
  if (!images) return <RobotLoading label={t("載入中…")} />;
  return (
    <SixViewGallery
      name={name}
      availableViews={ids}
      allowOverview={allowOverview}
      source={(view) => images[view] ?? ""}
    />
  );
}
