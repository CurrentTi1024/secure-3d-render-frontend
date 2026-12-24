import { sha256 as incrementalSha256 } from "@noble/hashes/sha2.js";

// randomUUID and SubtleCrypto are restricted to secure origins. On explicitly
// permitted LAN HTTP, getRandomValues still provides cryptographic entropy.
export function randomRequestId(): string {
  if (typeof globalThis.crypto.randomUUID === "function")
    return globalThis.crypto.randomUUID();
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = toHex(bytes);
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join("-");
}
const toHex = (bytes: Uint8Array) =>
  Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");

export async function sha256Blob(blob: Blob): Promise<string> {
  // Native Web Crypto for small blobs on HTTPS. Large videos are streamed to
  // bounded chunks even on HTTPS; HTTP fallback uses the pinned SHA-256 library.
  if (globalThis.crypto.subtle && blob.size <= 16 * 1024 * 1024)
    return toHex(
      new Uint8Array(
        await globalThis.crypto.subtle.digest(
          "SHA-256",
          await blob.arrayBuffer(),
        ),
      ),
    );
  const hash = incrementalSha256.create();
  const reader = blob.stream().getReader();
  try {
    for (;;) {
      const next = await reader.read();
      if (next.done) break;
      hash.update(next.value);
    }
    return toHex(hash.digest());
  } finally {
    reader.releaseLock();
    hash.destroy();
  }
}
