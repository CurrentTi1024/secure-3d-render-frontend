/** Raster-only pointer feedback. The selected model/scene is still rendered
 * authoritatively by the private rendering service after release.
 */
import {
  ORBIT_DRAG_DEGREES_PER_PIXEL,
  PART_DRAG_DEGREES_PER_PIXEL,
} from "./handles.ts";

export type RasterMotion = {
  target: "camera" | "object";
  operation: "move" | "rotate" | "zoom";
  /** Old authoritative vertical camera span / newly requested span. */
  scale?: number;
  offset: [number, number];
  cssHeight: number;
};
export type RasterBounds = {
  left: number;
  top: number;
  right: number;
  bottom: number;
};

// This is strictly the browser's temporary presentation buffer, not a new
// server framebuffer request. Bound the additional pixel cost independently.
export const MAX_LOCAL_RASTER_PIXELS = 1_400_000;
export const MAX_LOCAL_RASTER_EDGE = 2400;
export function localRasterSize(
  cssWidth: number,
  cssHeight: number,
  devicePixelRatio: number,
): [number, number] | undefined {
  if (
    !Number.isFinite(cssWidth) ||
    !Number.isFinite(cssHeight) ||
    cssWidth <= 0 ||
    cssHeight <= 0
  )
    return;
  const dpr = Number.isFinite(devicePixelRatio)
    ? Math.max(1, Math.min(2, devicePixelRatio))
    : 1;
  const scale = Math.min(
    dpr,
    MAX_LOCAL_RASTER_EDGE / cssWidth,
    MAX_LOCAL_RASTER_EDGE / cssHeight,
    Math.sqrt(MAX_LOCAL_RASTER_PIXELS / (cssWidth * cssHeight)),
  );
  return [
    Math.max(1, Math.floor(cssWidth * scale)),
    Math.max(1, Math.floor(cssHeight * scale)),
  ];
}

/** One bounded scan of the already decoded RGBA raster; no geometry leaves
 * Render. A full empty layer falls back to the viewport center.
 */
export function rasterAlphaBounds(
  bytes: Uint8ClampedArray,
  width: number,
  height: number,
): RasterBounds {
  let left = width,
    right = 0,
    top = height,
    bottom = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (bytes[(y * width + x) * 4 + 3]) {
        left = Math.min(left, x);
        right = Math.max(right, x + 1);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y + 1);
      }
    }
  }
  return right > left && bottom > top
    ? { left, top, right, bottom }
    : { left: 0, top: 0, right: width, bottom: height };
}

/** A translation preview geometrically matches the orthographic raster.
 * A turn is a shallow, signed affine approximation of the visible surface,
 * deliberately retaining its legibility near 90 degrees (occluded surfaces
 * cannot be reconstructed from one PNG). The full, unrestricted requested
 * angle goes to Render; the damping affects ONLY the in-flight image.
 */
export function rasterMotionTransform(
  motion: RasterMotion,
  bounds: RasterBounds,
  width: number,
  height: number,
) {
  const [dx, dy] = motion.offset;
  const rasterPerCssPixel = height / motion.cssHeight;
  if (motion.operation === "move")
    return [
      1,
      0,
      0,
      1,
      dx * rasterPerCssPixel,
      dy * rasterPerCssPixel,
    ] as const;
  if (motion.operation === "zoom") {
    const scale = motion.scale ?? 1;
    return [
      scale,
      0,
      0,
      scale,
      (width * (1 - scale)) / 2,
      (height * (1 - scale)) / 2,
    ] as const;
  }
  const gain =
    ((motion.target === "camera"
      ? ORBIT_DRAG_DEGREES_PER_PIXEL
      : PART_DRAG_DEGREES_PER_PIXEL) *
      Math.PI) /
    180;
  const yaw = dx * gain,
    pitch = dy * gain;
  const sx = 0.65 + 0.35 * Math.abs(Math.cos(yaw)),
    sy = 0.65 + 0.35 * Math.abs(Math.cos(pitch)),
    shearY = -0.22 * Math.sin(yaw),
    shearX = 0.22 * Math.sin(pitch);
  // The front of an observed object follows the pointer. Use the image's
  // apparent size as a shallow depth hint, not stored mesh geometry.
  const depth =
    Math.min(bounds.right - bounds.left, bounds.bottom - bounds.top) / 6;
  const x =
    motion.target === "camera" ? width / 2 : (bounds.left + bounds.right) / 2;
  const y =
    motion.target === "camera" ? height / 2 : (bounds.top + bounds.bottom) / 2;
  const moveX = depth * Math.sin(yaw),
    moveY = depth * Math.sin(pitch) * Math.cos(yaw);
  return [
    sx,
    shearY,
    shearX,
    sy,
    x + moveX - sx * x - shearX * y,
    y + moveY - shearY * x - sy * y,
  ] as const;
}
