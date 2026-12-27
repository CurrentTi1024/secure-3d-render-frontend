import test from "node:test";
import assert from "node:assert/strict";
import { LatestFrameQueue } from "../../src/features/editor/latest-frame-queue.ts";

const turn = () => new Promise((resolve) => setImmediate(resolve));
function hold() {
  let resolve;
  const promise = new Promise((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

test("runs only the latest pending frame after the real active request settles", async () => {
  const queue = new LatestFrameQueue();
  const gate = hold();
  const seen = [];
  let active;
  queue.enqueue(async (signal) => {
    active = signal;
    seen.push("old");
    await gate.promise;
  });
  await turn();
  for (let i = 0; i < 100; i++) {
    queue.enqueue(async () => {
      seen.push(i);
    });
  }
  await turn();
  assert.deepEqual(seen, ["old"]);
  assert.equal(active.aborted, false);
  gate.resolve();
  await turn();
  assert.deepEqual(seen, ["old", 99]);
});

test("dropping stale pending work does not abort an in-flight CPU frame", async () => {
  const queue = new LatestFrameQueue();
  const gate = hold();
  let signal,
    next = false;
  queue.enqueue(async (s) => {
    signal = s;
    await gate.promise;
  });
  await turn();
  queue.enqueue(async () => {
    next = true;
  });
  queue.clearPending();
  assert.equal(signal.aborted, false);
  gate.resolve();
  await turn();
  assert.equal(next, false);
});

test("unmount cancels active transport and clears pending, errors cannot strand new work", async () => {
  const queue = new LatestFrameQueue();
  const gate = hold();
  const seen = [];
  let signal;
  queue.enqueue(async (s) => {
    signal = s;
    await gate.promise;
    throw new Error("test");
  });
  await turn();
  queue.enqueue(async () => {
    seen.push("stale");
  });
  queue.dispose();
  assert.equal(signal.aborted, true);
  queue.enqueue(async () => {
    seen.push("fresh");
  });
  await turn();
  assert.deepEqual(seen, []);
  gate.resolve();
  await turn();
  assert.deepEqual(seen, ["fresh"]);
});

test("foreground action waits for active native work and its latest pending replacement", async () => {
  const queue = new LatestFrameQueue();
  const capability = hold();
  const frame = hold();
  const seen = [];
  queue.enqueue(async () => {
    seen.push("capability");
    await capability.promise;
  });
  await turn();
  queue.enqueue(async () => {
    seen.push("stale");
  });
  queue.enqueue(async () => {
    seen.push("new frame");
    await frame.promise;
  });
  const save = queue.whenIdle().then(() => seen.push("save"));
  await turn();
  assert.deepEqual(seen, ["capability"]);
  capability.resolve();
  await turn();
  assert.deepEqual(seen, ["capability", "new frame"]);
  frame.resolve();
  await save;
  assert.deepEqual(seen, ["capability", "new frame", "save"]);
});
