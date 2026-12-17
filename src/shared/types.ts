export type RequestFn = <T = unknown>(
  path: string,
  body?: unknown,
) => Promise<T>;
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
  category?: "arm" | "gripper" | "part";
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
export type TaskPage = Page<Task> & { counts?: Record<string, number> };

export type Page<T> = {
  items: T[];
  total: number;
  revision: number;
  demo?: boolean;
};
