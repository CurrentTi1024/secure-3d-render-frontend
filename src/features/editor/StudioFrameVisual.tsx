import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { containedRasterRect, type RasterRect } from "./frame-geometry";
import {
  localRasterSize,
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

function sizeCanvas(canvas: HTMLCanvasElement, rect: RasterRect, dpr: number) {
  const size = localRasterSize(rect.width, rect.height, dpr);
  if (!size) return false;
  if (canvas.width !== size[0]) canvas.width = size[0];
  if (canvas.height !== size[1]) canvas.height = size[1];
  // Use the exact same contain rectangle as the authoritative <img>, even
  // when integer backing-store rounding changes the intrinsic aspect slightly.
  Object.assign(canvas.style, {
    left: rect.left + "px",
    top: rect.top + "px",
    width: rect.width + "px",
    height: rect.height + "px",
    right: "auto",
    bottom: "auto",
  });
  return true;
}

function highQuality(context: CanvasRenderingContext2D) {
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
}

function paintOutline(
  context: CanvasRenderingContext2D,
  source: HTMLImageElement,
  width: number,
  height: number,
  rect: RasterRect,
) {
  const density = Math.min(width / rect.width, height / rect.height);
  context.save();
  try {
    context.setTransform(1, 0, 0, 1, 0, 0);
    highQuality(context);
    context.clearRect(0, 0, width, height);
    context.drawImage(source, 0, 0, width, height);
    const original = context.getImageData(0, 0, width, height);
    // The halo is a continuous alpha gradient. Subtract the unmodified
    // silhouette numerically rather than overlaying color on materials
    // (including partially transparent surfaces).
    const nativeBlur =
      typeof (context as { filter?: string }).filter === "string";
    let halo: ImageData;
    if (nativeBlur) {
      context.clearRect(0, 0, width, height);
      context.filter = `blur(${1.25 * density}px)`;
      context.drawImage(source, 0, 0, width, height);
      context.filter = "none";
      halo = context.getImageData(0, 0, width, height);
    } else {
      // Older browsers without Canvas filter: bounded separable tent samples
      // over the same continuous alpha, only once per decoded frame/size.
      halo = context.createImageData(width, height);
      const step = Math.max(1, Math.round(density));
      const sample = (x: number, y: number) =>
        x >= 0 && x < width && y >= 0 && y < height
          ? original.data[(y * width + x) * 4 + 3]
          : 0;
      for (let y = 0; y < height; y++)
        for (let x = 0; x < width; x++) {
          const blurred =
            (4 * sample(x, y) +
              2 *
                (sample(x - step, y) +
                  sample(x + step, y) +
                  sample(x, y - step) +
                  sample(x, y + step)) +
              sample(x - step, y - step) +
              sample(x + step, y - step) +
              sample(x - step, y + step) +
              sample(x + step, y + step)) /
            16;
          halo.data[(y * width + x) * 4 + 3] = blurred;
        }
    }
    for (let i = 0; i < halo.data.length; i += 4) {
      const alpha = Math.min(
        255,
        Math.max(0, halo.data[i + 3] - original.data[i + 3]) * 2.5,
      );
      halo.data[i] = 22;
      halo.data[i + 1] = 119;
      halo.data[i + 2] = 232;
      halo.data[i + 3] = alpha;
    }
    context.putImageData(halo, 0, 0);
  } finally {
    context.restore();
  }
}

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
  const outlineCanvas = useRef<HTMLCanvasElement>(null);
  const boundsCache = useRef<{
    image: HTMLImageElement;
    bounds: RasterBounds;
  }>();
  const [motionPainted, setMotionPainted] = useState(false);
  const [decoded, setDecoded] = useState(false);
  const [outlinePainted, setOutlinePainted] = useState(false);
  const [layout, setLayout] = useState({ width: 0, height: 0, dpr: 1 });
  const hasLayers = !!frame.layer && !!frame.background;
  useLayoutEffect(() => {
    const element = root.current;
    if (!element) return;
    const update = () => {
      const { width, height } = element.getBoundingClientRect();
      const dpr = window.devicePixelRatio;
      setLayout((previous) =>
        previous.width === width &&
        previous.height === height &&
        previous.dpr === dpr
          ? previous
          : { width, height, dpr },
      );
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    window.addEventListener("resize", update);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", update);
    };
  }, []);
  // Pre-decode every bitmap this keyed DOM layer may display. In particular,
  // promotion moves the exact staged <img>, rather than creating a new image
  // that could briefly paint old bytes after the drag transform is cleared.
  useEffect(() => {
    if (!root.current) return;
    let live = true;
    const images = [...root.current.querySelectorAll("img")];
    void Promise.all(images.map((image) => image.decode())).then(
      () => {
        if (live) {
          setDecoded(true);
          ready?.(true);
        }
      },
      () => {
        if (live) {
          setDecoded(false);
          ready?.(false);
        }
      },
    );
    return () => {
      live = false;
    };
  }, [frame.frameSeq, ready]);
  useLayoutEffect(() => {
    const target = outlineCanvas.current;
    const source = root.current?.querySelector<HTMLImageElement>(
      '[data-frame-bitmap="object"]',
    );
    const rect =
      source &&
      containedRasterRect(
        { left: 0, top: 0, width: layout.width, height: layout.height },
        source.naturalWidth,
        source.naturalHeight,
      );
    if (
      !highlight ||
      !decoded ||
      !target ||
      !source?.complete ||
      !rect ||
      !sizeCanvas(target, rect, layout.dpr)
    ) {
      setOutlinePainted(false);
      return;
    }
    const context = target.getContext("2d", { willReadFrequently: true });
    if (!context) {
      setOutlinePainted(false);
      return;
    }
    try {
      paintOutline(context, source, target.width, target.height, rect);
      setOutlinePainted(true);
    } catch {
      // A visual embellishment must never hide the canonical PNG.
      setOutlinePainted(false);
    }
  }, [decoded, frame.frameSeq, highlight, layout]);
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
    const rect = containedRasterRect(
      { left: 0, top: 0, width: layout.width, height: layout.height },
      w,
      h,
    );
    if (!rect || !sizeCanvas(target, rect, layout.dpr)) {
      setMotionPainted(false);
      return;
    }
    const context = target.getContext("2d");
    if (!context) {
      setMotionPainted(false);
      return;
    }
    try {
      // One alpha scan only for a new rotation source, never on every pointer event.
      // Scan in canonical pixel coordinates, independently of local DPR.
      if (
        motion.operation === "rotate" &&
        boundsCache.current?.image !== source
      ) {
        const scan = document.createElement("canvas");
        scan.width = w;
        scan.height = h;
        const pixels = scan.getContext("2d", { willReadFrequently: true });
        if (!pixels) throw new Error("Canvas unavailable");
        try {
          pixels.drawImage(source, 0, 0);
          const rgba = pixels.getImageData(0, 0, w, h).data;
          boundsCache.current = {
            image: source,
            bounds: rasterAlphaBounds(rgba, w, h),
          };
        } finally {
          scan.width = scan.height = 0;
        }
      }
      context.setTransform(1, 0, 0, 1, 0, 0);
      context.clearRect(0, 0, target.width, target.height);
      highQuality(context);
      // Motion math is still expressed in canonical pixels. Only the final
      // local raster is oversampled/filtered; requests and picking are unchanged.
      context.setTransform(target.width / w, 0, 0, target.height / h, 0, 0);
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
        context.drawImage(source, 0, 0);
        // Reuse the exact static outline bitmap under the same affine
        // transform, for camera and object gestures alike.
        if (highlight && outlinePainted && outlineCanvas.current)
          context.drawImage(outlineCanvas.current, 0, 0, w, h);
      } finally {
        context.restore();
      }
      setMotionPainted(true);
    } catch {
      // Keep a known-good canonical PNG visible if a transient raster cannot paint.
      setMotionPainted(false);
    }
  }, [motion, ready, frame.frameSeq, highlight, layout, outlinePainted]);
  const showMotion = Boolean(motion && motionPainted && !ready);
  const transform = offset.some(Boolean)
    ? `translate(${offset[0]}px,${offset[1]}px)`
    : undefined;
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
            <canvas
              ref={outlineCanvas}
              className="studio-outline-canvas"
              data-frame-bitmap="outline"
              hidden={!outlinePainted || showMotion}
              style={{ transform }}
            />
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
