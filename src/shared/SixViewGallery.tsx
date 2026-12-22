import { t } from "../i18n/locale";
import { Grid2X2, Maximize2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { orthographicViews } from "./workshop-flow";

export type OrthoView = (typeof orthographicViews)[number][0];

type FrameState = "loaded" | "failed" | "retrying";
const WHEEL_IDLE_MS = 170;
const WHEEL_DEAD_ZONE_PX = 24;

type Props = {
  name: string;
  source: (view: OrthoView) => string;
  initialView?: OrthoView;
  inline?: boolean;
  allowOverview?: boolean;
  onOpen?: (view: OrthoView) => void;
};

export function SixViewGallery({
  name,
  source,
  initialView,
  inline,
  allowOverview = true,
  onOpen,
}: Props) {
  const [frames, setFrames] = useState<Partial<Record<OrthoView, FrameState>>>(
    {},
  );
  const [view, setView] = useState(initialView);
  const [attempts, setAttempts] = useState<Partial<Record<OrthoView, number>>>(
    {},
  );
  const gallery = useRef<HTMLDivElement>(null);
  const focusOnOverview = useRef<OrthoView>();
  const buttons = useRef<Partial<Record<OrthoView, HTMLButtonElement | null>>>(
    {},
  );
  const prioritized = initialView
    ? [
        ...orthographicViews.filter(([id]) => id === initialView),
        ...orthographicViews.filter(([id]) => id !== initialView),
      ]
    : orthographicViews;
  // At most two unanswered image requests; settle each before queuing its successor.
  const requested = new Set(
    prioritized.slice(0, 2 + Object.keys(frames).length).map(([id]) => id),
  );
  const canRetry =
    [...requested].filter((id) => !frames[id] || frames[id] === "retrying")
      .length < 2;
  const active = inline ? undefined : view;
  const activeLabel = orthographicViews.find(([id]) => id === active)?.[1];
  const enlarged = !!active;

  function settle(id: OrthoView, state: FrameState) {
    setFrames((current) =>
      current[id] === state ? current : { ...current, [id]: state },
    );
  }
  function retry(id: OrthoView) {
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
    if (!enlarged || !surface) return;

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
        const index = orthographicViews.findIndex(([id]) => id === current);
        const count = orthographicViews.length;
        return orthographicViews[(index + step + count) % count][0];
      });
    }

    surface.addEventListener("wheel", wheel, { passive: false });
    return () => surface.removeEventListener("wheel", wheel);
  }, [enlarged]);

  return (
    <div className={"six-gallery" + (inline ? " six-gallery-inline" : "")}>
      {!inline && (
        <div className="six-gallery-head">
          <strong aria-live="polite">
            {activeLabel ? t(activeLabel) : t("六視角預覽")}
          </strong>
          {active ? (
            allowOverview && (
              <button
                className="gallery-overview"
                type="button"
                title={t("回到六視角總覽")}
                aria-label={t("顯示全部六視角")}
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
        className={"six-gallery-grid" + (active ? " six-gallery-focused" : "")}
        role="group"
        aria-label={active ? t("切換視角") : t("六視角預覽")}
      >
        {orthographicViews.map(([id, label]) => {
          const selected = active === id;
          const state = frames[id];
          const baseURL = source(id);
          const imageURL = attempts[id]
            ? baseURL +
              (baseURL.includes("?") ? "&" : "?") +
              "retry=" +
              attempts[id]
            : baseURL;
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
      </div>
    </div>
  );
}
