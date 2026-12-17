import { useState, useEffect } from "react";
import type { Control } from "../../shared/types";
export function JointControl({
  control,
  value,
  commit,
}: {
  control: Control;
  value: number;
  commit: (n: number) => void;
}) {
  const scale = control.type === "prismatic" ? 1000 : 180 / Math.PI;
  const unit = control.type === "prismatic" ? "mm" : "°";
  const format = (v: number) => Number((v * scale).toFixed(3));
  const [current, set] = useState(value);
  useEffect(() => set(value), [value]);
  function release() {
    if (current !== value) commit(current);
  }
  return (
    <label>
      {control.name} · {format(current)} {unit}
      <small style={{ display: "block", color: "#5e6b7a" }}>
        {control.type === "continuous" ? "连续旋转 · 单圈" : "范围"}{" "}
        {format(control.lower)} 至 {format(control.upper)} {unit}
      </small>
      <input
        type="range"
        aria-label={control.name}
        aria-valuetext={format(current) + " " + unit}
        min={control.lower}
        max={control.upper}
        step="any"
        value={current}
        onChange={(e) => set(+e.target.value)}
        onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
        onPointerUp={release}
        onKeyUp={release}
        onPointerCancel={() => set(value)}
      />
    </label>
  );
}
