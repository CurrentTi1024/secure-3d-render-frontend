export type RequestFn = (path: string, body?: unknown) => Promise<any>;
export type Control = {
  name: string;
  type: string;
  lower: number;
  upper: number;
  default: number;
};
export type Asset = {
  id: string;
  name: string;
  source: string;
  version: number;
  locked: boolean;
  dimensions: number[];
  links?: string[];
  controls?: Control[];
  editable: boolean;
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
export type Task = {
  id: string;
  name: string;
  status: string;
  kind: string;
  error?: string;
  stage: string;
};
export type Page<T> = { items: T[]; total: number; revision: number; demo?: boolean };
