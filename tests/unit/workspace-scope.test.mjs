import assert from "node:assert/strict";
import test from "node:test";
import {
  workspaceScopeKeys,
  workspaceScopeMessages,
} from "../../src/i18n/workspace-scope.ts";
import { registrationDestination } from "../../src/shared/registration.ts";

test("admin actor and registration restriction are localized in all 18 locales", () => {
  assert.equal(Object.keys(workspaceScopeMessages).length, 18);
  for (const [locale, copy] of Object.entries(workspaceScopeMessages)) {
    for (const key of workspaceScopeKeys) {
      assert(copy[key]?.trim(), locale + ": " + key);
      if (locale !== "zh-TW") assert.notEqual(copy[key], key);
      assert.equal(
        (copy[key].match(/\{0\}/g) || []).length,
        (key.match(/\{0\}/g) || []).length,
      );
    }
  }
});
test("registration links preserve selected authorized workspace and replace stale query scope", () => {
  const url = new URL(
    registrationDestination(
      "/contest?teamId=wrong&tab=apply#form",
      { id: "asset", version: 3 },
      "/registration",
      "own-team",
    ),
    "https://example.test",
  );
  assert.equal(url.searchParams.get("teamId"), "own-team");
  assert.equal(url.searchParams.get("assemblyId"), "asset");
  assert.equal(url.searchParams.get("assemblyVersion"), "3");
  assert.equal(url.hash, "#form");
  assert.equal(
    registrationDestination(
      undefined,
      undefined,
      "/registration?lang=zh-TW",
      "own-team",
    ),
    "/registration?lang=zh-TW&teamId=own-team",
  );
});
