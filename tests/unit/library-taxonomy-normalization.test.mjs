import test from "node:test";
import assert from "node:assert/strict";
import {
  canonicalTaxonomyName,
  equalTaxonomyName,
} from "../../src/shared/library-taxonomy.ts";
test("taxonomy names use canonical NFKC whitespace and case matching without collapsing distinct names", () => {
  assert.equal(canonicalTaxonomyName("  ＡＢＣ  Robotics "), "ABC Robotics");
  assert(equalTaxonomyName("ＡＢＣ Robotics", "abc  robotics"));
  assert(!equalTaxonomyName("A-B", "A B"));
  assert.equal(canonicalTaxonomyName(" \t\n "), "");
});
