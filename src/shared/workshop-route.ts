export const pagePaths = {
  home: "/",
  image: "/generate/image",
  text: "/generate/text",
  tasks: "/tasks",
  single: "/models",
  assembly: "/models/assemblies",
  library: "/library",
} as const;
export type PageTab = keyof typeof pagePaths;
export type RouteIntent = "arm" | "tool";
export type WorkshopRoute =
  | { kind: "page"; tab: PageTab; intent?: RouteIntent; importModel?: boolean }
  | { kind: "admin" }
  | { kind: "management"; section: "roles" | "teams" }
  | { kind: "task"; id: string }
  | { kind: "editor"; mode: "new" | "assembly" | "model"; id?: string }
  | { kind: "registration" | "legacy" | "not-found" };

const idPattern = /^[A-Za-z0-9_-]{1,128}$/u;
export const isRouteId = (id: string | null | undefined): id is string =>
  typeof id === "string" && idPattern.test(id);

export function routeFor(
  pathname: string,
  search: URLSearchParams,
): WorkshopRoute {
  const clean = pathname === "/" ? pathname : pathname.replace(/\/$/u, "");
  for (const [tab, path] of Object.entries(pagePaths)) {
    if (path !== clean) continue;
    const intent = search.get("tool");
    return {
      kind: "page",
      tab: tab as PageTab,
      ...(tab === "single" && search.get("import") === "1"
        ? { importModel: true }
        : {}),
      ...((tab === "text" || tab === "library") &&
      (intent === "arm" || intent === "tool")
        ? { intent }
        : {}),
    };
  }
  if (clean === "/library/upload") return { kind: "admin" };
  if (clean === "/manage/administrators")
    return { kind: "management", section: "roles" };
  if (clean === "/manage/teams")
    return { kind: "management", section: "teams" };
  if (clean === "/editor/new") {
    const id = search.get("model");
    return id === null || isRouteId(id)
      ? { kind: "editor", mode: "new", ...(id ? { id } : {}) }
      : { kind: "not-found" };
  }
  const parts = clean.split("/");
  if (parts.length === 3 && parts[1] === "tasks" && isRouteId(parts[2]))
    return { kind: "task", id: parts[2] };
  if (parts.length === 4 && parts[1] === "editor" && isRouteId(parts[3])) {
    if (parts[2] === "assemblies")
      return { kind: "editor", mode: "assembly", id: parts[3] };
    if (parts[2] === "models")
      return { kind: "editor", mode: "model", id: parts[3] };
  }
  if (clean === "/registration") return { kind: "registration" };
  if (clean === "/legacy") return { kind: "legacy" };
  return { kind: "not-found" };
}

export function routePath(route: WorkshopRoute) {
  switch (route.kind) {
    case "page":
      return (
        pagePaths[route.tab] +
        (route.intent
          ? "?tool=" + route.intent
          : route.tab === "single" && route.importModel
            ? "?import=1"
            : "")
      );
    case "admin":
      return "/library/upload";
    case "management":
      return route.section === "roles"
        ? "/manage/administrators"
        : "/manage/teams";
    case "task":
      return "/tasks/" + route.id;
    case "editor":
      return route.mode === "new"
        ? "/editor/new" + (route.id ? "?model=" + route.id : "")
        : "/editor/" +
            (route.mode === "assembly" ? "assemblies/" : "models/") +
            route.id;
    case "registration":
      return "/registration";
    case "legacy":
      return "/legacy";
    case "not-found":
      return "/";
  }
}

export function oldRoute(
  pathname: string,
  request: URLSearchParams,
): string | undefined {
  if (pathname !== "/") return;
  const query = new URLSearchParams(request);
  let path: string;
  if (query.has("legacy")) {
    path = "/legacy";
    query.delete("legacy");
  } else if (query.get("view") === "registration") {
    path = "/registration";
    query.delete("view");
  } else if (
    query.get("tab") === "assembly" ||
    query.get("view") === "workbench"
  ) {
    path = query.get("tab") === "assembly" ? "/models/assemblies" : "/";
    query.delete("tab");
    query.delete("view");
  } else {
    return;
  }
  return path + (query.size ? "?" + query : "");
}

export type RouteBridge = {
  current: WorkshopRoute;
  move: (
    target: WorkshopRoute,
    options?: { replace?: boolean; saved?: boolean },
  ) => void;
  editorGuard: (dirty: boolean, busy: boolean) => void;
};
