export function dragTarget(selected: boolean, button: number) {
  if (button === 2) return selected ? "move" : "pan";
  if (button === 0) return selected ? "rotate" : "orbit";
  return null;
}
// To move the image right, move the camera left. A part moves with the pointer.
export function translate(
  base: number[],
  delta: number[],
  target: "pan" | "move",
) {
  const sign = target === "pan" ? -1 : 1;
  return base.map((v, i) => Math.round((v + sign * delta[i]) * 1000) / 1000);
}
export function isDrag(dx: number, dy: number) {
  return Math.hypot(dx, dy) >= 4;
}

// Compose a screen-space rotation with the existing static XYZ Euler orientation.
// Quaternion order is [w,x,y,z]. Camera axes are supplied by the renderer.
const rad = Math.PI / 180;
function mul([a, b, c, d]: number[], [e, f, g, h]: number[]) {
  return [
    a * e - b * f - c * g - d * h,
    a * f + b * e + c * h - d * g,
    a * g - b * h + c * e + d * f,
    a * h + b * g - c * f + d * e,
  ];
}
function turn(axis: number[], degrees: number) {
  const half = (degrees * rad) / 2;
  return [Math.cos(half), ...axis.map((v) => v * Math.sin(half))];
}
export function rotatePart(
  [rx, ry, rz]: number[],
  right: number[],
  up: number[],
  dx: number,
  dy: number,
) {
  const initial = mul(
    turn([0, 0, 1], rz),
    mul(turn([0, 1, 0], ry), turn([1, 0, 0], rx)),
  );
  const [w, x, y, z] = mul(
    turn(right, dy * PART_DRAG_DEGREES_PER_PIXEL),
    mul(turn(up, dx * PART_DRAG_DEGREES_PER_PIXEL), initial),
  );
  const m20 = 2 * (x * z - w * y);
  const m00 = 1 - 2 * (y * y + z * z),
    m10 = 2 * (x * y + w * z);
  const length = Math.hypot(m00, m10);
  const angles =
    length > 1e-8
      ? [
          Math.atan2(2 * (y * z + w * x), 1 - 2 * (x * x + y * y)),
          Math.atan2(-m20, length),
          Math.atan2(m10, m00),
        ]
      : [
          Math.atan2(2 * (w * x - y * z), 1 - 2 * (x * x + z * z)),
          Math.atan2(-m20, length),
          0,
        ];
  return angles.map((a) => Math.round((a / rad) * 1000) / 1000);
}

export const PART_DRAG_DEGREES_PER_PIXEL = 0.38;
export const ORBIT_DRAG_DEGREES_PER_PIXEL = 0.45;

/** Orbit and pan are camera movements, inverse to the visible object's motion. */
export function orbitDrag(
  azimuth: number,
  elevation: number,
  dx: number,
  dy: number,
) {
  return {
    azimuth:
      ((((azimuth - dx * ORBIT_DRAG_DEGREES_PER_PIXEL + 540) % 360) + 360) %
        360) -
      180,
    elevation: Math.max(
      -89,
      Math.min(89, elevation + dy * ORBIT_DRAG_DEGREES_PER_PIXEL),
    ),
  };
}
