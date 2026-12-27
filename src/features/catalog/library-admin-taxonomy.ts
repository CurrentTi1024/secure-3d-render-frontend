import { randomRequestId } from "../../shared/browser-crypto";
import { QueueRequestError, stageHttp } from "../../shared/stage-http";
import type { LibraryTaxonomyKind } from "./library-admin-contract";
import { sha256 } from "../generation/media";
import {
  canonicalTaxonomyName,
  equalTaxonomyName,
} from "../../shared/library-taxonomy";
type Facet = { id: string; displayName: string; slug: string };
const taxonomy = stageHttp("common-config");
export async function searchLibraryTaxonomy(
  kind: LibraryTaxonomyKind,
  query: string,
  signal: AbortSignal,
) {
  const { data } = await taxonomy.post<{ items: Facet[] }>(
    "query",
    {
      group: kind,
      keyword: canonicalTaxonomyName(query) || undefined,
      page: 1,
      pageSize: 36,
    },
    { signal },
  );
  return data.items.map((item) => ({ id: item.id, name: item.displayName }));
}
export async function createLibraryTaxonomy(
  kind: LibraryTaxonomyKind,
  name: string,
  signal: AbortSignal,
  configKeys: Map<string, string>,
) {
  const displayName = canonicalTaxonomyName(name);
  const stem = displayName
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 55)
    .replace(/-$/u, "");
  // Keep readable ASCII keys. Only fall back to a deterministic suffix if a
  // genuinely different name already owns the same slug.
  const hash = async () => (await sha256(new Blob([displayName]))).slice(0, 40);
  async function create(key: string) {
    const signature = JSON.stringify([kind, key, displayName]);
    let requestId = configKeys.get(signature);
    if (!requestId) {
      requestId = randomRequestId();
      configKeys.set(signature, requestId);
    }
    const { data } = await taxonomy.post<{ id: string; displayName?: string }>(
      "upsert",
      { group: kind, key, value: displayName, requestId },
      { signal },
    );
    if (!data || typeof data.id !== "string" || !data.id)
      throw new QueueRequestError("Invalid configuration response.", "error");
    return { id: data.id, name: data.displayName ?? displayName };
  }
  const key = stem || "custom-" + (await hash());
  try {
    return await create(key);
  } catch (error) {
    if (
      signal.aborted ||
      !(error instanceof QueueRequestError) ||
      error.code !== 409
    )
      throw error;
    if (
      error.message === "Configuration key or request ID already exists." ||
      error.message === "This configuration key already exists." ||
      error.message === "This configuration display name already exists."
    ) {
      // Another administrator may have created this same exact item after
      // search completed. Reuse it rather than requiring a duplicate write.
      const matches = await searchLibraryTaxonomy(kind, displayName, signal);
      const existing = matches.find((option) =>
        equalTaxonomyName(option.name, displayName),
      );
      if (existing) return existing;
      if (
        (error.message === "This configuration key already exists." ||
          error.message ===
            "Configuration key or request ID already exists.") &&
        stem
      )
        return create(stem + "-" + (await hash()).slice(0, 12));
    }
    throw error;
  }
}
