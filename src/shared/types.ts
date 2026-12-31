import type { LibraryFilterCategory, TaxonomyOption } from "./library-taxonomy";

import type { PreviewView } from "./preview-views";

export type RequestFn = <T = unknown>(
  path: string,
  body?: unknown,
  options?: { signal?: AbortSignal },
) => Promise<T>;
export type Control = {
  name: string;
  type: string;
  lower: number;
  upper: number;
  default: number;
};
export type CatalogVendor = { id: string; name: string; count?: number };

export type Asset = {
  id: string;
  name: string;
  source: string;
  category?: LibraryFilterCategory;
  vendor?: string;
  vendorName?: string;
  referenceUrl?: string;
  version: number;
  locked: boolean;
  dimensions: number[];
  links?: string[];
  mountPoints?: import("../features/editor/mount-model").MountPoint[];
  controls?: Control[];
  editable: boolean;
  availableViews?: PreviewView[];
};
export type Part = {
  id: string;
  assetId: string;
  assetVersion: number;
  name: string;
  positionMm: number[];
  rotationDeg: number[];
  dimensionsMm?: number[] | null;
  joints: Record<string, number>;
  parentId: string;
  linkId: string;
};
export type Draft = {
  asset?: Asset;
  revision: number;
  scene: { schemaVersion: 1; instances: Part[] };
  sources: Asset[];
};
export type TaskSource = "image" | "text";

export type Task = {
  id: string;
  name: string;
  modelName?: string;
  status: string;
  kind: string;
  error?: string;
  stage: string;
  availableViews?: PreviewView[];
  previewAssetId?: string;
  previewAssetVersion?: number;
};
export type TaskPage = Page<Task> & {
  counts?: Record<string, number>;
  activeTotal?: number;
};

export const pageSizes = [9, 18, 36] as const;
export type PageSize = (typeof pageSizes)[number];

export type Page<T> = {
  items: T[];
  total: number;
  revision: number;
  demo?: boolean;
  pageSize?: PageSize;
  vendors?: CatalogVendor[];
  vendorFacets?: CatalogVendor[];
  categories?: TaxonomyOption[];
};
