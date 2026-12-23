export type TextFormat = "glb" | "urdf";
export const TEXT_PROMPT_LIMIT = 32000;

export function validateTextPrompt(raw: string) {
  // Reject malformed Unicode before trim can hide invalid leading/trailing controls.
  // With the Unicode regex flag, surrogate pairs are one code point; only lone
  // surrogate code units match this range.
  const value = raw.trim();
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\ud800-\udfff]/u.test(raw))
    return { value, issue: "描述包含不支援的控制字元。" };
  if (!value) return { value, issue: "請先描述你想產生的模型。" };
  let length = 0;
  for (const _ of value) {
    length++;
    if (length > TEXT_PROMPT_LIMIT)
      return { value, issue: "描述最多 32,000 個字元。" };
  }
  return { value, issue: undefined };
}
