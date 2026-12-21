import assert from "node:assert/strict";
import test from "node:test";
import { createDemoTransport } from "../../src/demo/fixture-transport.ts";

test("demo mutations are isolated, deterministic and never fall through to production", async () => {
  const demo = createDemoTransport();
  const independent = createDemoTransport();
  demo.restore(1);
  await demo.request("generate", {
    kind: "image",
    name: "Test machine",
    requestId: "synthetic",
  });
  assert.equal((await demo.request("jobs/demo-image")).name, "Test machine");
  const saved = await demo.request("jobs/demo-image/decide", {
    action: "save",
    name: "Test machine",
  });
  assert.equal(saved.assetId, "demo-machine");
  assert.ok(
    (await demo.request("catalog?scope=single")).items.some(
      (a) => a.name === "Test machine",
    ),
  );
  assert.equal(
    (await independent.request("catalog?scope=single")).items.length,
    0,
  );
  demo.restore(1);
  assert.equal((await demo.request("catalog?scope=single")).items.length, 0);
  await assert.rejects(demo.request("upload", new FormData()), /unavailable/i);
  await assert.rejects(demo.request("library-admin/taxonomy"), /unavailable/i);
  await assert.rejects(demo.request("//example.test/api"), /unsupported/i);
  await assert.rejects(
    demo.request("drafts/save", { kind: "publish" }),
    /unavailable/i,
  );
  assert.match(
    demo.media("https://example.test/private.png"),
    /^data:image\/png;base64,/,
  );
});

test("seeking back reconstructs drafts and mounted robot poses", async () => {
  const demo = createDemoTransport();
  demo.restore(15);
  const current = await demo.request("drafts/demo-assembly");
  assert.equal(current.scene.instances[2].parentId, "arm");
  assert.equal(current.scene.instances[2].linkId, "flange");
  assert.ok(current.scene.instances[1].joints.J2 < 0);
  current.scene.instances[2].parentId = "unexpected";
  assert.equal(
    (await demo.request("drafts/demo-assembly")).scene.instances[2].parentId,
    "arm",
  );
  demo.restore(12);
  assert.equal(
    (await demo.request("drafts/demo-assembly")).scene.instances[2].parentId,
    "",
  );
  demo.restore(10);
  assert.equal(
    (await demo.request("drafts/demo-assembly")).scene.instances.length,
    0,
  );
});
