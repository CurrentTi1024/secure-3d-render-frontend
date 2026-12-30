import assert from "node:assert/strict";
import test from "node:test";
import {
  supportedMediaType,
  normalizeSupportedMedia,
} from "../../src/features/generation/media-file.ts";

const png = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0]);
const jpeg = Uint8Array.from([255, 216, 255, 224]);
const mp4 = Uint8Array.from([
  0, 0, 0, 20, 102, 116, 121, 112, 105, 115, 111, 109, 0, 0, 0, 0, 109, 112, 52,
  49,
]);
const webm = Uint8Array.from([
  0x1a, 0x45, 0xdf, 0xa3, 0x42, 0x82, 0x84, 0x77, 0x65, 0x62, 0x6d,
]);
test("known container signatures recognize formats without trusting filename or supplied MIME", () => {
  assert.equal(supportedMediaType(png), "image/png");
  assert.equal(supportedMediaType(jpeg), "image/jpeg");
  assert.equal(supportedMediaType(mp4), "video/mp4");
  assert.equal(supportedMediaType(webm), "video/webm");
  assert.equal(supportedMediaType(new Uint8Array([0, 1, 2])), undefined);
  assert.equal(supportedMediaType(webm.slice(0, 4)), undefined);
  assert.equal(supportedMediaType(mp4.slice(0, 8)), undefined);
});
test("MIME normalization preserves original bytes, filename and modification time", async () => {
  for (const [content, type] of [
    [png, "image/png"],
    [jpeg, "image/jpeg"],
    [mp4, "video/mp4"],
    [webm, "video/webm"],
  ]) {
    const file = new File([content], "source.unknown", {
      type: "application/octet-stream",
      lastModified: 123,
    });
    const normalized = await normalizeSupportedMedia(
      file,
      type.startsWith("video"),
    );
    assert.equal(normalized.type, type);
    assert.equal(normalized.name, file.name);
    assert.equal(normalized.lastModified, 123);
    assert.deepEqual(await normalized.bytes(), content);
    assert.equal(
      await normalizeSupportedMedia(normalized, type.startsWith("video")),
      normalized,
    );
    assert.equal(
      await normalizeSupportedMedia(file, !type.startsWith("video")),
      undefined,
    );
  }
});
