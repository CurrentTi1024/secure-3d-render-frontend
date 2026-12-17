import type { Asset, Draft, Part, RequestFn } from "./types";

export const ASSEMBLY_INSTANCE_LIMIT = 24;
export const orthographicViews = [
  ["front", "正面"],
  ["back", "背面"],
  ["left", "左侧"],
  ["right", "右侧"],
  ["top", "顶部"],
  ["bottom", "底部"],
] as const;

export const assetPath = (id: string) => encodeURIComponent(id);
export const uid = () => crypto.randomUUID().replaceAll("-", "");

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
    throw new Error("组装来源包含失效的安装关系。");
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
): Promise<Draft> {
  if (models.length > ASSEMBLY_INSTANCE_LIMIT)
    throw new Error("最多 24 个实例。");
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
    throw new Error("读取模型时项目已更新。组装清单已保留，请重试。");
  }
  const instances: Part[] = [];
  let sources: Asset[] = [];
  for (const item of models) {
    const draft = drafts.get(item.id)!;
    if (!draft.scene.instances.length)
      throw new Error("所选模型没有可用实例。");
    if (
      instances.length + draft.scene.instances.length >
      ASSEMBLY_INSTANCE_LIMIT
    ) {
      throw new Error("展开组装后超过 24 个实例，请移除部分模型。");
    }
    instances.push(...copyInstances(draft.scene.instances, instances));
    sources = mergeSources(sources, draft.sources);
  }
  return { revision, scene: { schemaVersion: 1, instances }, sources };
}
