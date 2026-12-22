import { useEffect, useRef, useState } from "react";
import { postWorkshop } from "./stage-http";
/** Browser receives only an authorized thumbnail, never the private model object. */
export function ProtectedThumbnail({
  assetId,
  revision,
  source = "workspace",
  teamId,
  name,
}: {
  assetId: string;
  revision: number;
  source?: "workspace" | "library";
  teamId?: string;
  name: string;
}) {
  const host = useRef<HTMLSpanElement>(null);
  const [visible, setVisible] = useState(false);
  const [entry, setEntry] = useState<{ key: string; url: string }>();
  const key = JSON.stringify([assetId, revision, source, teamId]);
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
    if (!visible) return;
    const c = new AbortController();
    let url: string | undefined;
    void postWorkshop<Blob>(
      "asset/preview",
      {
        assetId,
        expectedRevision: revision,
        source,
        view: "front",
        thumbnail: true,
      },
      { teamId, signal: c.signal, responseType: "blob" },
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
  }, [visible, key, assetId, revision, source, teamId]);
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
