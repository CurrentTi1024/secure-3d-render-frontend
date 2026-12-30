/**
 * Metadata is a hint, not the file's identity. Recognize existing provider
 * container signatures, without inventing new codec or format support.
 * The provider still validates the complete decode, dimensions and content.
 */
export type SupportedMediaType =
  | "image/png"
  | "image/jpeg"
  | "video/mp4"
  | "video/webm";

export function supportedMediaType(
  header: Uint8Array,
): SupportedMediaType | undefined {
  const matches = (offset: number, signature: readonly number[]) =>
    header.length >= offset + signature.length &&
    signature.every((byte, i) => header[offset + i] === byte);

  if (matches(0, [137, 80, 78, 71, 13, 10, 26, 10])) return "image/png";
  if (matches(0, [255, 216, 255])) return "image/jpeg";

  if (header.length >= 16 && matches(4, [102, 116, 121, 112])) {
    // ISO BMFF brands actually supported by the existing upload decoder.
    const end = Math.min(
      new DataView(
        header.buffer,
        header.byteOffset,
        header.byteLength,
      ).getUint32(0),
      header.length,
    );
    const brands = new Set([
      "isom",
      "iso2",
      "mp41",
      "mp42",
      "avc1",
      "dash",
      "MSNV",
      "M4V ",
      "iso5",
      "iso6",
    ]);
    for (let offset = 8; end >= 16 && offset + 4 <= end; offset += 4) {
      if (
        offset !== 12 &&
        brands.has(String.fromCharCode(...header.subarray(offset, offset + 4)))
      )
        return "video/mp4";
    }
  }

  if (matches(0, [0x1a, 0x45, 0xdf, 0xa3])) {
    // WebM is an EBML container with an explicit WebM DocType.
    for (let offset = 4; offset + 7 <= header.length; offset++) {
      if (matches(offset, [0x42, 0x82, 0x84, 0x77, 0x65, 0x62, 0x6d]))
        return "video/webm";
    }
  }
}

/** Preserve original bytes, name and mtime; correct only MIME metadata. */
export async function normalizeSupportedMedia(
  file: File,
  video: boolean,
): Promise<File | undefined> {
  const detected = supportedMediaType(
    new Uint8Array(await file.slice(0, 4096).arrayBuffer()),
  );
  if (detected && detected.startsWith("video/") !== video) return undefined;
  // A valid JPEG/PNG starts with its required signature. A valid MP4/WebM
  // may have different brands or container metadata. Avoid narrowing the
  // previously accepted video formats by treating an unrecognized prefix
  // only as a missing hint; browser metadata and the provider decoder must
  // still validate the real media before any generation.
  const type =
    detected ??
    (video
      ? /\.mp4$/iu.test(file.name) || file.type === "video/mp4"
        ? "video/mp4"
        : /\.webm$/iu.test(file.name) || file.type === "video/webm"
          ? "video/webm"
          : undefined
      : undefined);
  if (!type) return undefined;
  return file.type === type
    ? file
    : new File([file], file.name, { type, lastModified: file.lastModified });
}
