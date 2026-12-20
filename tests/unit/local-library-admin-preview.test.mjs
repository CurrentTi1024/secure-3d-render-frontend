import assert from "node:assert/strict";
import test from "node:test";
import { localLibraryAdminPreview } from "../../src/features/catalog/local-library-admin-preview.ts";

test("local admin preview requires explicit mode and loopback; cannot upload", async () => {
  for (const origin of ["localhost", "127.0.0.1", "[::1]"]) {
    assert.equal(localLibraryAdminPreview(origin, false), undefined);
    const demo = localLibraryAdminPreview(origin, true);
    const controller = new AbortController();
    assert.equal(await demo.checkAccess(controller.signal), true);
    assert.equal(demo.upload, undefined);
    assert.equal(demo.createTaxonomy, undefined);
    assert.equal(
      (await demo.searchTaxonomy("vendor", "example", controller.signal))[0].id,
      "preview-vendor",
    );
    controller.abort();
    assert.equal(await demo.checkAccess(controller.signal), false);
  }
  for (const origin of [
    "example.com",
    "127.0.0.1.example.com",
    "192.168.1.7",
  ]) {
    assert.equal(localLibraryAdminPreview(origin, true), undefined);
  }
});
