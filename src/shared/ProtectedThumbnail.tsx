import { useEffect, useRef, useState } from "react";
import { postWorkshop } from "./stage-http";
import { availablePreviewViews, type PreviewView } from "./preview-views";
/** Browser receives only an authorized thumbnail, never the private model object. */
export function ProtectedThumbnail({
  assetId,
  revision,
  source = "workspace",
  teamId,
  expectedWorkspaceId,
  name,
  availableViews,
  includeUnlisted = false,
}: {
  assetId: string;
  revision: number;
  source?: "workspace" | "library";
  teamId?: string;
  expectedWorkspaceId?: string;
  name: string;
  availableViews?: readonly PreviewView[];
  includeUnlisted?: boolean;
}) {
  const host = useRef<HTMLSpanElement>(null);
  const [visible, setVisible] = useState(false);
  const [entry, setEntry] = useState<{ key: string; url: string }>();
  const previewView = availablePreviewViews(availableViews)[0]?.[0];
  const key = JSON.stringify([
    assetId,
    revision,
    source,
    teamId,
    expectedWorkspaceId,
    previewView,
    includeUnlisted,
  ]);
  useEffect(() => {
    const target = host.current;
    if (!target) return;
    if (!("IntersectionObserver" in window)) {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: "120px" },
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (!visible || !previewView) return;
    const c = new AbortController();
    let url: string | undefined;
    void postWorkshop<Blob>(
      "asset/preview",
      {
        assetId,
        expectedRevision: revision,
        source,
        view: previewView,
        thumbnail: true,
        ...(source === "library" && includeUnlisted
          ? { includeUnlisted: true }
          : {}),
      },
      { teamId, expectedWorkspaceId, signal: c.signal, responseType: "blob" },
    )
      .then((blob) => {
        if (!c.signal.aborted) {
          url = URL.createObjectURL(blob);
          setEntry({ key, url });
        }
      })
      .catch(() => {});
    return () => {
      c.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [
    visible,
    key,
    assetId,
    revision,
    source,
    teamId,
    expectedWorkspaceId,
    previewView,
    includeUnlisted,
  ]);
  return (
    <span ref={host} className="protected-thumbnail">
      {entry?.key === key ? (
        <img src={entry.url} alt={name} decoding="async" />
      ) : (
        <small>—</small>
      )}
    </span>
  );
}
