// Canonical V2.4 browser route boundary, used by Axios, Vite and nginx.
export const imageRoutes = [
  "image/segment",
  "video/upload",
  "video/segment",
  "video/propagate",
  "video/masks",
  "video/close",
] as const;
export const platformRoutes = [
  "access/context",
  "job/create",
  "job/text-create",
  "job/list",
  "job/detail",
  "job/retry",
  "job/preview",
  "job/decide",
  "asset/list",
  "asset/detail",
  "asset/import",
  "asset/rename",
  "asset/delete",
  "asset/preview",
  "editor/open",
  "editor/frame",
  "editor/save",
  "editor/surface-cut-capability",
  "editor/surface-cut-source",
  "editor/surface-cut-preview",
  "editor/surface-cut-apply",
  "editor/surface-cut-cancel",
  "library/upload",
  "library/visibility",
  "library/reference",
  "library/update",
  "library/delete",
  "config/query",
  "config/upsert",
  "config/delete",
  "runtime/query",
  "runtime/update",
] as const;
export const imageRouteSet = new Set<string>(imageRoutes);
export const platformRouteSet = new Set<string>(platformRoutes);
export const publicRoutePattern = (routes: readonly string[]) =>
  "^/api/v1/(?:" + routes.join("|") + ")$";
