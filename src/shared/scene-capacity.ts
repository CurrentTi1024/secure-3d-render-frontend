/** The current Workbench access/context is the only authority for additions.
 * An absent or malformed policy is fail-closed for additions, not for reading
 * or removing models already loaded in a saved scene.
 */
export type EditorLimits = { maxSceneInstances: number };
export function sceneInstanceLimit(
  limits?: Partial<EditorLimits> | null,
): number | undefined {
  const value = limits?.maxSceneInstances;
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0
    ? value
    : undefined;
}
export function canAddSceneInstances(
  current: number,
  added: number,
  max?: number,
) {
  return (
    Number.isSafeInteger(current) &&
    current >= 0 &&
    Number.isSafeInteger(added) &&
    added > 0 &&
    sceneInstanceLimit({ maxSceneInstances: max }) !== undefined &&
    current + added <= max!
  );
}
