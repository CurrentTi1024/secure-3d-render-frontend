/** Visual-only decoding; the original mask bytes are submitted to Workbench. */
export async function binaryMaskOverlay(
  encoded: string,
  targetWidth?: number,
  targetHeight?: number,
) {
  // Decode locally; the production content-security policy correctly
  // forbids fetch(data:) under connect-src 'self'.
  const decoded = atob(encoded);
  const bytes = new Uint8Array(decoded.length);
  for (let i = 0; i < decoded.length; i++) bytes[i] = decoded.charCodeAt(i);
  const blob = new Blob([bytes], { type: "image/png" });
  const image = await createImageBitmap(blob, {
    colorSpaceConversion: "none",
    premultiplyAlpha: "none",
  });
  const canvas = document.createElement("canvas");
  try {
    if (
      !image.width ||
      !image.height ||
      image.width > 8192 ||
      image.height > 8192 ||
      image.width * image.height > 16777216
    )
      throw new Error("Invalid binary mask dimensions");
    canvas.width = image.width;
    canvas.height = image.height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("Canvas unavailable");
    ctx.drawImage(image, 0, 0);
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
    let high = false;
    let low = false;
    for (let i = 0; i < pixels.data.length; i += 4) {
      const v = pixels.data[i];
      if (
        v !== pixels.data[i + 1] ||
        v !== pixels.data[i + 2] ||
        pixels.data[i + 3] !== 255 ||
        (v !== 0 && v !== 1 && v !== 255)
      )
        throw new Error("Invalid binary mask");
      high ||= v === 255;
      low ||= v === 1;
    }
    if (high === low) throw new Error("Invalid or empty binary mask");
    for (let i = 0; i < pixels.data.length; i += 4) {
      const selected = pixels.data[i] !== 0;
      pixels.data[i] = 24;
      pixels.data[i + 1] = 205;
      pixels.data[i + 2] = 145;
      pixels.data[i + 3] = selected ? 128 : 0;
    }
    ctx.putImageData(pixels, 0, 0);
    if (targetWidth === undefined || targetHeight === undefined) return canvas;
    const scaled = document.createElement("canvas");
    scaled.width = targetWidth;
    scaled.height = targetHeight;
    const dest = scaled.getContext("2d");
    if (!dest) throw new Error("Canvas unavailable");
    dest.drawImage(canvas, 0, 0, targetWidth, targetHeight);
    canvas.width = canvas.height = 0;
    return scaled;
  } catch (error) {
    canvas.width = canvas.height = 0;
    throw error;
  } finally {
    image.close();
  }
}
