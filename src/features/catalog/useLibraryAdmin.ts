import { useEffect, useState } from "react";
import type { LibraryAdminAdapter } from "./library-admin-contract";

export function useLibraryAdmin(
  adapter: LibraryAdminAdapter | undefined,
  active: boolean,
) {
  const [verified, setVerified] = useState<LibraryAdminAdapter>();
  const [denied, setDenied] = useState<LibraryAdminAdapter>();
  useEffect(() => {
    setVerified(undefined);
    setDenied(undefined);
    if (!active || !adapter) return;
    const controller = new AbortController();
    void (async () => {
      try {
        if (
          (await adapter.checkAccess(controller.signal)) === true &&
          !controller.signal.aborted
        )
          setVerified(adapter);
        else if (!controller.signal.aborted) setDenied(adapter);
      } catch {
        if (!controller.signal.aborted) setDenied(adapter);
      }
    })();
    return () => controller.abort();
  }, [adapter, active]);
  return {
    status:
      !adapter || adapter === denied
        ? "denied"
        : adapter === verified
          ? "allowed"
          : "checking",
    authorized:
      active && adapter && adapter === verified && adapter !== denied
        ? adapter
        : undefined,
    revoke: () => setDenied(adapter),
  };
}
