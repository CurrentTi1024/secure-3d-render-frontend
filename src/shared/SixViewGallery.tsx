import { t } from "../i18n/locale";
import { Grid2X2, Maximize2, Minimize2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  availablePreviewViews,
  adjacentPreviewView,
  type PreviewView,
} from "./preview-views";
export type { OrthoView, PreviewView } from "./preview-views";

type FrameState = "loaded" | "failed" | "retrying";
const WHEEL_IDLE_MS = 170;
const WHEEL_DEAD_ZONE_PX = 24;

type Props = {
  name: string;
  availableViews?: readonly PreviewView[];
  source: (view: PreviewView) => string;
  initialView?: PreviewView;
  inline?: boolean;
  allowOverview?: boolean;
  onOpen?: (view: PreviewView) => void;
  detailSource?: (view: PreviewView, signal: AbortSignal) => Promise<string>;
};

export function SixViewGallery({
  name,
  availableViews,
  source,
  initialView,
  inline,
  allowOverview = true,
  onOpen,
  detailSource,
}: Props) {
  const [frames, setFrames] = useState<
    Partial<Record<PreviewView, FrameState>>
  >({});
  const [view, setView] = useState(initialView);
  const [attempts, setAttempts] = useState<
    Partial<Record<PreviewView, number>>
  >({});
  const gallery = useRef<HTMLDivElement>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const fullscreenElement = useRef<HTMLDialogElement>(null);
  const fullscreenClose = useRef<HTMLButtonElement>(null);
  const detailFetcher = useRef(detailSource);
  detailFetcher.current = detailSource;
  const detailCache = useRef<Partial<Record<PreviewView, string>>>({});
  const [detailImage, setDetailImage] = useState<string>();
  const [detailStatus, setDetailStatus] = useState<"loading" | "failed">();
  const enlargeButton = useRef<HTMLButtonElement>(null);
  const focusOnOverview = useRef<PreviewView>();
  const buttons = useRef<
    Partial<Record<PreviewView, HTMLButtonElement | null>>
  >({});
  const views = availablePreviewViews(availableViews);
  const ids = views.map(([id]) => id);
  const viewKey = ids.join(",");
  const seven = ids.includes("iso");
  const labelKey = seven ? "多視角預覽" : "六視角預覽";
  const prioritized = initialView
    ? [
        ...views.filter(([id]) => id === initialView),
        ...views.filter(([id]) => id !== initialView),
      ]
    : views;
  // At most two unanswered image requests; settle each before queuing its successor.
  const requested = new Set(
    prioritized.slice(0, 2 + Object.keys(frames).length).map(([id]) => id),
  );
  const canRetry =
    [...requested].filter((id) => !frames[id] || frames[id] === "retrying")
      .length < 2;
  const active = inline || !view || !ids.includes(view) ? undefined : view;
  const activeLabel = views.find(([id]) => id === active)?.[1];
  const enlarged = !!active;
  const canEnlarge = !!active && frames[active] === "loaded";

  const imageFor = (id: PreviewView) => {
    const base = source(id);
    return attempts[id]
      ? base + (base.includes("?") ? "&" : "?") + "retry=" + attempts[id]
      : base;
  };
  // The outer multi-view dialog stays open. The inner top-layer dialog
  // handles its own Escape/backdrop and restores focus to the same image.
  // This works without browser Fullscreen API permission or mobile support.
  useEffect(() => {
    if (!fullscreen || !canEnlarge) return;
    const dialog = fullscreenElement.current;
    if (!dialog) return;
    dialog.showModal();
    fullscreenClose.current?.focus();
    return () => {
      if (dialog.open) dialog.close();
      if (enlargeButton.current?.isConnected) enlargeButton.current.focus();
    };
  }, [fullscreen, canEnlarge]);
  useEffect(() => {
    if (!canEnlarge) setFullscreen(false);
  }, [canEnlarge]);

  // Opening fullscreen is the only action that requests one larger raster.
  // Retain the already-rendered image while loading, and after any failure.
  useEffect(() => {
    setDetailImage(undefined);
    setDetailStatus(undefined);
    const fetch = detailFetcher.current;
    if (!fullscreen || !canEnlarge || !active || !fetch) return;
    if (detailCache.current[active]) {
      setDetailImage(detailCache.current[active]);
      return;
    }
    const controller = new AbortController();
    setDetailStatus("loading");
    void fetch(active, controller.signal)
      .then((url) => {
        if (controller.signal.aborted) return;
        detailCache.current = { [active]: url };
        setDetailImage(url);
        setDetailStatus(undefined);
      })
      .catch(() => {
        if (!controller.signal.aborted) setDetailStatus("failed");
      });
    return () => controller.abort();
  }, [fullscreen, canEnlarge, active]);

  function settle(id: PreviewView, state: FrameState) {
    setFrames((current) =>
      current[id] === state ? current : { ...current, [id]: state },
    );
  }
  function retry(id: PreviewView) {
    if (!canRetry || frames[id] !== "failed") return;
    setAttempts((current) => ({ ...current, [id]: (current[id] ?? 0) + 1 }));
    settle(id, "retrying");
  }
  useEffect(() => {
    if (active || !focusOnOverview.current) return;
    buttons.current[focusOnOverview.current]?.focus();
    focusOnOverview.current = undefined;
  }, [active]);
  useEffect(() => {
    const surface = gallery.current;
    if (!enlarged || fullscreen || !surface) return;

    let lastAt = -Infinity;
    let direction = 0;
    let accumulated = 0;
    let opposite = 0;
    let moved = false;

    function wheel(event: WheelEvent) {
      if (
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        event.defaultPrevented
      )
        return;
      const mode = event.deltaMode;
      const { deltaX, deltaY } = event;
      if (!Number.isFinite(deltaY) || Math.abs(deltaY) <= Math.abs(deltaX))
        return;

      // React's delegated wheel listener is passive; cancel scroll only inside this surface.
      if (event.cancelable) event.preventDefault();

      const step = Math.sign(deltaY);
      const now = performance.now();
      const factor = mode === 1 ? 16 : mode === 2 ? surface!.clientHeight : 1;
      const distance = Math.abs(deltaY) * factor;
      const newGesture = now - lastAt >= WHEEL_IDLE_MS;
      lastAt = now;
      if (newGesture || !direction) {
        direction = step;
        accumulated = 0;
        opposite = 0;
        moved = false;
      }
      if (step !== direction) {
        // Ignore small direction glitches in a momentum burst, but accept intentional reversal.
        opposite += distance;
        if (opposite < WHEEL_DEAD_ZONE_PX) return;
        direction = step;
        accumulated = opposite - distance;
        moved = false;
      }
      opposite = 0;
      if (moved) return;

      // Precision touchpads emit a short stream of small delta events (plus momentum).
      accumulated += distance;
      if (accumulated < WHEEL_DEAD_ZONE_PX) return;
      moved = true;
      setView((current) => {
        if (!current) return current;
        return adjacentPreviewView(ids, current, step);
      });
    }

    surface.addEventListener("wheel", wheel, { passive: false });
    return () => surface.removeEventListener("wheel", wheel);
  }, [enlarged, viewKey, fullscreen]);

  if (!ids.length) return <p role="status">{t("暫無預覽")}</p>;
  return (
    <div className={"six-gallery" + (inline ? " six-gallery-inline" : "")}>
      {!inline && (
        <div className="six-gallery-head">
          <strong aria-live="polite">
            {activeLabel ? t(activeLabel) : t(labelKey)}
          </strong>
          {active ? (
            allowOverview && (
              <button
                className="gallery-overview"
                type="button"
                title={t(seven ? "顯示所有視角" : "回到六視角總覽")}
                aria-label={t(seven ? "顯示所有視角" : "顯示全部六視角")}
                onClick={() => {
                  focusOnOverview.current = active;
                  setView(undefined);
                }}
              >
                <Grid2X2 aria-hidden="true" />
              </button>
            )
          ) : (
            <small>{t("點選任一視角放大")}</small>
          )}
        </div>
      )}
      <div
        ref={gallery}
        className={
          "six-gallery-grid" +
          (seven ? " seven-gallery-grid" : "") +
          (active ? " six-gallery-focused" : "")
        }
        role="group"
        aria-label={active ? t("切換視角") : t(labelKey)}
      >
        {views.map(([id, label]) => {
          const selected = active === id;
          const state = frames[id];
          const imageURL = imageFor(id);
          return (
            <button
              ref={(element) => {
                buttons.current[id] = element;
              }}
              key={id}
              className={"six-gallery-view" + (selected ? " is-current" : "")}
              type="button"
              disabled={state === "failed" ? !canRetry : state !== "loaded"}
              aria-label={
                state === "failed"
                  ? t("重試{0}", [t(label)])
                  : active
                    ? selected
                      ? t("目前視角：{0}", [t(label)])
                      : t("檢視{0}", [t(label)])
                    : t("放大{0}", [t(label)])
              }
              aria-pressed={active ? selected : undefined}
              onClick={() => {
                if (state === "failed") retry(id);
                else if (onOpen) onOpen(id);
                else setView(id);
              }}
            >
              <span className="six-gallery-media">
                {state === "failed" ? (
                  <small role="status">{t("此視角暫不可用 · 重試")}</small>
                ) : requested.has(id) ? (
                  <img
                    draggable={false}
                    src={imageURL}
                    alt={selected ? name + " · " + t(label) : ""}
                    onLoad={() => settle(id, "loaded")}
                    onError={() => settle(id, "failed")}
                  />
                ) : (
                  <small>{t("等待預覽")}</small>
                )}
              </span>
              {!selected && (
                <span className="six-gallery-view-label">
                  {t(label)}
                  {!active && <Maximize2 aria-hidden="true" />}
                </span>
              )}
            </button>
          );
        })}
        {canEnlarge && (
          <button
            ref={enlargeButton}
            className="gallery-enlarge"
            type="button"
            data-testid="gallery-enlarge"
            title={t("全屏")}
            aria-label={t("全屏")}
            onClick={() => setFullscreen(true)}
          >
            <Maximize2 aria-hidden="true" />
          </button>
        )}
      </div>
      {fullscreen && canEnlarge && active && activeLabel && (
        <dialog
          ref={fullscreenElement}
          className="gallery-fullscreen-dialog"
          data-testid="gallery-fullscreen"
          aria-label={name + " · " + t(activeLabel)}
          onCancel={(event) => {
            event.preventDefault();
            event.stopPropagation();
            setFullscreen(false);
          }}
          onClick={(event) => {
            event.stopPropagation();
            if (event.target === event.currentTarget) setFullscreen(false);
          }}
        >
          <div className="gallery-fullscreen-content">
            <header className="gallery-fullscreen-heading">
              <strong>
                {name} · {t(activeLabel)}
              </strong>
              {detailStatus && (
                <small role="status">
                  {t(detailStatus === "loading" ? "載入中…" : "無法產生預覽")}
                </small>
              )}
              <button
                ref={fullscreenClose}
                type="button"
                className="gallery-fullscreen-close"
                aria-label={t("退出全屏")}
                title={t("退出全屏")}
                onClick={() => setFullscreen(false)}
              >
                <Minimize2 aria-hidden="true" />
              </button>
            </header>
            <div className="gallery-fullscreen-media">
              <img
                draggable={false}
                src={detailImage ?? imageFor(active)}
                alt={name + " · " + t(activeLabel)}
              />
            </div>
          </div>
        </dialog>
      )}
    </div>
  );
}
