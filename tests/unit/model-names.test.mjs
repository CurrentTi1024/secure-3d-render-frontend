import assert from "node:assert/strict";
import test from "node:test";
import {
  modelDisplayName,
  modelNameSuffix,
  prefixedModelName,
  modelFileIssue,
  NEW_ASSEMBLY_NAME,
  workspaceNameProblem,
  normalizeWorkspaceName,
  displayNameProblem,
  workspaceNameFromFile,
  workspaceNameFromDisplay,
} from "../../src/shared/model-names.ts";
import {
  registrationDestination,
  REGISTRATION_PREVIEW,
  readRegistrationSelection,
} from "../../src/shared/registration.ts";

test("draft names preserve business names and do not display model archive suffixes", () => {
  assert.equal(NEW_ASSEMBLY_NAME, "ASSEMBLY-新組裝");
  assert.equal(modelDisplayName(" 机械臂.urdf.ZIP  "), "机械臂");
  assert.equal(modelDisplayName(".ZIP"), "");
  assert.equal(modelDisplayName("Wafer V2.1"), "Wafer V2.1");
});

test("model upload accepts only the supported formats and validates the limit", () => {
  assert.equal(modelFileIssue({ name: "a.ZIP", size: 32 * 1024 ** 2 }), "");
  assert.equal(modelFileIssue({ name: "a.7z", size: 1 }), "");
  assert.equal(modelFileIssue({ name: "a.7Z", size: 32 * 1024 ** 2 }), "");
  assert.match(
    modelFileIssue({ name: "a.7z", size: 32 * 1024 ** 2 + 1 }),
    /32 MiB/u,
  );
  assert.match(modelFileIssue({ name: "a.7z.exe", size: 1 }), /32 MiB/u);
  assert.equal(modelDisplayName(" 机械臂.urdf.7Z "), "机械臂");
  assert.match(modelFileIssue({ name: "a.urdf", size: 0 }), /32 MiB/u);
  assert.match(
    modelFileIssue({ name: "a.zip", size: 32 * 1024 ** 2 + 1 }),
    /32 MiB/u,
  );
});

test("host registration links allow only local absolute paths", () => {
  assert.equal(
    registrationDestination("/workshop/semifinal?tab=apply"),
    "/workshop/semifinal?tab=apply",
  );
  for (const input of [
    undefined,
    "",
    "https://outside.invalid",
    "//outside.invalid",
    "/\\outside.invalid",
    "/\n/invalid",
  ])
    assert.equal(registrationDestination(input), REGISTRATION_PREVIEW);
});

test("fixed prefixes are added once and a blank suffix is not a name", () => {
  assert.equal(
    modelNameSuffix("single-single- 晶圆臂.urdf.zip", "SINGLE-"),
    "晶圆臂",
  );
  assert.equal(prefixedModelName(" SINGLE-备件 ", "SINGLE-"), "SINGLE-备件");
  assert.equal(prefixedModelName("assembly- ", "ASSEMBLY-"), "");
  assert.equal(prefixedModelName("X".repeat(80), "ASSEMBLY-").length, 64);
});

test("registration handoff keeps only one selected assembly and carries its version", () => {
  const route = registrationDestination(
    "/contest?tab=apply&assemblyId=old#form",
    { id: "assembly-xyz", version: 3 },
  );
  assert.equal(
    route,
    "/contest?tab=apply&assemblyId=assembly-xyz&assemblyVersion=3#form",
  );
  assert.deepEqual(
    readRegistrationSelection(
      new URL(route, "https://example.test").searchParams,
    ),
    { id: "assembly-xyz", version: 3 },
  );
  assert.deepEqual(
    readRegistrationSelection(
      new URLSearchParams("assemblyId=ok&assemblyVersion=0"),
    ),
    { id: "ok", version: 0 },
  );
  for (const invalid of [
    "assemblyId=../other&assemblyVersion=3",
    "assemblyId=ok&assemblyVersion=-1",
    "assemblyId=ok&assemblyVersion=2.5",
    "assemblyId=ok&assemblyVersion=2e1",
  ])
    assert.equal(
      readRegistrationSelection(new URLSearchParams(invalid)),
      undefined,
    );
});

test("workspace filename autofill preserves full editable names; display syntax is not constrained as a path", () => {
  assert.equal(workspaceNameFromFile("SINGLE-robot.urdf.zip"), "robot");
  assert.equal(workspaceNameFromFile("ＡＢＣ.glb"), "ABC");
  assert.equal(
    workspaceNameFromFile("😀".repeat(129) + ".glb"),
    "😀".repeat(129),
  );
  assert.equal(
    workspaceNameFromDisplay("ASSEMBLY-" + "x".repeat(128)),
    "x".repeat(128),
  );
  assert.equal(workspaceNameProblem("  "), "required");
  assert.equal(workspaceNameProblem("ＳＩＮＧＬＥ－X"), undefined);
  assert.equal(normalizeWorkspaceName("ＳＩＮＧＬＥ－ASSEMBLY-X"), "X");
  assert.equal(workspaceNameProblem("SINGLE-"), "required");
  assert.equal(workspaceNameProblem('name<>/:"?'), undefined);
  assert.equal(displayNameProblem("😀".repeat(256), 256), undefined);
  assert.equal(displayNameProblem("😀".repeat(257), 256), "invalid");
  assert.equal(workspaceNameProblem("name\u0000"), "invalid");
  assert.equal(workspaceNameProblem("😀".repeat(129)), "invalid");
  assert.equal(workspaceNameProblem("😀".repeat(128)), undefined);
  assert.equal(workspaceNameProblem("Robot 2"), undefined);
});
