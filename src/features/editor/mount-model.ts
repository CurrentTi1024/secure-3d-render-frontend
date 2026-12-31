export type MountPoint = {
  linkId: string;
  kind: "flange" | "left_flange" | "right_flange";
};
export type Pose = {
  positionMm: [number, number, number];
  rotationDeg: [number, number, number];
};
export type MountTarget = {
  id: string;
  name: string;
  locations: string[];
  mountPoints?: MountPoint[];
};
export type MountDraft = Pose & {
  childId: string;
  parentId: string;
  linkId: string;
};
export function recommended(target?: MountTarget): MountPoint[] {
  if (!target) return [];
  return (target.mountPoints ?? []).filter(
    (p, i, all) =>
      target.locations.includes(p.linkId) &&
      all.findIndex((x) => x.linkId === p.linkId) === i,
  );
}
export function zeroPose(): Pose {
  return { positionMm: [0, 0, 0], rotationDeg: [0, 0, 0] };
}
export function chooseTarget(
  draft: MountDraft,
  target?: MountTarget,
): MountDraft {
  const points = recommended(target);
  return {
    ...draft,
    ...zeroPose(),
    parentId: target?.id ?? "",
    linkId: points.length === 1 ? points[0].linkId : "",
  };
}
export function startMount(
  childId: string,
  targets: MountTarget[],
  current?: MountDraft,
): MountDraft {
  if (
    current &&
    targets.some(
      (v) => v.id === current.parentId && v.locations.includes(current.linkId),
    )
  )
    return current;
  return chooseTarget(
    { childId, parentId: "", linkId: "", ...zeroPose() },
    targets.length === 1 ? targets[0] : undefined,
  );
}
export function validDraft(
  draft: MountDraft | undefined,
  targets: MountTarget[],
): draft is MountDraft {
  return (
    !!draft &&
    !!targets
      .find((v) => v.id === draft.parentId)
      ?.locations.includes(draft.linkId) &&
    validPose(draft)
  );
}
export function validPose(value: Pose | undefined): value is Pose {
  return (
    !!value &&
    [value.positionMm, value.rotationDeg].every(
      (v) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite),
    )
  );
}
export function mountScene<
  T extends {
    id: string;
    parentId: string | null;
    linkId: string | null;
    positionMm: number[];
    rotationDeg: number[];
  },
>(rows: T[], draft: MountDraft): T[] {
  return rows.map((row) =>
    row.id === draft.childId
      ? {
          ...row,
          parentId: draft.parentId,
          linkId: draft.linkId,
          positionMm: draft.positionMm,
          rotationDeg: draft.rotationDeg,
        }
      : row,
  );
}
