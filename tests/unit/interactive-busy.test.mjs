import assert from "node:assert/strict";
import test from "node:test";
import {
  InteractiveBusy,
  isInteractiveBusy,
  retryInteractiveBusy,
  resolveInteractiveRetryBaseSeconds,
  snapshotInteractiveBody,
  setInteractiveRetryBaseSeconds,
  interactiveRetryBaseSeconds,
  waitForBusyRetry,
} from "../../src/shared/interactive-busy.ts";
import { interactiveBusyMessages } from "../../src/i18n/video-tracking.ts";

const busy = { code: 429, message: "Image2CAD busy.", data: null };
test("BUSY discriminator requires a complete exact envelope, HTTP 200, and one of four interactive routes", () => {
  for (const route of [
    "image/segment",
    "video/segment",
    "video/propagate",
    "video/preview",
  ])
    assert(isInteractiveBusy(route, 200, busy));
  for (const route of [
    "video/upload",
    "video/close",
    "job/create",
    "job/retry",
    "image/segment/",
  ])
    assert(!isInteractiveBusy(route, 200, busy));
  for (const status of [429, 503, 201, 401])
    assert(!isInteractiveBusy("image/segment", status, busy));
  for (const data of [
    null,
    { ...busy, extra: true },
    { ...busy, code: "429" },
    { ...busy, data: [] },
    { ...busy, message: "Image2CAD busy" },
    { ...busy, message: "Too many requests." },
    { ...busy, code: 503 },
  ])
    assert(!isInteractiveBusy("image/segment", 200, data));
});
test("exactly three backoffs with bounded jitter and no fourth retry", async () => {
  const delays = [];
  let attempts = 0;
  await assert.rejects(
    retryInteractiveBusy(
      async () => {
        attempts++;
        throw new InteractiveBusy();
      },
      {
        random: () => 0.99999,
        wait: async (ms) => {
          delays.push(ms);
        },
      },
    ),
    InteractiveBusy,
  );
  assert.equal(attempts, 4);
  assert.deepEqual(delays, [10250, 20250, 30250]);
});
test("success after two BUSY responses stops retries and returns the original result", async () => {
  const delays = [];
  let attempts = 0;
  assert.deepEqual(
    await retryInteractiveBusy(
      async () => {
        attempts++;
        if (attempts < 3) throw new InteractiveBusy();
        return { result: 1 };
      },
      {
        random: () => 0,
        wait: async (ms) => {
          delays.push(ms);
        },
      },
    ),
    { result: 1 },
  );
  assert.equal(attempts, 3);
  assert.deepEqual(delays, [10000, 20000]);
});
test("an ordinary error on the fourth attempt is propagated rather than converted to busy", async () => {
  let attempts = 0;
  const error = new Error("network or real business error");
  await assert.rejects(
    retryInteractiveBusy(
      async () => {
        if (++attempts <= 3) throw new InteractiveBusy();
        throw error;
      },
      { wait: async () => {} },
    ),
    (cause) => cause === error,
  );
  assert.equal(attempts, 4);
  attempts = 0;
  await assert.rejects(
    retryInteractiveBusy(async () => {
      attempts++;
      throw error;
    }),
    (cause) => cause === error,
  );
  assert.equal(attempts, 1);
});
test("abort during actual delay stops pending network requests", async () => {
  const controller = new AbortController();
  let attempts = 0;
  const promise = retryInteractiveBusy(
    async () => {
      attempts++;
      throw new InteractiveBusy();
    },
    { signal: controller.signal },
  );
  setTimeout(() => controller.abort(), 10);
  await assert.rejects(promise, { name: "AbortError" });
  assert.equal(attempts, 1);
  await assert.rejects(waitForBusyRetry(1000, controller.signal), {
    name: "AbortError",
  });
});
test("identity guard stops a retry if the identity changed during backoff", async () => {
  const changed = new Error("identity changed");
  let epoch = 0,
    attempts = 0;
  await assert.rejects(
    retryInteractiveBusy(
      async () => {
        attempts++;
        throw new InteractiveBusy();
      },
      {
        assertCurrent: () => {
          if (epoch) throw changed;
        },
        wait: async () => {
          epoch++;
        },
      },
    ),
    (error) => error === changed,
  );
  assert.equal(attempts, 1);
});
test("request body snapshot retains JSON and exact multipart content across edits", async () => {
  const body = {
    requestId: "same",
    prompts: [{ frameIndex: 0, points: [{ x: 0.5 }] }],
  };
  const snapshot = snapshotInteractiveBody(body);
  body.prompts[0].points[0].x = 0.7;
  assert.deepEqual(snapshot, {
    requestId: "same",
    prompts: [{ frameIndex: 0, points: [{ x: 0.5 }] }],
  });
  const form = new FormData();
  form.append("requestId", "same");
  form.append("file", new File(["bytes"], "source.png", { type: "image/png" }));
  const multipart = snapshotInteractiveBody(form);
  form.set("requestId", "changed");
  assert.equal(multipart.get("requestId"), "same");
  assert.equal(multipart.get("file").name, "source.png");
  assert.equal(await multipart.get("file").text(), "bytes");
  assert.equal(Object.keys(interactiveBusyMessages).length, 18);
});

test("interactive base is configurable and invalid values fail closed", async () => {
  assert.equal(resolveInteractiveRetryBaseSeconds(undefined), 10);
  assert.equal(resolveInteractiveRetryBaseSeconds("15"), 15);
  assert.equal(resolveInteractiveRetryBaseSeconds(30), 30);
  assert.equal(resolveInteractiveRetryBaseSeconds(31), 31);
  for (const invalid of [0, "00", "1.5", true, NaN])
    assert.throws(() => resolveInteractiveRetryBaseSeconds(invalid));
  const waits = [];
  await assert.rejects(
    retryInteractiveBusy(
      async () => {
        throw new InteractiveBusy();
      },
      { baseSeconds: 2, random: () => 0, wait: async (ms) => waits.push(ms) },
    ),
    InteractiveBusy,
  );
  assert.deepEqual(waits, [2000, 4000, 6000]);
});

test("context policy hot-applies to the next operation and cannot change an in-flight retry", async () => {
  setInteractiveRetryBaseSeconds(20);
  const delays = [];
  try {
    await assert.rejects(
      retryInteractiveBusy(
        async () => {
          setInteractiveRetryBaseSeconds(25);
          throw new InteractiveBusy();
        },
        {
          random: () => 0,
          wait: async (ms) => {
            delays.push(ms);
          },
        },
      ),
      InteractiveBusy,
    );
    assert.deepEqual(delays, [20000, 40000, 60000]);
    assert.equal(interactiveRetryBaseSeconds(), 25);
  } finally {
    setInteractiveRetryBaseSeconds(undefined);
  }
});
