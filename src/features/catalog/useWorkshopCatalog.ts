import { useState, useEffect } from "react";
import type { Asset, Task, Page, RequestFn } from "../../shared/types";
interface Options {
  role?: string;
  editing: boolean;
  tab: string;
  page: number;
  query: string;
  filter: string;
  tick: number;
  request: RequestFn;
  turn: (n: number) => void;
  fail: (message: string) => void;
}
export function useWorkshopCatalog({
  role,
  editing,
  tab,
  page,
  query,
  filter,
  tick,
  request,
  turn,
  fail,
}: Options) {
  const [catalogTab, setCatalogTab] = useState("");
  const [assets, list] = useState<Page<Asset>>({
      items: [],
      total: 0,
      revision: 0,
    }),
    [tasks, queue] = useState<Page<Task>>({ items: [], total: 0, revision: 0 });
  useEffect(() => {
    if (!role || editing || ["image", "text"].includes(tab)) return;
    let active = true;
    const timer = setTimeout(async () => {
      try {
        if (role === "judge") {
          const data = await request<Page<Asset>>(
            "catalog?scope=published&page=" + page,
          );
          if (active) list(data);
          return;
        }
        if (tab === "home" || tab === "tasks") {
          const jobs = await request<Page<Task>>(
            "tasks?page=" + page + "&status=" + filter,
          );
          if (active) {
            queue(jobs);
            if (tab === "tasks" && page > 1 && !jobs.items.length)
              turn(page - 1);
          }
        }
        if (tab !== "tasks") {
          const result = await request<Page<Asset>>(
            "catalog?scope=" +
              (tab === "home" ? "assembly" : tab) +
              "&page=" +
              page +
              "&query=" +
              encodeURIComponent(query),
          );
          if (active) {
            list(result);
            setCatalogTab(tab);
          }
        }
      } catch (e) {
        if (active) fail((e as Error).message);
      }
    }, 100);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [tab, page, query, filter, tick, editing, role, request, turn, fail]);

  return { assets, tasks, catalogTab, invalidate: () => setCatalogTab("") };
}
