import type { LibraryAdminAdapter } from "./library-admin-contract";

const displayOnlyAdmin: LibraryAdminAdapter = Object.freeze({
  // UI fixture only: there is deliberately no upload or authorization endpoint.
  async checkAccess(signal: AbortSignal) {
    return !signal.aborted;
  },
});

export function localLibraryAdminPreview(hostname: string, enabled: boolean) {
  return enabled && ["localhost", "127.0.0.1", "[::1]"].includes(hostname)
    ? displayOnlyAdmin
    : undefined;
}
