import test from "node:test";
import assert from "node:assert/strict";
import {
  envelope,
  isTerminalUploadFailure,
  postWorkshop,
  QueueRequestError,
} from "../../src/shared/stage-http.ts";

test("Workshop envelopes unwrap zero and preserve English business warnings", () => {
  assert.equal(envelope({ code: 0, message: "Success", data: 0 }), 0);
  assert.throws(
    () =>
      envelope({
        code: 409,
        message: "Request fingerprint differs.",
        data: null,
      }),
    (error) =>
      error instanceof QueueRequestError &&
      error.severity === "warning" &&
      error.code === 409 &&
      error.message === "Request fingerprint differs.",
  );
  for (const invalid of [
    null,
    "bad",
    { code: "0", message: "Success", data: 1 },
    { code: 0, message: "Success" },
    { code: 0, message: "Success", data: 1, extra: true },
    { code: 0, message: 123, data: 1 },
    { code: 1.5, message: "warning", data: null },
  ])
    assert.throws(
      () => envelope(invalid),
      (error) =>
        error instanceof QueueRequestError && error.severity === "error",
    );
});
test("old/private routes fail before any network operation", async () => {
  for (const path of [
    "reconstruction/execute",
    "reconstruction/receipt",
    "https://other.invalid/api/v1/job/list",
    "jobs/id/preview",
    "../job/list",
  ])
    await assert.rejects(postWorkshop(path, {}), /Unsupported API route/);
});

test("official OAuth session requires HTTPS on insecure non-fixture origin", async () => {
  const prior = globalThis.window;
  let reads = 0;
  try {
    globalThis.window = {
      isSecureContext: false,
      workshopDeployment: { fixtureMode: false },
      workshopIdentity: {
        getToken: () => {
          reads += 1;
          return "sensitive";
        },
      },
      dispatchEvent: () => true,
    };
    await assert.rejects(
      () => postWorkshop("access/context", {}),
      /requires HTTPS/,
    );
    assert.equal(reads, 0);
  } finally {
    if (prior === undefined) delete globalThis.window;
    else globalThis.window = prior;
  }
});

test("upload UUID rotates only on authoritative terminal ledger failure", () => {
  const terminal = "This upload failed; start a new upload.";
  assert.equal(
    isTerminalUploadFailure(
      new QueueRequestError(terminal, "warning", 409, "business"),
    ),
    true,
  );
  for (const cause of [
    new QueueRequestError(terminal, "error", 503, "http"),
    new QueueRequestError(terminal, "error", 409, "http"),
    new QueueRequestError(terminal, "warning", 409, "client"),
    new QueueRequestError(
      "This upload is already in progress.",
      "warning",
      409,
      "business",
    ),
    new QueueRequestError(
      "This request ID is already in use.",
      "warning",
      409,
      "business",
    ),
    new QueueRequestError("Rendering capacity is busy.", "error", 503, "http"),
    new QueueRequestError("Network Error", "error", 0, "http"),
    new Error(terminal),
  ])
    assert.equal(isTerminalUploadFailure(cause), false);
});
