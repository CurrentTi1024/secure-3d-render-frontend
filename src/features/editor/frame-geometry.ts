export type RasterRect = {
  left: number;
  top: number;
  width: number;
  height: number;
};
/** CSS viewport to intrinsic raster rectangle, independently of DPR and letterboxing. */
export function containedRasterRect(
  box: RasterRect,
  naturalWidth: number,
  naturalHeight: number,
): RasterRect | undefined {
  if (
    ![
      box.left,
      box.top,
      box.width,
      box.height,
      naturalWidth,
      naturalHeight,
    ].every(Number.isFinite) ||
    box.width <= 0 ||
    box.height <= 0 ||
    naturalWidth <= 0 ||
    naturalHeight <= 0
  )
    return;
  const scale = Math.min(box.width / naturalWidth, box.height / naturalHeight);
  const width = naturalWidth * scale,
    height = naturalHeight * scale;
  return {
    width,
    height,
    left: box.left + (box.width - width) / 2,
    top: box.top + (box.height - height) / 2,
  };
}
export function normalizedRasterPoint(
  rect: RasterRect,
  x: number,
  y: number,
): [number, number] | undefined {
  if (
    ![rect.left, rect.top, rect.width, rect.height, x, y].every(
      Number.isFinite,
    ) ||
    rect.width <= 0 ||
    rect.height <= 0
  )
    return;
  const px = (x - rect.left) / rect.width,
    py = (y - rect.top) / rect.height;
  if (px < 0 || py < 0 || px > 1 || py > 1) return;
  return [px, py];
}

export type FrameViewport = [number, number];
export const DEFAULT_FRAME_VIEWPORT: FrameViewport = [1000, 700];

/** Work within the prior native framebuffer budget, preserving CSS aspect.
 * DPR does not affect camera scale or picking; upsampling is only visual. */
export function frameViewport(
  width: number,
  height: number,
): FrameViewport | undefined {
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width < 64 ||
    height < 64
  )
    return;
  const scale = Math.min(
    1,
    1600 / width,
    1600 / height,
    Math.sqrt(700000 / (width * height)),
  );
  const w = Math.floor(width * scale),
    h = Math.floor(height * scale);
  return w >= 64 && h >= 64 ? [w, h] : undefined;
}
