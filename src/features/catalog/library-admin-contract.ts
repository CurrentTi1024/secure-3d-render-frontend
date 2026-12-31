import type { LibraryAssetType } from "../../shared/request";
import type { TaxonomyOption } from "../../shared/library-taxonomy";

export type LibraryTaxonomyKind = "vendor" | "category";

export type LibraryUpload = {
  name: string;
  manufacturer: string;
  vendorId: string;
  category: string;
  file: File;
  requestId: string;
  referenceUrl?: string;
  assetType?: LibraryAssetType;
};

/** Official identity and authorization are owned by the host, not this client. */
export interface LibraryAdminAdapter {
  opaqueCategoryIds?: boolean;
  assetPurposeSupported?: boolean;
  checkAccess(signal: AbortSignal): Promise<boolean>;
  searchTaxonomy?(
    kind: LibraryTaxonomyKind,
    query: string,
    signal: AbortSignal,
  ): Promise<TaxonomyOption[]>;
  createTaxonomy?(
    kind: LibraryTaxonomyKind,
    name: string,
    signal: AbortSignal,
  ): Promise<TaxonomyOption>;
  upload?(input: LibraryUpload, signal: AbortSignal): Promise<void>;
  setReference?(
    id: string,
    referenceUrl: string | null,
    expectedRevision: number,
    signal: AbortSignal,
  ): Promise<{ referenceUrl: string | null; revision: number }>;
}

type OfficialRequest = <T>(
  path: string,
  options: { signal: AbortSignal; method: "GET" | "POST"; body?: object },
) => Promise<T>;

/** Uses the host's verified session and response-envelope adapter. Sends no privileged headers. */
export function libraryTaxonomyFromOfficialRequest(
  request: OfficialRequest,
): Pick<LibraryAdminAdapter, "searchTaxonomy" | "createTaxonomy"> {
  return {
    async searchTaxonomy(kind, query, signal) {
      const { items } = await request<{ items: TaxonomyOption[] }>(
        "/api/library-admin/taxonomy?" + new URLSearchParams({ kind, query }),
        { method: "GET", signal },
      );
      return items;
    },
    createTaxonomy(kind, name, signal) {
      return request<TaxonomyOption>("/api/library-admin/taxonomy", {
        method: "POST",
        signal,
        body: { kind, name },
      });
    },
  };
}
