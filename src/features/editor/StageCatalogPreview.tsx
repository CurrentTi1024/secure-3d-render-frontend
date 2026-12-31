import { MediaEnlarge } from "../../shared/MediaEnlarge";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { X, Plus } from "lucide-react";
import { t } from "../../i18n/locale";
import {
  availablePreviewViews,
  type PreviewView,
} from "../../shared/preview-views";
import { postWorkshop } from "../../shared/stage-http";
import { GuidedButton } from "../../shared/GuidedButton";

type Source = {
  assetId: string;
  revision: number;
  source: "workspace" | "library";
  name: string;
  category?: string;
  vendor?: string;
  availableViews?: PreviewView[];
};

export function StageCatalogPreview({
  source,
  anchor,
  teamId,
  expectedTeamId,
  close,
  disabled,
  disabledReason,
  add,
}: {
  source: Source;
  anchor?: HTMLButtonElement;
  teamId?: string;
  expectedTeamId?: string;
  close: () => void;
  disabled: boolean;
  disabledReason?: string;
  add: () => void;
}) {
  const host = useRef<HTMLElement>(null);
  const views = availablePreviewViews(source.availableViews);
  const [view, setView] = useState<PreviewView | undefined>(
    views.find(([id]) => id === "iso")?.[0] ?? views[0]?.[0],
  );
  const [entry, setEntry] = useState<{ view: PreviewView; url: string }>();
  const [retry, setRetry] = useState(0);
  const [failed, setFailed] = useState(false);
  useLayoutEffect(() => {
    const card = host.current,
      parent = card?.parentElement;
    if (!card || !parent) return;
    const drawer = anchor?.closest(".stage-left");
    const refresh = () => {
      if (anchor && (!anchor.isConnected || !anchor.getClientRects().length)) {
        card.hidden = true;
        return;
      }
      card.hidden = false;
      const top = anchor
        ? anchor.getBoundingClientRect().top -
          parent.getBoundingClientRect().top
        : 8;
      card.style.setProperty(
        "--source-popover-top",
        Math.max(
          8,
          Math.min(top, parent.clientHeight - card.offsetHeight - 8),
        ) + "px",
      );
    };
    const observer = new ResizeObserver(refresh);
    observer.observe(card);
    observer.observe(parent);
    if (drawer) observer.observe(drawer);
    drawer?.addEventListener("scroll", refresh, true);
    drawer?.addEventListener("toggle", refresh, true);
    refresh();
    return () => {
      observer.disconnect();
      drawer?.removeEventListener("scroll", refresh, true);
      drawer?.removeEventListener("toggle", refresh, true);
    };
  }, [anchor]);
  useEffect(() => {
    if (!view) return;
    const c = new AbortController();
    let url: string | undefined;
    setFailed(false);
    void postWorkshop<Blob>(
      "asset/preview",
      {
        assetId: source.assetId,
        expectedRevision: source.revision,
        source: source.source,
        view,
      },
      { teamId, expectedTeamId, signal: c.signal, responseType: "blob" },
    )
      .then(async (blob) => {
        if (c.signal.aborted) return;
        url = URL.createObjectURL(blob);
        const image = new Image();
        image.src = url;
        await image.decode();
        if (!c.signal.aborted) setEntry({ view, url });
      })
      .catch(() => {
        if (!c.signal.aborted) setFailed(true);
      });
    return () => {
      c.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [
    source.assetId,
    source.revision,
    source.source,
    view,
    teamId,
    expectedTeamId,
    retry,
  ]);
  return (
    <section
      ref={host}
      className="stage-source-preview"
      aria-label={t("\u9810\u89bd")}
    >
      <header className="stage-source-preview-head">
        <strong>{source.name}</strong>
        <button
          type="button"
          aria-label={t("\u95dc\u9589\u9810\u89bd")}
          onClick={close}
        >
          <X size={16} />
        </button>
      </header>
      {[source.category, source.vendor].filter(Boolean).length > 0 && (
        <small>
          {[source.category, source.vendor].filter(Boolean).join(" · ")}
        </small>
      )}
      <div className="stage-source-preview-art media-inspectable">
        {!view ? (
          <small>{t("\u66ab\u7121\u9810\u89bd")}</small>
        ) : failed ? (
          <button type="button" onClick={() => setRetry((n) => n + 1)}>
            {t("\u91cd\u8a66")}
          </button>
        ) : entry?.view === view ? (
          <>
            <img alt={source.name} src={entry.url} draggable={false} />
            <MediaEnlarge src={entry.url} label={source.name} />
          </>
        ) : (
          <small role="status">{t("\u8f09\u5165\u4e2d\u2026")}</small>
        )}
      </div>
      <div
        className="stage-source-preview-views"
        role="group"
        aria-label={t("\u5207\u63db\u8996\u89d2")}
      >
        {views.map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={view === id}
            onClick={() => setView(id)}
          >
            {t(label)}
          </button>
        ))}
      </div>
      <GuidedButton
        type="button"
        className="primary stage-source-add"
        disabled={disabled}
        reason={disabledReason}
        onClick={add}
      >
        <Plus size={15} />
        {t("\u52a0\u5165\u5230\u5834\u666f")}
      </GuidedButton>
    </section>
  );
}
