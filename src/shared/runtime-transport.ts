/** The backend reports effective transport windows including network/storage
 * headroom. Never impose an independent browser business timeout. */
export type RuntimeTransportLimits = {
  promptCheckTimeoutMs: number | null;
  editorFrameTimeoutMs: number | null;
  editorSaveTimeoutMs: number | null;
};
let live: Partial<RuntimeTransportLimits> | undefined;
export function setRuntimeTransportLimits(
  value?: Partial<RuntimeTransportLimits>,
) {
  live = value;
}
export function governedTransportTimeout(
  route: string,
  data: unknown,
): number | null | undefined {
  const key =
    route === "job/text-create" &&
    data &&
    typeof data === "object" &&
    "messages" in data
      ? "promptCheckTimeoutMs"
      : ["editor/frame", "editor/open"].includes(route)
        ? "editorFrameTimeoutMs"
        : [
              "editor/save",
              "asset/import",
              "library/upload",
              "library/display-prepare",
            ].includes(route)
          ? "editorSaveTimeoutMs"
          : undefined;
  if (!key) return undefined;
  const value = live?.[key];
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0
    ? value
    : null;
}
