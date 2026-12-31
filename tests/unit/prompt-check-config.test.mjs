import assert from "node:assert/strict";
import test from "node:test";
import {
  governedTransportTimeout,
  setRuntimeTransportLimits,
} from "../../src/shared/runtime-transport.ts";

test("All governed browser deadlines are the API effective transport windows", () => {
  setRuntimeTransportLimits({
    promptCheckTimeoutMs: 990000,
    editorFrameTimeoutMs: 315000,
    editorSaveTimeoutMs: 450000,
  });
  assert.equal(
    governedTransportTimeout("job/text-create", { messages: [] }),
    990000,
  );
  assert.equal(
    governedTransportTimeout("job/text-create", { prompt: "x" }),
    undefined,
  );
  for (const route of ["editor/frame", "editor/open"])
    assert.equal(governedTransportTimeout(route, {}), 315000);
  for (const route of ["editor/save", "asset/import", "library/upload"])
    assert.equal(governedTransportTimeout(route, {}), 450000);
  assert.equal(governedTransportTimeout("library/visibility", {}), undefined);
  setRuntimeTransportLimits({
    promptCheckTimeoutMs: null,
    editorFrameTimeoutMs: 0,
    editorSaveTimeoutMs: NaN,
  });
  assert.equal(
    governedTransportTimeout("job/text-create", { messages: [] }),
    null,
  );
  assert.equal(governedTransportTimeout("editor/frame", {}), null);
  assert.equal(governedTransportTimeout("editor/save", {}), null);
  setRuntimeTransportLimits(undefined);
  assert.equal(governedTransportTimeout("editor/frame", {}), null);
});
