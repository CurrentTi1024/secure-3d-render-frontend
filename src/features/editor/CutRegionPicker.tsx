import { useEffect, useRef, useState } from "react";
import { t } from "../../i18n/locale";
import {
  projectCutBox,
  cutSchematicRect,
  type CutBounds,
  type CutView,
} from "./surface-cut";

type Point = [number, number];
const clamp = (v: number) => Math.max(0, Math.min(1, v));
const W = 220,
  H = 112;
export function CutRegionPicker({
  view,
  bounds,
  disabled,
  selected,
  choose,
}: {
  view: CutView;
  bounds: CutBounds;
  disabled: boolean;
  selected?: CutBounds;
  choose: (box: CutBounds) => void;
}) {
  const svg = useRef<SVGSVGElement>(null);
  const start = useRef<Point>();
  const pointer = useRef<number>();
  const [drag, setDrag] = useState<[Point, Point]>();
  const usable = !!projectCutBox(view, [0.35, 0.35], [0.65, 0.65], bounds);
  const rectangle =
    drag ?? (selected && cutSchematicRect(view, selected, bounds));
  useEffect(() => {
    // A keyboard action may start a request or change direction while the
    // mouse is captured. Abandon that old gesture instead of applying it to
    // the newly locked controls or a different coordinate projection.
    const id = pointer.current;
    if (id === undefined) return;
    start.current = undefined;
    pointer.current = undefined;
    setDrag(undefined);
    if (svg.current?.hasPointerCapture(id))
      svg.current.releasePointerCapture(id);
  }, [view, bounds, disabled]);
  function point(event: React.PointerEvent<SVGSVGElement>): Point {
    const rect = event.currentTarget.getBoundingClientRect();
    return [
      clamp((event.clientX - rect.left) / rect.width),
      clamp((event.clientY - rect.top) / rect.height),
    ];
  }
  function finish(event: React.PointerEvent<SVGSVGElement>) {
    if (!start.current || pointer.current !== event.pointerId) return;
    const box = projectCutBox(view, start.current, point(event), bounds);
    if (box && !disabled && usable) choose(box);
    start.current = undefined;
    pointer.current = undefined;
    setDrag(undefined);
  }
  return (
    <div className="surface-cut-picker">
      <small>{t("模型範圍示意・拖曳選取（非實際影像）")}</small>
      <svg
        ref={svg}
        aria-label={t("模型範圍示意・拖曳選取（非實際影像）")}
        data-testid="surface-cut-region"
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        className={disabled || !usable ? "unavailable" : ""}
        onPointerDown={(e) => {
          if (
            disabled ||
            !usable ||
            e.button !== 0 ||
            !e.isPrimary ||
            pointer.current !== undefined
          )
            return;
          pointer.current = e.pointerId;
          e.currentTarget.setPointerCapture(e.pointerId);
          start.current = point(e);
          setDrag([start.current, start.current]);
        }}
        onPointerMove={(e) => {
          if (!disabled && start.current && pointer.current === e.pointerId)
            setDrag([start.current, point(e)]);
        }}
        onPointerUp={finish}
        onPointerCancel={(e) => {
          if (pointer.current !== e.pointerId) return;
          start.current = undefined;
          pointer.current = undefined;
          setDrag(undefined);
        }}
        onLostPointerCapture={(e) => {
          if (pointer.current !== e.pointerId) return;
          start.current = undefined;
          pointer.current = undefined;
          setDrag(undefined);
        }}
      >
        <rect
          x={1}
          y={1}
          width={W - 2}
          height={H - 2}
          rx={8}
          fill="#eef3f9"
          stroke="#b5c3d6"
          strokeDasharray="4 3"
        />
        <path
          d={`M 0 ${H / 2} H ${W} M ${W / 2} 0 V ${H}`}
          stroke="#d3dfec"
          strokeDasharray="3 4"
        />
        {rectangle && (
          <rect
            x={Math.min(rectangle[0][0], rectangle[1][0]) * W}
            y={Math.min(rectangle[0][1], rectangle[1][1]) * H}
            width={Math.abs(rectangle[0][0] - rectangle[1][0]) * W}
            height={Math.abs(rectangle[0][1] - rectangle[1][1]) * H}
            fill="#d9eaff"
            stroke="#1768ca"
            strokeWidth="2"
          />
        )}
      </svg>
      <button
        type="button"
        disabled={disabled || !usable}
        onClick={() => {
          const box = projectCutBox(view, [0.35, 0.35], [0.65, 0.65], bounds);
          if (box) choose(box);
        }}
      >
        {t("置中裁切範圍")}
      </button>
    </div>
  );
}
