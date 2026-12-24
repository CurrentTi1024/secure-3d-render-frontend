// Runtime configuration is supplied by the deployment, not by a user or URL.
const DEFAULT_FRONTEND_SECONDS = 390;
export function resolvePromptCheckTimeoutSeconds(value: unknown): number {
  if (value === undefined || value === null || value === "")
    return DEFAULT_FRONTEND_SECONDS;
  if (typeof value === "string" && !/^[1-9][0-9]{0,3}$/u.test(value))
    throw new Error("Invalid Prompt Check frontend timeout");
  if (typeof value !== "string" && typeof value !== "number")
    throw new Error("Invalid Prompt Check frontend timeout");
  const seconds = Number(value);
  if (!Number.isInteger(seconds) || seconds < 1 || seconds > 1500)
    throw new Error("Invalid Prompt Check frontend timeout");
  return seconds;
}
export function promptCheckTimeoutMs(): number {
  const runtime =
    typeof window === "undefined"
      ? undefined
      : window.workshopDeployment?.promptCheckTimeoutSeconds;
  return (
    1000 *
    resolvePromptCheckTimeoutSeconds(
      runtime ??
        import.meta.env?.VITE_WORKSHOP_PROMPT_CHECK_FRONTEND_TIMEOUT_SECONDS,
    )
  );
}
