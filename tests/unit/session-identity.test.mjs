import test from "node:test";
import assert from "node:assert/strict";
import {
  createSessionIdentityStore,
  identityHeaderMap,
  displayIdentity,
} from "../../src/shared/session-identity.ts";
const map = identityHeaderMap();
const read = (values) => (name) => values[name];
test("response display identity is memory-only, deduplicates and preserves missing fields", () => {
  const s = createSessionIdentityStore();
  let changes = 0;
  s.subscribe(() => changes++);
  assert(
    s.observe(
      read({
        "X-User-NT": "nT001",
        "X-User-Name": "Alice",
        "X-User-ID": "opaque",
        "X-User-Department": "IT",
      }),
      map,
      0,
    ),
  );
  assert(s.verify("NT001", 0));
  assert.equal(
    displayIdentity(
      { actorNt: "NT001", actorName: "Official" },
      s.getSnapshot(),
    ).actorName,
    "Alice",
  );
  const n = changes;
  assert(s.observe(read({}), map, 0));
  assert.equal(changes, n);
  assert(
    s.observe(read({ "X-User-NT": "nT001", "X-User-Name": "Updated" }), map, 0),
  );
  assert.equal(s.getSnapshot().name, "Updated");
  assert.equal(s.getSnapshot().id, "opaque");
  assert.equal(
    displayIdentity(
      { actorNt: "OTHER", actorName: "Official" },
      s.getSnapshot(),
    ).actorName,
    "Official",
  );
  assert(s.observe(read({ "X-User-Name": "bad\nheader" }), map, 0));
  assert.equal(s.getSnapshot().name, "Updated");
});
test("different verified NT invalidates prior responses, clears old profile, re-verifies and handles 401 once", () => {
  const s = createSessionIdentityStore();
  assert(s.verify("A", 0));
  assert(
    s.observe(read({ "X-User-Name": "Alice", "X-User-ID": "one" }), map, 0),
  );
  assert.equal(
    s.observe(read({ "X-User-NT": "B", "X-User-Name": "Bob" }), map, 0),
    false,
  );
  assert.equal(s.getSnapshot().epoch, 1);
  assert.equal(s.getSnapshot().verifiedNt, undefined);
  assert.equal(s.getSnapshot().id, undefined);
  assert.equal(
    s.observe(read({ "X-User-NT": "A", "X-User-Name": "Stale" }), map, 0),
    false,
  );
  assert.equal(s.verify("A", 1), false);
  assert(s.verify("B", 1));
  assert.equal(
    displayIdentity({ actorNt: "B" }, s.getSnapshot()).actorName,
    "Bob",
  );
  s.unauthorized(1);
  assert.deepEqual(s.getSnapshot(), { epoch: 2 });
  s.unauthorized(2);
  assert.equal(s.getSnapshot().epoch, 2);
});
test("invalid configured response headers cannot become credential reads", () => {
  assert.equal(identityHeaderMap({ nt: "bad\nheader" }).nt, "X-User-NT");
  assert.equal(identityHeaderMap({ nt: "X-Corp-NT" }).nt, "X-Corp-NT");
  assert.equal(identityHeaderMap({ nt: "Authorization" }).nt, "X-User-NT");
});

test("verified context change without mapped NT clears old identity and attributes", () => {
  const s = createSessionIdentityStore();
  assert(s.observe(read({ "X-User-NT": "A", "X-User-Name": "Alice" }), map, 0));
  assert(s.verify("A", 0));
  assert.equal(s.verify("B", 0, false), false);
  assert.deepEqual(s.getSnapshot(), { epoch: 1, verifiedNt: "B" });
  assert(s.verify("B", 1, false));
});
