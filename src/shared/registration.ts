export const REGISTRATION_PREVIEW = "?view=registration";
export type RegistrationSelection = { id: string; version: number };

export function registrationDestination(
  route?: string | null,
  selection?: RegistrationSelection,
  fallback = REGISTRATION_PREVIEW,
  workspaceId?: string,
) {
  const path = route?.trim();
  const href =
    path && /^\/(?!\/)/.test(path) && !/[\\\u0000-\u001f\u007f]/.test(path)
      ? path
      : fallback;
  if (!selection && !workspaceId) return href;
  const anchor = href.indexOf("#");
  const beforeHash = anchor < 0 ? href : href.slice(0, anchor),
    hash = anchor < 0 ? "" : href.slice(anchor);
  const queryStart = beforeHash.indexOf("?");
  const base = queryStart < 0 ? beforeHash : beforeHash.slice(0, queryStart);
  const query = new URLSearchParams(
    queryStart < 0 ? "" : beforeHash.slice(queryStart + 1),
  );
  if (selection) {
    query.set("assemblyId", selection.id);
    query.set("assemblyVersion", String(selection.version));
  }
  if (workspaceId) query.set("teamId", workspaceId);
  return base + "?" + query + hash;
}

export function readRegistrationSelection(
  query: URLSearchParams,
): RegistrationSelection | undefined {
  const id = query.get("assemblyId"),
    number = query.get("assemblyVersion");
  const version = Number(number);
  if (
    !id ||
    !/^[\w-]{1,128}$/u.test(id) ||
    !number ||
    !/^\d{1,15}$/u.test(number) ||
    !Number.isSafeInteger(version) ||
    version < 0
  )
    return;
  return { id, version };
}
