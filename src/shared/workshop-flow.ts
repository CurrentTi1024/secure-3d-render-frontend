import { randomRequestId } from "./browser-crypto.ts";
import type { Asset, Draft, Part, RequestFn } from "./types";

import { canAddSceneInstances } from "./scene-capacity.ts";
export const orthographicViews = [
  ["front", "正面"],
  ["back", "背面"],
  ["left", "左側"],
  ["right", "右側"],
  ["top", "頂部"],
  ["bottom", "底部"],
] as const;

export const assetPath = (id: string) => encodeURIComponent(id);
export const uid = () => randomRequestId().replaceAll("-", "");

export function copyInstances(
  parts: Part[],
  occupied: Part[],
  makeId = uid,
): Part[] {
  const ids = new Map(parts.map((part) => [part.id, makeId()]));
  if (
    ids.size !== parts.length ||
    parts.some((part) => part.parentId && !ids.has(part.parentId))
  ) {
    throw new Error("組裝來源包含失效的安裝關係。");
  }
  const used = new Set(occupied.map((part) => part.name));
  return parts.map((part) => {
    const name = uniqueInstanceName(part.name, used);
    used.add(name);
    return {
      ...part,
      name,
      id: ids.get(part.id)!,
      parentId: part.parentId ? ids.get(part.parentId)! : "",
    };
  });
}

export function uniqueInstanceName(name: string, used: ReadonlySet<string>) {
  let candidate = name;
  for (let n = 2; used.has(candidate); n++) {
    const suffix = " " + n;
    candidate = name.slice(0, 64 - suffix.length) + suffix;
  }
  return candidate;
}

export function mergeSources(current: Asset[], added: Asset[]) {
  return Array.from(
    new Map(
      [...current, ...added].map((asset) => [
        JSON.stringify([asset.id, asset.version]),
        asset,
      ]),
    ).values(),
  );
}

export async function draftFromModels(
  request: RequestFn,
  models: Pick<Asset, "id">[],
  maxSceneInstances?: number,
): Promise<Draft> {
  if (
    models.length &&
    !canAddSceneInstances(0, models.length, maxSceneInstances)
  )
    throw new Error(
      maxSceneInstances === undefined
        ? "目前無法確認場景容量。"
        : "場景物件數已達上限。",
    );
  if (models.length === 0) {
    const catalog = await request<{ revision: number }>("catalog?scope=all");
    return {
      revision: catalog.revision,
      scene: { schemaVersion: 1, instances: [] },
      sources: [],
    };
  }
  // Fetch one source per ID, in bounded batches; duplicates are scene instances, not network work.
  const unique = [...new Set(models.map(({ id }) => id))];
  const drafts = new Map<string, Draft>();
  for (let offset = 0; offset < unique.length; offset += 4) {
    await Promise.all(
      unique.slice(offset, offset + 4).map(async (id) => {
        drafts.set(id, await request<Draft>("drafts/" + assetPath(id)));
      }),
    );
  }
  const revision = drafts.get(models[0].id)!.revision;
  if ([...drafts.values()].some((d) => d.revision !== revision)) {
    throw new Error("讀取模型時專案已更新，請重試。");
  }
  const instances: Part[] = [];
  let sources: Asset[] = [];
  for (const item of models) {
    const draft = drafts.get(item.id)!;
    if (!draft.scene.instances.length)
      throw new Error("所選模型沒有可用物件。");
    if (
      !canAddSceneInstances(
        instances.length,
        draft.scene.instances.length,
        maxSceneInstances,
      )
    ) {
      throw new Error("展開組裝後超過場景物件上限，請移除部分模型。");
    }
    instances.push(...copyInstances(draft.scene.instances, instances));
    sources = mergeSources(sources, draft.sources);
  }
  return { revision, scene: { schemaVersion: 1, instances }, sources };
}
