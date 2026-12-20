import { useEffect, useRef } from "react";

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
}: {
  frame: VisualFrame;
  offset?: number[];
  mode?: TranslationMode;
  ready?: (ready: boolean) => void;
}) {
  const root = useRef<HTMLDivElement>(null);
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
      <img
        data-frame-bitmap="composite"
        alt=""
        src={png(frame.image)}
        hidden={layered}
        style={{ transform: mode === "camera" ? transform : undefined }}
      />
      {hasLayers && (
        <>
          <img
            data-frame-bitmap="background"
            alt=""
            src={png(frame.background!)}
            hidden={!layered}
          />
          <img
            data-frame-bitmap="object"
            alt=""
            src={png(frame.layer!)}
            hidden={!layered}
            style={{ transform: layered ? transform : undefined }}
          />
        </>
      )}
    </div>
  );
}
