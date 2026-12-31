import type { RuntimeTransportLimits } from "./runtime-transport";
import type { EditorLimits } from "./scene-capacity";
import type { MediaFileType } from "../features/generation/multi-image";
export { WorkshopApiError } from "./stage-http";
import type { Asset, Draft, Page, RequestFn } from "./types";
import type { PreviewView } from "./preview-views";
import { postWorkshop } from "./stage-http";
export type LibraryAssetType = "robot" | "fab_static";
export type AssetSummary = {
  assetType?: LibraryAssetType;
  instanceResizeAllowed?: boolean;
  displayPreparationAvailable?: boolean;
  id: string;
  kind: "single" | "assembly";
  source: "ai" | "upload" | "assembly" | "library";
  name: string;
  format: string;
  revision: number;
  dimensionsMm?: number[];
  calibrated: boolean;
  locked: boolean;
  editable: boolean;
  createdAt: string;
  updatedAt: string;
  updatedBy: string;
  isDeleted: boolean;
  isCompetitionRegistered: boolean;
  categoryId?: string;
  vendorId?: string;
  referenceUrl?: string;
  visible?: boolean;
  status?: "published" | "unlisted";
  links?: string[];
  mountPoints?: Asset["mountPoints"];
  controls?: Asset["controls"];
  jointPreset?: Record<string, number>;
  approximate?: boolean;
  originalTriangles?: number;
  renderedTriangles?: number;
  availableViews?: PreviewView[];
};
export type Facet = {
  id: string;
  slug: string;
  displayName: string;
  count?: number;
};
export type LibraryResourceLink = {
  id: string;
  key: string;
  label: string;
  url: string;
};
export type AssetList = {
  items: AssetSummary[];
  total: number;
  categories?: Facet[];
  vendors?: Facet[];
  vendorFacets?: Facet[];
  resourceLinks?: LibraryResourceLink[];
};
export type WorkspacePermissions = {
  canRead: boolean;
  canEdit: boolean;
  canSubmitRegistration: boolean;
};
export type AccessContext = {
  actorNt: string;
  actorName?: string | null;
  actorUserId?: string | null;
  actorDepartmentId?: string | null;
  actorDepartmentName?: string | null;
  isAdmin: boolean;
  isSuperAdmin?: boolean;
  role?: "admin" | null;
  priority?: 0 | 1 | null;
  workspaces: {
    teamId: string;
    teamName: string;
    role: WorkspacePermissions;
    readOnly?: boolean;
  }[];
  /** Effective policy for the verified actor; server grants admin bypass. */
  readOnly?: boolean;
  activeTeamId?: string | null;
  permissions: WorkspacePermissions;
  libraryAdmin: boolean;
  runtimeLimits?: RuntimeTransportLimits;
  editorLimits?: EditorLimits;
  mediaLimits?: {
    imageMaxBytes: number;
    videoMaxBytes: number;
    videoMaxSeconds: number;
    imageFileTypes: readonly MediaFileType[];
    videoFileTypes: readonly MediaFileType[];
    interactiveRetryBaseSeconds?: number | null;
  };
  features?: {
    surfaceCut?: boolean;
    multiImageGeneration?: boolean;
    multiImageMaxImages?: number;
    multiImageMaxBytes?: number;
  };
};
export const toAsset = (item: AssetSummary): Asset => ({
  id: item.id,
  name: item.name,
  source: item.source,
  version: item.revision,
  dimensions: item.dimensionsMm ?? [],
  locked: item.locked,
  editable: item.editable,
  category: item.categoryId as Asset["category"],
  vendor: item.vendorId,
  referenceUrl: item.referenceUrl,
  links: item.links,
  mountPoints: item.mountPoints,
  controls: item.controls,
  availableViews: item.availableViews,
});
export function requestFor(
  teamId?: string,
  expectedTeamId?: string,
): RequestFn {
  return async function request<T>(
    path: string,
    body?: unknown,
    options?: { signal?: AbortSignal },
  ): Promise<T> {
    const config = { teamId, expectedTeamId, signal: options?.signal };
    if (path === "access") {
      const access = await postWorkshop<AccessContext>(
        "access/context",
        {},
        config,
      );
      return {
        ...access,
        role: access.permissions?.canEdit
          ? access.isAdmin
            ? "admin"
            : "member"
          : "judge",
      } as T;
    }
    if (path.startsWith("catalog?")) {
      const params = new URLSearchParams(path.slice("catalog?".length));
      const scope = params.get("scope");
      if (
        !scope ||
        !["single", "assembly", "library", "published"].includes(scope)
      )
        throw Error("Unsupported asset scope.");
      const data = await postWorkshop<AssetList>(
        "asset/list",
        {
          scope,
          page: Number(params.get("page") || 1),
          pageSize: Number(params.get("pageSize") || 9),
          keyword: params.get("query") || undefined,
          categoryId: params.get("category") || undefined,
          vendorIds: params.getAll("vendor").length
            ? params.getAll("vendor")
            : undefined,
        },
        config,
      );
      const page: Page<Asset> = {
        items: data.items.filter((item) => !item.isDeleted).map(toAsset),
        total: data.total,
        revision: 0,
        vendors: data.vendors?.map((x) => ({ id: x.id, name: x.displayName })),
        vendorFacets: data.vendorFacets?.map((x) => ({
          id: x.id,
          name: x.displayName,
        })),
        categories: data.categories?.map((x) => ({
          id: x.id,
          name: x.displayName,
        })),
      };
      return page as T;
    }
    if (path.startsWith("catalog/")) {
      const id = decodeURIComponent(path.slice(8));
      return toAsset(
        await postWorkshop<AssetSummary>(
          "asset/detail",
          { assetId: id, source: "workspace" },
          config,
        ),
      ) as T;
    }
    if (path.startsWith("drafts/") && !body) {
      const id = decodeURIComponent(path.slice(7));
      const data = await postWorkshop<{
        asset: AssetSummary;
        scene: Draft["scene"];
        sources: AssetSummary[];
      }>("editor/open", { assetId: id }, config);
      return {
        asset: toAsset(data.asset),
        revision: data.asset.revision,
        scene: data.scene,
        sources: data.sources.map(toAsset),
      } as T;
    }
    // Legacy local-preview calls have no implicit fallback. Never call old GET or write endpoints in production.
    if (/^[a-z-]+\/[a-z-]+$/u.test(path))
      return postWorkshop<T>(path, body ?? {}, config);
    throw Error("This action is not supported by the current Workshop API.");
  };
}
export const request = requestFor();
