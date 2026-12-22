import type {
  LibraryFilterCategory,
  TaxonomyOption,
} from "../../shared/library-taxonomy";
import { unsupportedLibraryCategory } from "./library-preview-version";
import { useState, useEffect } from "react";
import type {
  Asset,
  CatalogVendor,
  Page,
  PageSize,
  RequestFn,
  TaskPage,
  TaskSource,
} from "../../shared/types";
import {
  hasActiveTasks,
  syncActiveTasks,
  TASK_POLL_MS,
} from "../generation/task-polling";
interface Options {
  role?: string;
  category?: LibraryFilterCategory;
  vendorIds: readonly string[];
  editing: boolean;
  reviewingTask: boolean;
  skipLegacyQueue?: boolean;
  tab: string;
  page: number;
  pageSize: PageSize;
  query: string;
  filter: string;
  taskSource?: TaskSource;
  tick: number;
  request: RequestFn;
  turn: (n: number) => void;
  fail: (message: string) => void;
}
export function useWorkshopCatalog({
  role,
  category,
  vendorIds,
  editing,
  reviewingTask,
  skipLegacyQueue,
  tab,
  page,
  pageSize,
  query,
  filter,
  taskSource,
  tick,
  request,
  turn,
  fail,
}: Options) {
  const [loading, setLoading] = useState(false);
  const facetKey = JSON.stringify([category, query]);
  const [facets, setFacets] = useState<{
    key: string;
    choices: CatalogVendor[];
  }>();
  const [vendors, setVendors] = useState<CatalogVendor[]>([]);
  const [categories, setCategories] = useState<TaxonomyOption[]>([]);
  const [assets, list] = useState<Page<Asset>>({
      items: [],
      total: 0,
      revision: 0,
    }),
    [tasks, queue] = useState<TaskPage>({ items: [], total: 0, revision: 0 });
  useEffect(() => {
    if (!role || editing || ["image", "text"].includes(tab)) return;
    let active = true;
    let pending = false;
    let polling = false;
    let pollTimer: ReturnType<typeof setTimeout> | undefined;
    const pollEnabled =
      !skipLegacyQueue && tab === "tasks" && !reviewingTask && role !== "judge";
    const canPoll = () => active && pollEnabled && !document.hidden;
    const loadTasks = () => {
      const params = new URLSearchParams({
        page: String(page),
        status: filter,
      });
      if (tab === "tasks") {
        params.set("pageSize", String(pageSize));
        if (taskSource) params.set("source", taskSource);
        if (query.trim()) params.set("query", query.trim());
      }
      return request<TaskPage>("tasks?" + params);
    };
    const applyTasks = (jobs: TaskPage) => {
      if (!active) return;
      pending = hasActiveTasks(jobs);
      queue(jobs);
      if (tab === "tasks" && page > 1 && !jobs.items.length) {
        turn(Math.max(1, Math.ceil(jobs.total / (jobs.pageSize ?? pageSize))));
      }
    };
    function schedule() {
      clearTimeout(pollTimer);
      if (canPoll() && pending && !polling)
        pollTimer = setTimeout(poll, TASK_POLL_MS);
    }
    async function poll() {
      if (!canPoll() || !pending || polling) return;
      polling = true;
      try {
        try {
          await syncActiveTasks(request, canPoll);
        } finally {
          if (canPoll()) applyTasks(await loadTasks());
        }
      } catch {
        // Preserve existing rows and retry in the background on the next tick.
      } finally {
        polling = false;
        schedule();
      }
    }
    function visibilityChanged() {
      clearTimeout(pollTimer);
      if (canPoll()) void poll();
    }
    if (pollEnabled)
      document.addEventListener("visibilitychange", visibilityChanged);
    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        if (role === "judge") {
          const data = await request<Page<Asset>>(
            "catalog?scope=published&page=" + page,
          );
          if (active) list(data);
          return;
        }
        if (!skipLegacyQueue && (tab === "home" || tab === "tasks")) {
          applyTasks(await loadTasks());
          schedule();
        }
        if (tab !== "tasks") {
          const result = await request<Page<Asset>>(
            "catalog?scope=" +
              (tab === "home" ? "assembly" : tab) +
              "&page=" +
              page +
              "&query=" +
              encodeURIComponent(query) +
              (tab !== "home" ? "&pageSize=" + pageSize : "") +
              (tab === "library"
                ? (category ? "&category=" + category : "") +
                  vendorIds
                    .map((id) => "&vendor=" + encodeURIComponent(id))
                    .join("")
                : ""),
          );
          if (active) {
            list(result);
            if (tab === "library") {
              setVendors(result.vendors ?? []);
              setFacets({
                key: facetKey,
                choices: result.vendorFacets ?? result.vendors ?? [],
              });
              setCategories(result.categories ?? []);
            }
            if (tab !== "home" && page > 1 && !result.items.length)
              turn(
                Math.max(
                  1,
                  Math.ceil(result.total / (result.pageSize ?? pageSize)),
                ),
              );
          }
        }
      } catch (e) {
        if (active) {
          if (tab === "library") setFacets({ key: facetKey, choices: [] });
          fail(
            unsupportedLibraryCategory(
              tab === "library" ? category : undefined,
              e,
            ) || (e as Error).message,
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }, 100);
    return () => {
      active = false;
      clearTimeout(timer);
      clearTimeout(pollTimer);
      if (pollEnabled)
        document.removeEventListener("visibilitychange", visibilityChanged);
    };
  }, [
    tab,
    page,
    pageSize,
    query,
    filter,
    taskSource,
    tick,
    editing,
    reviewingTask,
    skipLegacyQueue,
    role,
    request,
    turn,
    fail,
    category,
    facetKey,
    vendorIds,
  ]);

  const currentFacets = facets?.key === facetKey ? facets.choices : undefined;
  return {
    assets,
    tasks,
    loading,
    vendors,
    vendorFacets: currentFacets ?? [],
    vendorFacetsLoading: tab === "library" && !currentFacets,
    categories,
  };
}
