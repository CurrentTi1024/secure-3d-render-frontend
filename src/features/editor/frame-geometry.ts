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
