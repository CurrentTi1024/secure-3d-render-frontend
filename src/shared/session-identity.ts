/** Memory-only display metadata from trusted same-origin proxy response headers.
 * Authorization and the roster always come from access/context, never these fields. */
export type IdentityHeaderMap = Readonly<{
  nt: string;
  name: string;
  id: string;
  department: string;
}>;
export const defaultIdentityHeaders: IdentityHeaderMap = {
  nt: "X-User-NT",
  name: "X-User-Name",
  id: "X-User-ID",
  department: "X-User-Department",
};
export type SessionIdentity = Readonly<{
  epoch: number;
  nt?: string;
  name?: string;
  id?: string;
  department?: string;
  verifiedNt?: string;
}>;
const canonical = (nt: string | undefined) => nt?.toUpperCase();
const safe = (value: unknown, max = 160) =>
  typeof value === "string" &&
  value.trim().length > 0 &&
  value.length <= max &&
  !/[\u0000-\u001f\u007f-\u009f]/u.test(value)
    ? value.trim()
    : undefined;
const safeHeader = (value: unknown, fallback: string) =>
  typeof value === "string" &&
  /^[A-Za-z][A-Za-z0-9-]{0,79}$/u.test(value) &&
  !/(?:authorization|token|secret|password|cookie|api-key)/iu.test(value)
    ? value
    : fallback;
export function identityHeaderMap(
  value?: Partial<IdentityHeaderMap>,
): IdentityHeaderMap {
  return {
    nt: safeHeader(value?.nt, defaultIdentityHeaders.nt),
    name: safeHeader(value?.name, defaultIdentityHeaders.name),
    id: safeHeader(value?.id, defaultIdentityHeaders.id),
    department: safeHeader(
      value?.department,
      defaultIdentityHeaders.department,
    ),
  };
}
export function createSessionIdentityStore() {
  let snapshot: SessionIdentity = { epoch: 0 };
  const listeners = new Set<() => void>();
  function publish(next: SessionIdentity) {
    if (
      Object.keys(next).length === Object.keys(snapshot).length &&
      Object.entries(next).every(
        ([key, value]) => snapshot[key as keyof SessionIdentity] === value,
      )
    )
      return;
    snapshot = next;
    listeners.forEach((listener) => listener());
  }
  function observe(
    getHeader: (name: string) => unknown,
    map: IdentityHeaderMap,
    requestEpoch: number,
  ): boolean {
    if (requestEpoch !== snapshot.epoch) return false;
    const nt = safe(getHeader(map.nt), 128);
    const previous = snapshot.nt ?? snapshot.verifiedNt;
    if (nt && previous && canonical(nt) !== canonical(previous)) {
      publish({
        epoch: snapshot.epoch + 1,
        nt,
        name: safe(getHeader(map.name)),
        id: safe(getHeader(map.id)),
        department: safe(getHeader(map.department)),
      });
      return false;
    }
    if (!nt && !previous) return true;
    publish({
      ...snapshot,
      nt: nt ?? snapshot.nt,
      name: safe(getHeader(map.name)) ?? snapshot.name,
      id: safe(getHeader(map.id)) ?? snapshot.id,
      department: safe(getHeader(map.department)) ?? snapshot.department,
    });
    return true;
  }
  function verify(
    ntValue: unknown,
    requestEpoch: number,
    headerPresent = true,
  ): boolean {
    if (requestEpoch !== snapshot.epoch) return false;
    const nt = safe(ntValue, 128);
    if (!nt) return false;
    if (
      (headerPresent || !snapshot.verifiedNt) &&
      snapshot.nt &&
      canonical(snapshot.nt) !== canonical(nt)
    )
      return false;
    if (
      snapshot.verifiedNt &&
      canonical(snapshot.verifiedNt) !== canonical(nt)
    ) {
      publish({ epoch: snapshot.epoch + 1, verifiedNt: nt });
      return false;
    }
    if (snapshot.nt && canonical(snapshot.nt) !== canonical(nt)) return false;
    publish({ ...snapshot, verifiedNt: nt });
    return true;
  }
  function unauthorized(requestEpoch: number) {
    if (
      requestEpoch === snapshot.epoch &&
      (snapshot.nt ||
        snapshot.verifiedNt ||
        snapshot.name ||
        snapshot.id ||
        snapshot.department)
    )
      publish({ epoch: snapshot.epoch + 1 });
  }
  return {
    getSnapshot: () => snapshot,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    observe,
    verify,
    unauthorized,
  };
}
export const sessionIdentity = createSessionIdentityStore();
export function displayIdentity<
  T extends { actorNt: string; actorName?: string | null },
>(context: T, snapshot: SessionIdentity): T {
  return snapshot.name &&
    canonical(snapshot.verifiedNt) === canonical(context.actorNt)
    ? { ...context, actorName: snapshot.name }
    : context;
}
