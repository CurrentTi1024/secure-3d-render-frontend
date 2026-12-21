import { useState, useEffect, useRef } from "react";
import type { Asset, RequestFn, Page } from "../../shared/types";
import { unsupportedLibraryCategory } from "../catalog/library-preview-version";
import {
  mergeLibraryCategories,
  type TaxonomyOption,
  type LibraryFilterCategory,
} from "../../shared/library-taxonomy";

export const sceneCatalogScopes = [
  ["single", "單體模型"],
  ["assembly", "組裝模型"],
] as const;
type Scope = (typeof sceneCatalogScopes)[number][0];
type CatalogKey = Scope | LibraryFilterCategory;
type CatalogItem = Pick<Asset, "id" | "name">;
type CatalogPage = Page<CatalogItem> & { vendorFacets?: TaxonomyOption[] };
type VendorGroupKey = { category: LibraryFilterCategory; vendor: string };
type Group = {
  items: CatalogItem[];
  total: number;
  page: number;
  hasMore: boolean;
  loading: boolean;
  error: string;
  requiresNewPreview?: boolean;
  vendors?: TaxonomyOption[];
};
type Run = {
  key: string;
  groups: Partial<Record<string, Group>>;
};
const PAGE_SIZE = 9;
const idle: Group = {
  items: [],
  total: 0,
  page: 0,
  hasMore: false,
  loading: false,
  error: "",
};

export function useModelCatalog(
  request: RequestFn,
  id: string,
  revision: number,
  single: boolean,
) {
  const [query, searchValue] = useState("");
  const [customCategories, setCustomCategories] = useState<TaxonomyOption[]>(
    [],
  );
  useEffect(() => {
    if (single) return;
    let live = true;
    void request<{ categories?: TaxonomyOption[] }>("library/taxonomy")
      .then((result) => {
        if (live) setCustomCategories(result.categories ?? []);
      })
      .catch(() => {
        /* Older previews fall back to the built-in taxonomy. */
      });
    return () => {
      live = false;
    };
  }, [request, id, revision, single]);
  const [snapshot, list] = useState<Run>();
  const current = useRef<Run>();
  const expanded = useRef(new Set<LibraryFilterCategory>());
  const libraryVisible = useRef(true);
  const vendorExpansion = useRef(new Map<LibraryFilterCategory, Set<string>>());
  const searchTerm = query.trim();
  const key = JSON.stringify([id, revision, searchTerm, single]);

  function search(next: string) {
    if (searchTerm !== next.trim()) current.current = undefined;
    searchValue(next);
  }
  function groupId(group: CatalogKey | VendorGroupKey) {
    return typeof group === "string"
      ? group
      : JSON.stringify([group.category, group.vendor]);
  }
  async function load(
    run: Run,
    group: CatalogKey | VendorGroupKey,
    page: number,
  ) {
    const groupKey = groupId(group);
    const prior = run.groups[groupKey] ?? idle;
    if (current.current !== run || prior.loading || prior.page >= page) return;

    const update = (next: Group) => {
      if (current.current !== run) return;
      run.groups = { ...run.groups, [groupKey]: next };
      list({ ...run });
    };
    update({ ...prior, loading: true, error: "" });
    const scope =
      group === "single" || group === "assembly" ? group : "library";
    const params = new URLSearchParams({
      scope,
      exclude: id,
      page: String(page),
      query: searchTerm,
    });
    const category = typeof group === "string" ? group : group.category;
    if (scope === "library") params.set("category", category);
    if (typeof group !== "string") params.set("vendor", group.vendor);
    try {
      const response = await request<CatalogPage>("catalog?" + params);
      if (current.current !== run) return;
      const vendors =
        scope === "library" && typeof group === "string"
          ? response.vendorFacets
          : undefined;
      const previous = page === 1 ? [] : prior.items;
      const items = [
        ...new Map(
          [...previous, ...response.items].map((item) => [item.id, item]),
        ).values(),
      ];
      update({
        items: vendors === undefined ? items : [],
        vendors,
        total: response.total,
        page,
        // Advance offsets rather than unique IDs, so a duplicate page cannot cause an endless loop.
        hasMore:
          vendors === undefined &&
          response.items.length > 0 &&
          page * PAGE_SIZE < response.total,
        loading: false,
        error: "",
      });
      if (
        vendors &&
        scope === "library" &&
        typeof group === "string" &&
        libraryVisible.current &&
        expanded.current.has(group as LibraryFilterCategory)
      ) {
        for (const vendor of vendors)
          if (
            vendorExpansion.current
              .get(group as LibraryFilterCategory)
              ?.has(vendor.id)
          )
            void load(
              run,
              { category: group as LibraryFilterCategory, vendor: vendor.id },
              1,
            );
      }
    } catch (error) {
      const versionMessage = unsupportedLibraryCategory(
        scope === "library" ? category : undefined,
        error,
      );
      update({
        ...prior,
        loading: false,
        requiresNewPreview: !!versionMessage,
        error:
          versionMessage ||
          (error as Error).message ||
          "Catalog request failed.",
      });
    }
  }

  useEffect(() => {
    if (single) return;
    const run: Run = { key, groups: {} };
    current.current = run;
    list(run);
    const timer = setTimeout(() => {
      for (const [group] of sceneCatalogScopes) void load(run, group, 1);
      if (libraryVisible.current)
        for (const category of expanded.current) warmCategory(run, category);
    }, 140);
    return () => {
      if (current.current === run) current.current = undefined;
      clearTimeout(timer);
    };
  }, [key, request]);

  function loadMore(group: CatalogKey | VendorGroupKey) {
    const run = current.current;
    if (!run || run.key !== key) return;
    const before = run.groups[groupId(group)] ?? idle;
    if (!before.loading && (before.page === 0 || before.hasMore)) {
      void load(run, group, before.page + 1);
    }
  }

  function warmCategory(run: Run, category: LibraryFilterCategory) {
    const cached = run.groups[category];
    if (!cached?.page) {
      void load(run, category, 1);
      return;
    }
    for (const vendor of cached.vendors ?? []) {
      if (vendorExpansion.current.get(category)?.has(vendor.id)) {
        void load(run, { category, vendor: vendor.id }, 1);
      }
    }
  }

  function setLibraryExpanded(open: boolean) {
    libraryVisible.current = open;
    if (!open) return;
    const run = current.current;
    if (!run || run.key !== key) return;
    for (const category of expanded.current) warmCategory(run, category);
  }

  function setCategoryExpanded(category: LibraryFilterCategory, open: boolean) {
    if (!open) {
      expanded.current.delete(category);
      return;
    }
    expanded.current.add(category);
    const run = current.current;
    if (libraryVisible.current && run?.key === key) warmCategory(run, category);
  }

  function setVendorExpanded(
    category: LibraryFilterCategory,
    vendor: string,
    open: boolean,
  ) {
    const vendors = vendorExpansion.current.get(category) ?? new Set<string>();
    if (open) vendors.add(vendor);
    else vendors.delete(vendor);
    vendorExpansion.current.set(category, vendors);
    const run = current.current;
    if (
      open &&
      run?.key === key &&
      expanded.current.has(category) &&
      libraryVisible.current
    )
      void load(run, { category, vendor }, 1);
  }
  function group(keyOfGroup: CatalogKey | VendorGroupKey) {
    return (
      (snapshot?.key === key
        ? snapshot.groups[groupId(keyOfGroup)]
        : undefined) ?? idle
    );
  }

  return {
    query,
    search,
    loadMore,
    catalogGroup: group,
    setCategoryExpanded,
    setLibraryExpanded,
    setVendorExpanded,
    isVendorExpanded: (category: LibraryFilterCategory, vendor: string) =>
      vendorExpansion.current.get(category)?.has(vendor) ?? false,
    categories: mergeLibraryCategories(customCategories),
  };
}
