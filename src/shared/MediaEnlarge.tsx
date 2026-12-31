import { Maximize2, Minimize2, Minus, Plus } from "lucide-react";
import { useEffect, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { t } from "../i18n/locale";
import "./media-enlarge.css";

type Marker = { x: number; y: number; positive: boolean };
type Props = {
  src: string;
  label: string;
  points?: readonly Marker[];
  /** The current validated provider mask is an opaque grayscale PNG. */
  mask?: string;
  /** Legacy fixture already provides a colored overlay. */
  overlay?: string;
  video?: RefObject<HTMLVideoElement>;
  thumbnail?: boolean;
};
type OpenVideo = {
  element: HTMLVideoElement;
  time: number;
  wasPlaying: boolean;
  url: string;
};

/** Read-only optical inspection. Never invokes a generation or editing API. */
export function MediaEnlarge(props: Props) {
  const [open, setOpen] = useState<string>();
  const trigger = useRef<HTMLButtonElement>(null);
  const original = useRef<OpenVideo>();
  const { src, video, label, thumbnail } = props;

  function start() {
    const element = video?.current;
    if (video && (!element || !element.videoWidth)) return;
    if (element) {
      original.current = {
        element,
        time: element.currentTime,
        wasPlaying: !element.paused && !element.ended,
        url: element.currentSrc,
      };
      element.pause();
    }
    setOpen(src);
  }

  function restore() {
    const state = original.current;
    original.current = undefined;
    // The preview has its own read-only playhead. Never seek or write back to
    // the editor's video: doing so could invalidate the actual annotated PTS.
    if (
      state?.wasPlaying &&
      state.element.isConnected &&
      state.element.currentSrc === state.url
    )
      void state.element.play().catch(() => {});
  }
  useEffect(() => {
    if (open && open !== src) {
      restore();
      setOpen(undefined);
    }
  }, [open, src]);
  useEffect(() => () => restore(), []);

  return (
    <>
      <button
        ref={trigger}
        type="button"
        className={
          thumbnail ? "media-enlarge-thumbnail" : "media-enlarge-trigger"
        }
        title={t("放大{0}", [label])}
        aria-label={t("放大{0}", [label])}
        onClick={(event) => {
          event.stopPropagation();
          start();
        }}
      >
        {thumbnail && <img src={src} alt="" draggable={false} />}
        <Maximize2 aria-hidden="true" />
      </button>
      {open === src &&
        createPortal(
          <MediaInspection
            {...props}
            initialTime={original.current?.time}
            close={() => {
              setOpen(undefined);
              restore();
              requestAnimationFrame(() => trigger.current?.focus());
            }}
          />,
          document.body,
        )}
    </>
  );
}

function MediaInspection({
  src,
  label,
  points,
  mask,
  overlay,
  video,
  initialTime,
  close,
}: Props & { initialTime?: number; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const [aspect, setAspect] = useState<number>();
  const [zoom, setZoom] = useState(1);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    element.showModal();
    closeButton.current?.focus();
    return () => element.close();
  }, []);
  return (
    <dialog
      ref={dialog}
      className="media-inspection-dialog"
      aria-label={label}
      data-testid="media-inspection"
      onKeyDown={(event) => event.stopPropagation()}
      onCancel={(event) => {
        event.preventDefault();
        event.stopPropagation();
        close();
      }}
      onClick={(event) => {
        event.stopPropagation();
        if (event.target === event.currentTarget) close();
      }}
    >
      <div className="media-inspection-content">
        <header className="media-inspection-heading">
          <strong>{label}</strong>
          <div className="media-inspection-tools">
            {!video && aspect && !failed && (
              <>
                <button
                  type="button"
                  title={t("縮小")}
                  aria-label={t("縮小")}
                  disabled={zoom === 1}
                  onClick={() => setZoom((value) => Math.max(1, value / 2))}
                >
                  <Minus aria-hidden="true" />
                </button>
                <span aria-live="polite">{zoom}×</span>
                <button
                  type="button"
                  title={t("放大")}
                  aria-label={t("放大")}
                  disabled={zoom === 4}
                  onClick={() => setZoom((value) => Math.min(4, value * 2))}
                >
                  <Plus aria-hidden="true" />
                </button>
              </>
            )}
            <button
              ref={closeButton}
              type="button"
              title={t("退出全屏")}
              aria-label={t("退出全屏")}
              onClick={close}
            >
              <Minimize2 aria-hidden="true" />
            </button>
          </div>
        </header>
        <div
          className="media-inspection-viewport"
          onDragStart={(event) => event.preventDefault()}
        >
          {failed ? (
            <p role="alert">{t(video ? "影片無法讀取。" : "圖片無法讀取。")}</p>
          ) : video ? (
            <video
              src={src}
              draggable={false}
              aria-label={label}
              playsInline
              muted
              controls
              preload="auto"
              onLoadedMetadata={(event) => {
                const el = event.currentTarget;
                if (initialTime !== undefined && Number.isFinite(el.duration))
                  el.currentTime = Math.min(initialTime, el.duration);
              }}
              onError={() => setFailed(true)}
            />
          ) : (
            <div
              className="media-inspection-image"
              style={
                {
                  "--inspection-aspect": aspect ?? 1,
                  "--inspection-zoom": zoom,
                } as React.CSSProperties
              }
              data-ready={!!aspect}
            >
              <img
                draggable={false}
                src={src}
                alt={label}
                onLoad={(event) => {
                  const { naturalWidth, naturalHeight } = event.currentTarget;
                  if (naturalWidth && naturalHeight)
                    setAspect(naturalWidth / naturalHeight);
                  else setFailed(true);
                }}
                onError={() => setFailed(true)}
              />
              {mask && (
                <div
                  aria-hidden="true"
                  className="media-inspection-mask"
                  style={{ maskImage: `url("data:image/png;base64,${mask}")` }}
                />
              )}
              {overlay && (
                <img
                  className="media-inspection-overlay"
                  aria-hidden="true"
                  draggable={false}
                  src={overlay}
                  alt=""
                  onError={() => setFailed(true)}
                />
              )}
              {points?.map((point, index) => (
                <i
                  key={index}
                  aria-hidden="true"
                  className={point.positive ? "keep" : "exclude"}
                  style={{
                    left: point.x * 100 + "%",
                    top: point.y * 100 + "%",
                  }}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </dialog>
  );
}
