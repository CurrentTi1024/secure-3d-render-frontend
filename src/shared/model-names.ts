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
