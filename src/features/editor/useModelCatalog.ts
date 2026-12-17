import { useState, useEffect } from "react";
import type { Asset, RequestFn } from "../../shared/types";

export const sceneCatalogScopes = [
  ["single", "单体模型"],
  ["assembly", "组装模型"],
  ["library", "Robot Library"],
] as const;
type Scope = (typeof sceneCatalogScopes)[number][0];
type ModelPage = { items: Pick<Asset, "id" | "name">[]; total: number };
const empty = (): Record<Scope, ModelPage> => ({
  single: { items: [], total: 0 },
  assembly: { items: [], total: 0 },
  library: { items: [], total: 0 },
});
export function useModelCatalog(
  request: RequestFn,
  id: string,
  revision: number,
  single: boolean,
  fail: (message: string) => void,
) {
  const [query, searchValue] = useState("");
  const [pages, setPages] = useState<Record<Scope, number>>({
    single: 1,
    assembly: 1,
    library: 1,
  });
  const [catalog, list] = useState(empty);
  function search(next: string) {
    searchValue(next);
    setPages({ single: 1, assembly: 1, library: 1 });
  }
  function turn(scope: Scope, page: number) {
    setPages((current) => ({ ...current, [scope]: page }));
  }
  useEffect(() => {
    if (single) return;
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const data = await Promise.all(
          sceneCatalogScopes.map(async ([scope]) => {
            const params = new URLSearchParams({
              scope,
              exclude: id,
              page: String(pages[scope]),
              query,
            });
            return [
              scope,
              await request<ModelPage>("catalog?" + params),
            ] as const;
          }),
        );
        if (active) list(Object.fromEntries(data) as Record<Scope, ModelPage>);
      } catch (error) {
        if (active) fail((error as Error).message);
      }
    }, 140);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query, pages, revision, id, request, single, fail]);
  return { query, search, pages, turn, catalog };
}
