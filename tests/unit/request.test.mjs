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
