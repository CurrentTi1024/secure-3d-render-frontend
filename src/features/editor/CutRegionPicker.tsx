import { MediaEnlarge } from "../../shared/MediaEnlarge";
import { useEffect, useRef, useState } from "react";
import { Circle, Pentagon, Scan, SquareDashed, Undo2 } from "lucide-react";
import { t } from "../../i18n/locale";
import { GuidedButton } from "../../shared/GuidedButton";
import { editorGuidance as guidance } from "../../i18n/editor-guidance";
import type { CutSource } from "./surface-cut";
import {
  CUT_HEIGHT,
  CUT_WIDTH,
  MAX_CUT_POINTS,
  boxFromPoints,
  cutPixelDistance,
  cutPoint,
  moveSelection,
  rasterPointer,
  resizeSelection,
  selectionBox,
  selectionWidthHeightMm,
  simplePolygon,
  validSelection,
  type CutPoint,
  type CutSelection,
  type CutShape,
} from "./surface-cut-selection";

const shapeLabels = {
  rectangle: "矩形",
  ellipse: "圓形／橢圓",
  polygon: "多邊形套索",
} as const;
const roundMm = (n: number) => Number(n.toFixed(2));
type Gesture = {
  id: number;
  action: string;
  start: CutPoint;
  previous?: CutSelection;
};

function PrecisionFields({
  selection,
  source,
  disabled,
  circle,
  onEditing,
  choose,
}: {
  selection: CutSelection;
  source: CutSource;
  disabled: boolean;
  circle: boolean;
  onEditing: (active: boolean) => void;
  choose: (selection: CutSelection) => void;
}) {
  const spanY = source.spanM * 1000,
    spanX = (spanY * CUT_WIDTH) / CUT_HEIGHT;
  const [l, top, r, b] = selectionBox(selection);
  const values = [
    l * spanX,
    top * spanY,
    (r - l) * spanX,
    (b - top) * spanY,
  ].map(roundMm);
  const [fields, setFields] = useState(values.map(String));
  const [error, setError] = useState(false);
  const fieldKey = JSON.stringify(values);
  useEffect(() => {
    setFields(values.map(String));
    setError(false);
  }, [fieldKey]); // Geometry changes externally only on an accepted selection.
  function commit(i: number) {
    const value = fields[i].trim() === "" ? NaN : Number(fields[i]);
    const normalized = value / (i === 0 || i === 2 ? spanX : spanY);
    let next: [number, number, number, number] = [l, top, r, b];
    if (i === 0) next = [normalized, top, normalized + r - l, b];
    if (i === 1) next = [l, normalized, r, normalized + b - top];
    if (i === 2)
      next = [
        l,
        top,
        l + normalized,
        circle && selection.shape === "ellipse" ? top + value / spanY : b,
      ];
    if (i === 3)
      next = [
        l,
        top,
        circle && selection.shape === "ellipse" ? l + value / spanX : r,
        top + normalized,
      ];
    const result: CutSelection = {
      shape: selection.shape as "rectangle" | "ellipse",
      bbox: next.map((n) => Number(n.toFixed(7))) as typeof next,
    };
    if (!validSelection(result)) {
      setError(true);
      setFields(values.map(String));
    } else if (value !== values[i]) choose(result);
    onEditing(false);
  }
  return (
    <details className="surface-cut-precision">
      <summary>{t("精確調整（選用）")}</summary>
      <fieldset disabled={disabled}>
        {(["距影像左緣", "距影像上緣", "寬度", "高度"] as const).map(
          (label, i) => (
            <label key={label}>
              {t(label)} · mm
              <input
                type="number"
                inputMode="decimal"
                step="any"
                min="0"
                value={fields[i]}
                aria-label={t(label) + " (mm)"}
                onFocus={() => onEditing(true)}
                onChange={(e) =>
                  setFields((prev) =>
                    prev.map((f, j) => (j === i ? e.target.value : f)),
                  )
                }
                onBlur={() => commit(i)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.stopPropagation();
                    e.currentTarget.blur();
                  }
                }}
              />
            </label>
          ),
        )}
        {error && (
          <span role="alert" className="surface-cut-validation">
            {t("選取範圍不得超出影像。")}
          </span>
        )}
      </fieldset>
    </details>
  );
}

export function CutRegionPicker({
  source,
  disabled,
  disabledReason,
  selected,
  choose,
  onEditing,
}: {
  source: CutSource;
  disabled: boolean;
  disabledReason?: string;
  selected?: CutSelection;
  choose: (selection?: CutSelection) => void;
  onEditing: (editing: boolean) => void;
}) {
  const svg = useRef<SVGSVGElement>(null);
  const pointer = useRef<Gesture>();
  const [tool, setTool] = useState<CutShape>("rectangle");
  const [circle, setCircle] = useState(false);
  const [draft, setDraft] = useState<CutPoint[]>();
  const [temp, setTemp] = useState<CutSelection>();
  const [hover, setHover] = useState<CutPoint>();
  const [issue, setIssue] = useState("");
  const [keyboard, setKeyboard] = useState(false);
  const [cursor, setCursor] = useState<CutPoint>([0.5, 0.5]);
  const keyStart = useRef<CutPoint>();
  const rendered = temp ?? selected;
  const editingCallback = useRef(onEditing);
  editingCallback.current = onEditing;
  useEffect(() => {
    if (!disabled) return;
    const active = pointer.current;
    pointer.current = undefined;
    keyStart.current = undefined;
    setDraft(undefined);
    setTemp(undefined);
    setHover(undefined);
    if (active && svg.current?.hasPointerCapture(active.id))
      svg.current.releasePointerCapture(active.id);
    editingCallback.current(false);
  }, [disabled]);
  useEffect(() => () => editingCallback.current(false), []);
  function clear() {
    if (disabled) return;
    const active = pointer.current;
    pointer.current = undefined;
    if (active && svg.current?.hasPointerCapture(active.id))
      svg.current.releasePointerCapture(active.id);
    setDraft(undefined);
    setTemp(undefined);
    setHover(undefined);
    keyStart.current = undefined;
    setIssue("");
    choose(undefined);
    onEditing(false);
  }
  function changeTool(next: CutShape) {
    if (disabled || next === tool) return;
    setTool(next);
    clear();
  }
  function commit(next: CutSelection) {
    if (disabled) return;
    if (!validSelection(next)) {
      setIssue(t("選取範圍太小或輪廓線交叉。"));
      return;
    }
    setIssue("");
    choose(next);
  }
  function finishPolygon(points = draft) {
    if (!points || disabled) return;
    const candidate: CutSelection = { shape: "polygon", points };
    if (!validSelection(candidate)) {
      setIssue(t("請完成至少三個節點的不交叉輪廓。"));
      return;
    }
    setDraft(undefined);
    setHover(undefined);
    commit(candidate);
    onEditing(false);
  }
  function append(p: CutPoint, close = false) {
    if (disabled) return;
    const points = draft ?? [];
    if (points.length >= 3 && (close || cutPixelDistance(points[0], p) < 14)) {
      finishPolygon(points);
      return;
    }
    if (points.length >= MAX_CUT_POINTS) {
      setIssue(t("多邊形最多 64 個節點。"));
      return;
    }
    if (points.length && cutPixelDistance(points[points.length - 1], p) < 2)
      return;
    const next = [...points, p];
    if (!simplePolygon(next, false)) {
      setIssue(t("輪廓線不可交叉。"));
      return;
    }
    onEditing(true);
    if (selected) choose(undefined);
    setIssue("");
    setDraft(next);
  }
  function undoPoint() {
    if (disabled || !draft?.length) return;
    const next = draft.slice(0, -1);
    setDraft(next.length ? next : undefined);
    setIssue("");
    if (!next.length) onEditing(false);
  }
  function update(g: Gesture, p: CutPoint, shift: boolean): CutSelection {
    const previous = g.previous;
    if (g.action === "move" && previous)
      return moveSelection(previous, p[0] - g.start[0], p[1] - g.start[1]);
    if (g.action !== "new" && previous)
      return resizeSelection(previous, g.action, p, circle || shift);
    return {
      shape: tool as "rectangle" | "ellipse",
      bbox: boxFromPoints(g.start, p, tool === "ellipse" && (circle || shift)),
    };
  }
  function finish(e: React.PointerEvent<SVGSVGElement>) {
    const g = pointer.current;
    if (!g || g.id !== e.pointerId) return;
    pointer.current = undefined;
    setTemp(undefined);
    const p = rasterPointer(e.currentTarget, e.clientX, e.clientY, true);
    if (!disabled && p) {
      const next = update(g, p, e.shiftKey);
      if (validSelection(next)) commit(next);
      else setIssue(t("選取範圍太小或輪廓線交叉。"));
    }
    onEditing(false);
  }
  function cancelGesture(e: React.PointerEvent<SVGSVGElement>) {
    if (pointer.current?.id !== e.pointerId) return;
    pointer.current = undefined;
    setTemp(undefined);
    onEditing(false);
  }
  function keyDown(e: React.KeyboardEvent<SVGSVGElement>) {
    if (disabled) return;
    const arrows: Record<string, CutPoint> = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    };
    const step = e.shiftKey ? 10 : 1;
    if (e.key === "Escape" && (draft || pointer.current || keyStart.current)) {
      e.preventDefault();
      e.stopPropagation();
      setDraft(undefined);
      setTemp(undefined);
      setHover(undefined);
      keyStart.current = undefined;
      const g = pointer.current;
      pointer.current = undefined;
      if (g && e.currentTarget.hasPointerCapture(g.id))
        e.currentTarget.releasePointerCapture(g.id);
      onEditing(false);
      setIssue("");
      return;
    }
    if (e.key === "Delete" || (e.key === "Backspace" && !draft)) {
      e.stopPropagation();
      e.preventDefault();
      clear();
      return;
    }
    if (e.key === "Backspace" && draft) {
      e.stopPropagation();
      e.preventDefault();
      undoPoint();
      return;
    }
    if (arrows[e.key]) {
      e.stopPropagation();
      e.preventDefault();
      setKeyboard(true);
      const [dx, dy] = arrows[e.key];
      if (selected && !draft && !keyStart.current)
        commit(
          moveSelection(
            selected,
            (dx * step) / CUT_WIDTH,
            (dy * step) / CUT_HEIGHT,
          ),
        );
      else {
        const p = cutPoint(
          cursor[0] + (dx * step) / CUT_WIDTH,
          cursor[1] + (dy * step) / CUT_HEIGHT,
        );
        setCursor(p);
        if (keyStart.current && tool !== "polygon")
          setTemp({
            shape: tool,
            bbox: boxFromPoints(
              keyStart.current,
              p,
              circle && tool === "ellipse",
            ),
          });
        else setHover(p);
      }
      return;
    }
    if (e.key === " " || e.key === "Enter") {
      e.stopPropagation();
      e.preventDefault();
      setKeyboard(true);
      if (tool === "polygon") {
        if (e.key === "Enter") finishPolygon();
        else append(cursor);
      } else if (!keyStart.current) {
        keyStart.current = cursor;
        choose(undefined);
        onEditing(true);
      } else {
        const next: CutSelection = {
          shape: tool,
          bbox: boxFromPoints(
            keyStart.current,
            cursor,
            circle && tool === "ellipse",
          ),
        };
        keyStart.current = undefined;
        setTemp(undefined);
        commit(next);
        onEditing(false);
      }
    }
  }
  function toggleCircle() {
    if (disabled) return;
    setCircle(!circle);
    if (!circle && selected?.shape === "ellipse") {
      const [l, t, r, b] = selected.bbox;
      const next: CutSelection = {
        shape: "ellipse",
        bbox: boxFromPoints([l, t], [r, b], true),
      };
      if (validSelection(next)) commit(next);
    }
  }
  const toPx = (p: CutPoint) => [p[0] * CUT_WIDTH, p[1] * CUT_HEIGHT] as const;
  const polyPoints = (pts: CutPoint[]) =>
    pts.map((p) => toPx(p).join(",")).join(" ");
  const drawNode = (p: CutPoint, id: string, start = false) => {
    const [x, y] = toPx(p);
    return (
      <g key={id} data-handle={id} className="surface-cut-node">
        <circle
          data-handle={id}
          cx={x}
          cy={y}
          r={23}
          fill="transparent"
          stroke="none"
        />
        <circle
          data-handle={id}
          cx={x}
          cy={y}
          r={start ? 11 : 8}
          className={
            start ? "surface-cut-node-start" : "surface-cut-node-visible"
          }
        />
      </g>
    );
  };
  return (
    <div className="surface-cut-picker">
      <div
        className="surface-cut-tool-row"
        role="group"
        aria-label={t("裁切工具")}
      >
        {(["rectangle", "ellipse", "polygon"] as const).map((value, i) => {
          const Icon = [SquareDashed, Circle, Pentagon][i];
          return (
            <GuidedButton
              key={value}
              type="button"
              data-testid={"cut-tool-" + value}
              aria-pressed={value === tool}
              disabled={disabled}
              reason={disabledReason}
              onClick={() => changeTool(value)}
            >
              <Icon size={17} />
              <span>{t(shapeLabels[value])}</span>
            </GuidedButton>
          );
        })}
      </div>
      <div className="surface-cut-pick-canvas media-inspectable">
        <svg
          ref={svg}
          data-testid="surface-cut-region"
          viewBox="0 0 1000 700"
          preserveAspectRatio="xMidYMid meet"
          role="application"
          tabIndex={disabled ? -1 : 0}
          aria-label={t("在模型影像上選取裁切區域")}
          aria-disabled={disabled}
          aria-description={disabled ? disabledReason : undefined}
          onKeyDown={keyDown}
          onPointerDown={(e) => {
            if (disabled || !e.isPrimary || e.button !== 0 || pointer.current)
              return;
            const p = rasterPointer(e.currentTarget, e.clientX, e.clientY);
            if (!p) return;
            const hit = (e.target as SVGElement).dataset;
            setKeyboard(false);
            setIssue("");
            e.currentTarget.focus({ preventScroll: true });
            if (tool === "polygon" && draft) {
              append(p, hit.handle === "draft0");
              return;
            }
            if (
              tool === "polygon" &&
              (!selected || (!hit.handle && !hit.action))
            ) {
              append(p);
              return;
            }
            pointer.current = {
              id: e.pointerId,
              action: hit.handle ?? hit.action ?? "new",
              start: p,
              previous: selected,
            };
            onEditing(true);
            e.currentTarget.setPointerCapture(e.pointerId);
            if (e.pointerType !== "touch") e.preventDefault();
          }}
          onPointerMove={(e) => {
            if (disabled) return;
            const g = pointer.current;
            if (g?.id === e.pointerId) {
              const p = rasterPointer(
                e.currentTarget,
                e.clientX,
                e.clientY,
                true,
              );
              if (p) setTemp(update(g, p, e.shiftKey));
            } else if (draft && e.pointerType !== "touch")
              setHover(rasterPointer(e.currentTarget, e.clientX, e.clientY));
          }}
          onPointerLeave={() => setHover(undefined)}
          onPointerUp={finish}
          onPointerCancel={cancelGesture}
          onLostPointerCapture={cancelGesture}
          onDoubleClick={(e) => {
            if (draft && tool === "polygon") {
              e.preventDefault();
              finishPolygon();
            }
          }}
        >
          <image
            data-testid="surface-cut-source-image"
            x="0"
            y="0"
            width="1000"
            height="700"
            href={"data:image/png;base64," + source.imagePng}
            preserveAspectRatio="none"
            aria-label={t("模型正視影像")}
          />
          {rendered &&
            (rendered.shape === "polygon" ? (
              <>
                <polygon
                  className="surface-cut-selection"
                  data-action="move"
                  points={polyPoints(rendered.points)}
                />
                {rendered.points.map((p, i) => drawNode(p, "v" + i))}
              </>
            ) : (
              (() => {
                const [l, top, r, b] = rendered.bbox,
                  x = l * CUT_WIDTH,
                  y = top * CUT_HEIGHT,
                  w = (r - l) * CUT_WIDTH,
                  h = (b - top) * CUT_HEIGHT;
                return (
                  <>
                    {rendered.shape === "rectangle" ? (
                      <rect
                        className="surface-cut-selection"
                        data-action="move"
                        x={x}
                        y={y}
                        width={w}
                        height={h}
                      />
                    ) : (
                      <ellipse
                        className="surface-cut-selection"
                        data-action="move"
                        cx={x + w / 2}
                        cy={y + h / 2}
                        rx={w / 2}
                        ry={h / 2}
                      />
                    )}
                    {(
                      [
                        ["nw", [l, top]],
                        ["ne", [r, top]],
                        ["sw", [l, b]],
                        ["se", [r, b]],
                      ] as const
                    ).map(([id, p]) => drawNode([p[0], p[1]], id))}
                  </>
                );
              })()
            ))}
          {draft && (
            <>
              {draft.length > 1 && (
                <polyline
                  points={polyPoints(draft)}
                  className="surface-cut-draft"
                />
              )}
              {hover && draft.length > 0 && (
                <polyline
                  className="surface-cut-draft"
                  points={polyPoints([draft[draft.length - 1], hover])}
                />
              )}
              {draft.map((p, i) => drawNode(p, "draft" + i, i === 0))}
            </>
          )}
          {keyboard &&
            (() => {
              const [x, y] = toPx(cursor);
              return (
                <path
                  d={
                    "M " +
                    (x - 10) +
                    " " +
                    y +
                    " h20 M " +
                    x +
                    " " +
                    (y - 10) +
                    " v20"
                  }
                  className="surface-cut-keyboard-cursor"
                />
              );
            })()}
        </svg>
        <MediaEnlarge
          src={"data:image/png;base64," + source.imagePng}
          label={t("模型正視影像")}
        />
        <small className="surface-cut-gesture-hint">
          {t(
            tool === "polygon"
              ? "逐點圈選，點起點或完成套索。"
              : tool === "ellipse"
                ? "拖曳畫橢圓；按 Shift 或鎖定正圓。"
                : "拖曳框選，拉角點調整大小。",
          )}
        </small>
      </div>
      <div className="surface-cut-picker-actions">
        <span dir="ltr" className="surface-cut-dimensions">
          {rendered
            ? selectionWidthHeightMm(rendered, source)
                .map(roundMm)
                .join(" × ") + " mm"
            : draft
              ? draft.length + " / " + MAX_CUT_POINTS
              : ""}
        </span>
        {tool === "ellipse" && (
          <GuidedButton
            type="button"
            disabled={disabled}
            data-testid="cut-circle-lock"
            reason={disabledReason}
            aria-pressed={circle}
            onClick={toggleCircle}
          >
            {t("鎖定正圓")}
          </GuidedButton>
        )}
        {tool === "polygon" && (
          <>
            <GuidedButton
              type="button"
              disabled={disabled || !draft?.length}
              reason={disabledReason || guidance("undoEmpty")}
              data-testid="cut-poly-undo"
              aria-label={t("復原節點")}
              title={t("復原節點")}
              onClick={undoPoint}
            >
              <Undo2 size={15} />
              {t("復原節點")}
            </GuidedButton>
            <GuidedButton
              type="button"
              disabled={disabled || !draft || !simplePolygon(draft, true)}
              reason={disabledReason || t("請完成至少三個節點的不交叉輪廓。")}
              data-testid="cut-poly-finish"
              onClick={() => finishPolygon()}
            >
              {t("完成套索")}
            </GuidedButton>
          </>
        )}
        <GuidedButton
          type="button"
          disabled={disabled || (!selected && !draft)}
          reason={disabledReason || t("選取裁切區域")}
          data-testid="cut-clear"
          onClick={clear}
        >
          <Scan size={15} />
          {t("清除選取")}
        </GuidedButton>
      </div>
      {!!issue && (
        <p role="alert" className="surface-cut-validation">
          {issue}
        </p>
      )}
      {selected && selected.shape !== "polygon" && (
        <PrecisionFields
          selection={selected}
          source={source}
          disabled={disabled}
          circle={circle}
          onEditing={onEditing}
          choose={commit}
        />
      )}
    </div>
  );
}
