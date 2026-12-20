import type { LibraryAdminAdapter } from "./library-admin-contract";
import type { TaxonomyOption } from "../../shared/library-taxonomy";

export function localLibraryAdminPreview(
  hostname: string,
  enabled: boolean,
  categories: readonly TaxonomyOption[] = [],
): LibraryAdminAdapter | undefined {
  if (!enabled || !["localhost", "127.0.0.1", "[::1]"].includes(hostname))
    return;
  return Object.freeze<LibraryAdminAdapter>({
    // Fixture browsing only: no writes or official permission endpoints.
    async checkAccess(signal) {
      return !signal.aborted;
    },
    async searchTaxonomy(kind, query, signal) {
      if (signal.aborted) return [];
      const rows =
        kind === "vendor"
          ? [{ id: "preview-vendor", name: "Example Robotics" }]
          : categories;
      const key = query.normalize("NFKC").toLocaleLowerCase();
      return rows.filter(({ name }) =>
        name.normalize("NFKC").toLocaleLowerCase().includes(key),
      );
    },
  });
}
