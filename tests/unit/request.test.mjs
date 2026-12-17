import test from "node:test";
import assert from "node:assert/strict";
import { request } from "../../src/shared/request.ts";

test("API client checks the HTTP and business status before returning data", async (t) => {
  const reply = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ code: 0, message: "OK", data: 0 }),
  );
  assert.equal(await request("access"), 0);
  reply.mock.mockImplementation(async () =>
    Response.json({ code: 409, message: "refresh", data: null }),
  );
  await assert.rejects(request("drafts/save", {}), /refresh/);
  reply.mock.mockImplementation(async () =>
    Response.json({ code: 401, message: "login", data: null }, { status: 401 }),
  );
  await assert.rejects(request("access"), /login/);
  reply.mock.mockImplementation(async () => new Response("not JSON"));
  await assert.rejects(request("access"), /Invalid API response/);
});

test("frame deadline releases a stalled response and does not retry mutations", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const reply = t.mock.method(globalThis, "fetch", async (_url, options) => ({
    json: () =>
      new Promise((_resolve, reject) => {
        options.signal.addEventListener(
          "abort",
          () => reject(options.signal.reason),
          { once: true },
        );
      }),
  }));
  const promise = request("drafts/frame", {});
  const check = assert.rejects(promise, /超时/);
  await Promise.resolve();
  t.mock.timers.tick(15_000);
  await check;
  assert.equal(reply.mock.callCount(), 1);
});
