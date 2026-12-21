import { useEffect, useId, useRef } from "react";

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
  ready,
  highlight,
}: {
  frame: VisualFrame;
  offset?: number[];
  mode?: TranslationMode;
  ready?: (ready: boolean) => void;
  highlight?: boolean;
}) {
  const root = useRef<HTMLDivElement>(null);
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
      aria-hidden="true"
    >
      {hasLayers && (
        <>
          <img
            data-frame-bitmap="background"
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
                alt=""
                src={png(frame.layer!)}
                style={{ filter: `url(#${outlineId})`, transform }}
              />
            </>
          )}
          <img
            data-frame-bitmap="object"
            alt=""
            src={png(frame.layer!)}
            hidden={!layered}
            style={{ transform: layered ? transform : undefined }}
          />
        </>
      )}
      <img
        data-frame-bitmap="composite"
        alt=""
        src={png(frame.image)}
        hidden={layered}
        style={{ transform: mode === "camera" ? transform : undefined }}
      />
    </div>
  );
}
