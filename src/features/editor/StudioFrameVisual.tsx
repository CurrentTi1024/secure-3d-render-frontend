import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import {
  rasterAlphaBounds,
  rasterMotionTransform,
  type RasterBounds,
  type RasterMotion,
} from "./raster-motion";

type VisualFrame = {
  image: string;
  layer?: string;
  background?: string;
  frameSeq: number;
};
export type TranslationMode = "object" | "camera";
const png = (value: string) => "data:image/png;base64," + value;

export function StudioFrameVisual({
  frame,
  offset = [0, 0],
  mode,
  motion,
  ready,
  highlight,
}: {
  frame: VisualFrame;
  offset?: number[];
  mode?: TranslationMode;
  motion?: RasterMotion;
  ready?: (ready: boolean) => void;
  highlight?: boolean;
}) {
  const root = useRef<HTMLDivElement>(null);
  const transitionCanvas = useRef<HTMLCanvasElement>(null);
  const boundsCache = useRef<{
    image: HTMLImageElement;
    bounds: RasterBounds;
  }>();
  const [motionPainted, setMotionPainted] = useState(false);
  const outlineId = "studio-outline-" + useId().replaceAll(":", "");
  // Pre-decode every bitmap this keyed DOM layer may display. In particular,
  // promotion moves the exact staged <img>, rather than creating a new image
  // that could briefly paint old bytes after the drag transform is cleared.
  useEffect(() => {
    if (!ready || !root.current) return;
    let live = true;
    const images = [...root.current.querySelectorAll("img")];
    void Promise.all(images.map((image) => image.decode())).then(
      () => {
        if (live) ready(true);
      },
      () => {
        if (live) ready(false);
      },
    );
    return () => {
      live = false;
    };
  }, [ready]);
  useLayoutEffect(() => {
    if (!motion || ready || !root.current || !transitionCanvas.current) {
      setMotionPainted(false);
      return;
    }
    const target = transitionCanvas.current;
    const object = motion.target === "object";
    const source = root.current.querySelector<HTMLImageElement>(
      object
        ? '[data-frame-bitmap="object"]'
        : '[data-frame-bitmap="composite"]',
    );
    const background = object
      ? root.current.querySelector<HTMLImageElement>(
          '[data-frame-bitmap="background"]',
        )
      : null;
    if (
      !source?.complete ||
      !source.naturalWidth ||
      !source.naturalHeight ||
      (object && (!background?.complete || !background.naturalWidth))
    ) {
      setMotionPainted(false);
      return;
    }
    const w = source.naturalWidth,
      h = source.naturalHeight;
    if (target.width !== w) target.width = w;
    if (target.height !== h) target.height = h;
    const context = target.getContext("2d");
    if (!context) {
      setMotionPainted(false);
      return;
    }
    try {
      context.setTransform(1, 0, 0, 1, 0, 0);
      // One alpha scan only for a new rotation source, never on every pointer event.
      if (
        motion.operation === "rotate" &&
        boundsCache.current?.image !== source
      ) {
        context.clearRect(0, 0, w, h);
        context.drawImage(source, 0, 0);
        const rgba = context.getImageData(0, 0, w, h).data;
        boundsCache.current = {
          image: source,
          bounds: rasterAlphaBounds(rgba, w, h),
        };
      }
      context.clearRect(0, 0, w, h);
      if (background) context.drawImage(background, 0, 0);
      context.save();
      try {
        context.transform(
          ...rasterMotionTransform(
            motion,
            boundsCache.current?.bounds ?? {
              left: 0,
              top: 0,
              right: w,
              bottom: h,
            },
            w,
            h,
          ),
        );
        if (object && highlight) {
          // Selection feedback follows the same transient transform.
          context.shadowColor = "#1677e8";
          context.shadowBlur = 2;
        }
        context.drawImage(source, 0, 0);
      } finally {
        context.restore();
      }
      setMotionPainted(true);
    } catch {
      // Keep a known-good canonical PNG visible if a transient raster cannot paint.
      setMotionPainted(false);
    }
  }, [motion, ready, frame.frameSeq, highlight]);
  const showMotion = Boolean(motion && motionPainted && !ready);
  const transform = offset.some(Boolean)
    ? `translate(${offset[0]}px,${offset[1]}px)`
    : undefined;
  const hasLayers = !!frame.layer && !!frame.background;
  const layered = mode === "object" && hasLayers;
  return (
    <div
      ref={root}
      className="studio-frame-visual"
      data-frame-layer={ready ? "staged" : "current"}
      data-raster-motion={showMotion ? motion?.operation : undefined}
      aria-hidden="true"
    >
      {hasLayers && (
        <>
          <img
            data-frame-bitmap="background"
            draggable={false}
            alt=""
            src={png(frame.background!)}
            hidden={!layered}
          />
          {highlight && (
            <>
              <svg
                width="0"
                height="0"
                style={{ position: "absolute" }}
                aria-hidden="true"
              >
                <defs>
                  <filter
                    id={outlineId}
                    x="-4%"
                    y="-4%"
                    width="108%"
                    height="108%"
                    colorInterpolationFilters="sRGB"
                  >
                    <feMorphology
                      in="SourceAlpha"
                      operator="dilate"
                      radius="2"
                      result="expanded"
                    />
                    <feComposite
                      in="expanded"
                      in2="SourceAlpha"
                      operator="out"
                      result="ring"
                    />
                    <feFlood floodColor="#1677e8" />
                    <feComposite in2="ring" operator="in" />
                  </filter>
                </defs>
              </svg>
              <img
                data-frame-bitmap="outline"
                draggable={false}
                alt=""
                src={png(frame.layer!)}
                style={{ filter: `url(#${outlineId})`, transform }}
              />
            </>
          )}
          <img
            data-frame-bitmap="object"
            draggable={false}
            alt=""
            src={png(frame.layer!)}
            hidden={!layered}
            style={{ transform: layered ? transform : undefined }}
          />
        </>
      )}
      <img
        data-frame-bitmap="composite"
        draggable={false}
        alt=""
        src={png(frame.image)}
        hidden={layered}
        style={{ transform: mode === "camera" ? transform : undefined }}
      />
      <canvas
        ref={transitionCanvas}
        className="studio-motion-canvas"
        data-frame-motion="transient-raster"
        hidden={!showMotion}
        aria-hidden="true"
      />
    </div>
  );
}
