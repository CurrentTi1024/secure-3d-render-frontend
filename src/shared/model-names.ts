export const MODEL_FILE_ACCEPT = ".glb,.urdf,.zip,.7z";
export const MODEL_FILE_FORMATS = "GLB、URDF、ZIP 或 7z · 最大 32 MiB";

export const NEW_ASSEMBLY_NAME = "ASSEMBLY-新組裝";

export function modelDisplayName(name: string) {
  return name
    .trim()
    .replace(/(?:\.(?:glb|urdf|zip|7z))+$/i, "")
    .trim()
    .replace(/^(?:single|assembly)-/iu, (prefix) => prefix.toUpperCase());
}

export function modelFileIssue(file: Pick<File, "name" | "size">) {
  if (
    !file.size ||
    file.size > 32 * 1024 ** 2 ||
    !/\.(glb|urdf|zip|7z)$/i.test(file.name)
  )
    return "請選擇 32 MiB 以內的 GLB、URDF、ZIP 或 7z 檔案。";
  return "";
}

export type ModelPrefix = "SINGLE-" | "ASSEMBLY-";
export function modelNameSuffix(name: string, prefix: ModelPrefix) {
  const clean = modelDisplayName(name);
  let suffix = clean;
  while (/^(?:SINGLE|ASSEMBLY)-/iu.test(suffix))
    suffix = suffix.replace(/^(?:SINGLE|ASSEMBLY)-/iu, "").trimStart();
  return suffix.slice(0, 64 - prefix.length).trim();
}

export function prefixedModelName(name: string, prefix: ModelPrefix) {
  const suffix = modelNameSuffix(name, prefix);
  return suffix ? prefix + suffix : "";
}

/** Model names are display labels, never storage paths or archive members.
 * NFKC/trim preserve existing uniqueness semantics. Keep true control/format
 * character and code-point bounds; printable punctuation is not a filename risk.
 */
export function displayNameProblem(
  value: string,
  limit: number,
): "required" | "invalid" | undefined {
  const normalized = value.normalize("NFKC").trim();
  if (!normalized) return "required";
  if (
    [...normalized].length > limit ||
    /[\p{C}\p{Z}]/u.test(normalized.replaceAll(" ", ""))
  )
    return "invalid";
}
/** A user may paste a full displayed name. The selected model kind remains the
 * authority and the wire always carries exactly the editable suffix.
 */
export function normalizeWorkspaceName(value: string) {
  let name = value.normalize("NFKC").trim();
  while (/^(?:single|assembly)-/i.test(name))
    name = name.replace(/^(?:single|assembly)-/i, "").trimStart();
  return name;
}
export function workspaceNameProblem(value: string) {
  return displayNameProblem(normalizeWorkspaceName(value), 128);
}
export function workspaceNameFromFile(fileName: string) {
  // Keep the complete proposed name visible; validation provides a clear
  // editable correction if it exceeds the business name length.
  return normalizeWorkspaceName(modelDisplayName(fileName));
}
export function workspaceNameFromDisplay(name: string) {
  return name.replace(/^(?:single|assembly)-/i, "");
}
