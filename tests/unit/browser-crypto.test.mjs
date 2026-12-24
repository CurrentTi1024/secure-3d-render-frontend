import assert from "node:assert/strict";
import test from "node:test";
import { createHash, webcrypto } from "node:crypto";
import {
  randomRequestId,
  sha256Blob,
} from "../../src/shared/browser-crypto.ts";

test("native and insecure-context UUID use cryptographic RFC 4122 v4 IDs", async () => {
  const previous = globalThis.crypto;
  const validate = (id) =>
    assert.match(
      id,
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
  validate(randomRequestId());
  try {
    Object.defineProperty(globalThis, "crypto", {
      configurable: true,
      value: { getRandomValues: webcrypto.getRandomValues.bind(webcrypto) },
    });
    const ids = Array.from({ length: 1000 }, randomRequestId);
    ids.forEach(validate);
    assert.equal(new Set(ids).size, ids.length);
  } finally {
    Object.defineProperty(globalThis, "crypto", {
      configurable: true,
      value: previous,
    });
  }
});

test("SHA256 matches native and streamed insecure hash including empty and large payload", async () => {
  const previous = globalThis.crypto;
  const inputs = [
    new Uint8Array(),
    new TextEncoder().encode("abc"),
    new Uint8Array(20 * 1024 * 1024 + 7).fill(173),
  ];
  for (const bytes of inputs) {
    const expected = createHash("sha256").update(bytes).digest("hex");
    assert.equal(await sha256Blob(new Blob([bytes])), expected);
  }
  try {
    Object.defineProperty(globalThis, "crypto", {
      configurable: true,
      value: { getRandomValues: webcrypto.getRandomValues.bind(webcrypto) },
    });
    for (const bytes of inputs) {
      const expected = createHash("sha256").update(bytes).digest("hex");
      const blob = new Blob([bytes]);
      // Ensure the insecure path cannot silently allocate the entire video.
      blob.arrayBuffer = () => {
        throw new Error("non-streaming digest");
      };
      assert.equal(await sha256Blob(blob), expected);
    }
  } finally {
    Object.defineProperty(globalThis, "crypto", {
      configurable: true,
      value: previous,
    });
  }
});
