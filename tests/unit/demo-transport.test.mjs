import {
  fixtureMediaTypes,
  fixtureRuntimeLimits,
  fixtureEditorLimits,
} from "../e2e/fixtures/media-policy.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import {
  createCompetitionTransport,
  demoIds,
} from "../../src/demo/competition-transport.ts";

const permissions = {
  canRead: true,
  canEdit: true,
  canSubmitRegistration: true,
};
const access = {
  runtimeLimits: fixtureRuntimeLimits,
  editorLimits: fixtureEditorLimits,
  actorNt: "REAL_PRIVATE_NT",
  isAdmin: true,
  libraryAdmin: true,
  activeTeamId: "private",
  workspaces: [{ teamId: "private", teamName: "Private", role: permissions }],
  permissions,
  features: {
    multiImageGeneration: true,
    multiImageMaxImages: 16,
    multiImageMaxBytes: 104857600,
    surfaceCut: true,
  },
  mediaLimits: {
    ...fixtureMediaTypes,
    imageMaxBytes: 10000000,
    videoMaxBytes: 200000000,
    videoMaxSeconds: 180,
  },
};

test("current competition demo writes only isolated fixture state; no actual identity copied", async () => {
  const demo = createCompetitionTransport(access);
  const independent = createCompetitionTransport(access);
  const query = (route, data = {}) => demo.request(route, data, {});
  const ctx = await query("access/context");
  assert.equal(ctx.actorNt, "DEMO");
  assert.equal(ctx.activeTeamId, "competition-demo");
  assert.equal(ctx.isAdmin, false);
  assert.equal(ctx.libraryAdmin, false);
  assert.deepEqual(ctx.editorLimits, fixtureEditorLimits);
  assert.equal(ctx.features.multiImageMaxImages, 16);
  assert(!JSON.stringify(ctx).includes("REAL_PRIVATE_NT"));
  demo.restore(1);
  const form = new FormData();
  form.append(
    "selection",
    new Blob([JSON.stringify({ views: [{}, {}] })], {
      type: "application/json",
    }),
  );
  for (const n of [0, 1])
    form.append(
      "file",
      new File([String(n)], `photo-${n}.png`, { type: "image/png" }),
    );
  const created = await query("job/create", form);
  assert.equal(created.jobId, "demo-image");
  assert.equal((await query("job/list")).items.length, 1);
  const saved = await query("job/decide", {
    action: "save",
    jobId: "demo-image",
    name: "Test machine",
  });
  assert.equal(saved.assetId, demoIds.machine);
  assert.ok(
    (await query("asset/list", { scope: "single" })).items.some(
      (a) => a.name === "SINGLE-Test machine",
    ),
  );
  assert.equal(
    (await independent.request("asset/list", { scope: "single" }, {})).items
      .length,
    0,
  );
  const text = await query("job/text-create", {
    messages: [{ role: "user", content: "fixture" }],
  });
  assert.equal(text.stage, "question");
  const pass = await query("job/text-create", {
    messages: [{ role: "user", content: "y" }],
  });
  assert.equal(pass.passed, true);
  await query("job/text-create", {
    prompt: "Final confirmed gripper",
    options: { format: "urdf" },
  });
  assert.equal((await query("job/list")).items.length, 2);
  demo.restore(1);
  assert.equal((await query("job/list")).items.length, 0);
  assert.equal(
    (await query("asset/list", { scope: "single" })).items.length,
    0,
  );
  for (const route of [
    "asset/upload",
    "admin/roles/update",
    "//example.test/api",
    "editor/surface-cut-apply",
  ])
    await assert.rejects(query(route), /不在示範範圍/);
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(
    demo.request("access/context", {}, { signal: controller.signal }),
    /abort/i,
  );
});

test("checkpoint snapshots are isolated and preserve calibrated/mounted robot pose", async () => {
  const demo = createCompetitionTransport(access);
  const scene = () =>
    demo.request("editor/open", { assetId: demoIds.assembly }, {});
  demo.restore(16);
  const current = await scene();
  assert.equal(current.scene.instances[2].parentId, "arm");
  assert.equal(current.scene.instances[2].linkId, "flange");
  assert.ok(current.scene.instances[1].joints.J2 < 0);
  current.scene.instances[2].parentId = "unexpected";
  assert.equal((await scene()).scene.instances[2].parentId, "arm");
  demo.restore(13);
  assert.equal((await scene()).scene.instances[2].parentId, null);
  demo.restore(10);
  assert.equal((await scene()).scene.instances.length, 0);
});

test("unavailable production capability is explicitly synthetic, registration never elevated", async () => {
  const demo = createCompetitionTransport({
    ...access,
    permissions: { ...permissions, canSubmitRegistration: false },
    features: { multiImageGeneration: false, surfaceCut: false },
  });
  const ctx = await demo.request("access/context", {}, {});
  assert.equal(ctx.features.multiImageGeneration, true);
  assert.equal(ctx.features.multiImageMaxImages, 16);
  assert.equal(ctx.permissions.canSubmitRegistration, false);
  assert.equal(ctx.features.surfaceCut, false);
});
