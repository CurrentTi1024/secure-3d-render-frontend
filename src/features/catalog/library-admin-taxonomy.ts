import { randomRequestId } from "../../shared/browser-crypto";
import { stageHttp } from "../../shared/stage-http";
import type { LibraryTaxonomyKind } from "./library-admin-contract";
import { sha256 } from "../generation/media";
type Facet = { id: string; displayName: string; slug: string };
const taxonomy = stageHttp("common-config");
export async function searchLibraryTaxonomy(
  kind: LibraryTaxonomyKind,
  query: string,
  signal: AbortSignal,
) {
  const { data } = await taxonomy.post<{ items: Facet[] }>(
    "query",
    { group: kind, keyword: query || undefined, page: 1, pageSize: 36 },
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
  const normalized = name
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 55)
    .replace(/-$/u, "");
  const key =
    normalized ||
    "custom-" +
      (await sha256(new Blob([name.normalize("NFC").trim()]))).slice(0, 40);
  const configSignature = JSON.stringify([kind, key, name]);
  let requestId = configKeys.get(configSignature);
  if (!requestId) {
    requestId = randomRequestId();
    configKeys.set(configSignature, requestId);
  }
  const { data } = await taxonomy.post<{ id: string }>(
    "upsert",
    { group: kind, key, displayName: name, value: {}, requestId },
    { signal },
  );
  return { id: data.id, name };
}
