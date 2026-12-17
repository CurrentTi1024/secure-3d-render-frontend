import { useState, useEffect } from "react";
import type { Asset, RequestFn } from "../../shared/types";
export function useModelCatalog(
  request: RequestFn,
  id: string,
  revision: number,
  single: boolean,
  fail: (message: string) => void,
) {
  const [query, search] = useState(""),
    [page, turn] = useState(1),
    [catalog, list] = useState<{
      items: Pick<Asset, "id" | "name">[];
      total: number;
    }>({
      items: [],
      total: 0,
    });
  useEffect(() => {
    if (single) return;
    let active = true;
    const timer = setTimeout(
      () =>
        request<typeof catalog>(
          "catalog?scope=all&exclude=" +
            id +
            "&page=" +
            page +
            "&query=" +
            encodeURIComponent(query),
        )
          .then((data) => {
            if (active) list(data);
          })
          .catch((e) => {
            if (active) fail(e.message);
          }),
      140,
    );
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query, page, revision, id, request, single, fail]);

  return { query, search, page, turn, catalog };
}
