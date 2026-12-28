import test from "node:test";
import assert from "node:assert/strict";
import {
  canManageRoles,
  canManageTeams,
  validNt,
} from "../../src/features/management/admin-contract.ts";
import { routeFor, routePath } from "../../src/shared/workshop-route.ts";
import { platformRoutes } from "../../src/shared/public-api-routes.ts";
test("management is global and requires verified role, independent of team membership", () => {
  const root = {
    isAdmin: true,
    isSuperAdmin: true,
    role: "admin",
    priority: 0,
    workspaces: [],
  };
  const admin = {
    isAdmin: true,
    isSuperAdmin: false,
    role: "admin",
    priority: 1,
    workspaces: [],
  };
  assert(canManageRoles(root) && canManageTeams(root));
  assert(!canManageRoles(admin) && canManageTeams(admin));
  for (const invalid of [
    undefined,
    { isAdmin: true },
    { isAdmin: true, role: "viewer", priority: 0, isSuperAdmin: true },
    { isAdmin: true, role: "admin", priority: 2, isSuperAdmin: false },
    { isAdmin: true, role: "admin", isSuperAdmin: true },
    { isAdmin: true, role: "admin", priority: 0, isSuperAdmin: false },
    { isAdmin: false, role: "admin", priority: 0, isSuperAdmin: true },
    { isAdmin: false, role: "admin", priority: 1 },
  ])
    assert(!canManageRoles(invalid) && !canManageTeams(invalid));
  for (const section of ["roles", "teams"]) {
    const route = { kind: "management", section };
    assert.deepEqual(routeFor(routePath(route), new URLSearchParams()), route);
  }
});
test("role NT validation; only official team query and readonly operations allowed", () => {
  assert(validNt("synthetic-admin"));
  assert(!validNt(""));
  assert(!validNt(" x "));
  assert(!validNt("a\nb"));
  assert(!validNt("x".repeat(129)));
  assert(platformRoutes.includes("team/list"));
  assert(platformRoutes.includes("team/set-readonly"));
  for (const path of ["team/create", "team/update", "team/delete"])
    assert(!platformRoutes.includes(path));
});
