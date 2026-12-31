import { useEffect, useRef, useState } from "react";
import { t } from "../../i18n/locale";
import { MediaEnlarge } from "../../shared/MediaEnlarge";
import { binaryMaskOverlay } from "../../shared/mask-overlay";
import { RobotLoading } from "../../shared/RobotRunner";
import type { ImageSelection } from "./media";

// Render preview only. The original binary mask (not this colored raster) is submitted.
export function previewSize(width: number, height: number): [number, number] {
  const scale = Math.min(1, 800 / Math.max(width, height));
  return [
    Math.max(1, Math.round(width * scale)),
    Math.max(1, Math.round(height * scale)),
  ];
}
function image(src: string) {
  const img = new Image();
  img.src = src;
  return img.decode().then(() => img);
}
export function MaskPreview({
  frame,
  mask,
  onReady,
}: {
  frame: string;
  mask: ImageSelection;
  onReady: (ready: boolean) => void;
}) {
  const host = useRef<HTMLCanvasElement>(null);
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);
  const [width, height] = previewSize(mask.width, mask.height);
  useEffect(() => {
    let disposed = false;
    setReady(false);
    setFailed(false);
    onReady(false);
    void Promise.all([
      image(frame),
      binaryMaskOverlay(mask.maskBase64, width, height),
    ])
      .then(([base, color]) => {
        if (disposed) {
          color.width = color.height = 0;
          return;
        }
        if (
          base.naturalWidth !== mask.width ||
          base.naturalHeight !== mask.height
        )
          throw Error("Source and mask dimensions differ.");
        const ctx = host.current?.getContext("2d");
        if (!ctx) throw Error("Canvas unavailable");
        ctx.clearRect(0, 0, width, height);
        ctx.drawImage(base, 0, 0, width, height);
        ctx.drawImage(color, 0, 0);
        color.width = color.height = 0;
        setReady(true);
        onReady(true);
      })
      .catch(() => {
        if (!disposed) {
          setFailed(true);
          onReady(false);
        }
      });
    return () => {
      disposed = true;
    };
  }, [frame, mask, width, height, onReady]);
  return (
    <div
      className="generation-mask"
      onDragStart={(event) => event.preventDefault()}
      style={
        {
          "--frame-aspect": String(mask.width / mask.height),
        } as React.CSSProperties
      }
    >
      <canvas
        ref={host}
        hidden={!ready}
        width={width}
        height={height}
        role="img"
        aria-label={t("服務端產生的分割預覽")}
      />
      {ready && (
        <MediaEnlarge
          src={frame}
          mask={mask.maskBase64}
          label={t("服務端產生的分割預覽")}
        />
      )}
      {failed ? (
        <small role="alert">{t("無法產生預覽")}</small>
      ) : (
        !ready && <RobotLoading compact label={t("載入中…")} />
      )}
    </div>
  );
}
