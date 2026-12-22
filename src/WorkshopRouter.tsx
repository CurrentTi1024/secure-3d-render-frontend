import { useCallback, useEffect, useRef } from "react";
import {
  Navigate,
  useBlocker,
  useLocation,
  useNavigate,
} from "react-router-dom";
import { StageRobotLibrary } from "./features/catalog/StageRobotLibrary";
import { StageAssemblyEditor } from "./features/editor/StageAssemblyEditor";
import { StageAssetList } from "./features/catalog/StageAssetList";
import { QueuePreview } from "./features/generation/QueuePreview";
import { Workshop } from "./Workshop";
import { LegacyEditor } from "./legacy/LegacyEditor";
import { RegistrationPreview } from "./features/workbench/RegistrationPreview";
import { request } from "./shared/request";
import { libraryCategories } from "./shared/library-taxonomy";
import { libraryCategoryLabel } from "./features/catalog/library-category-labels";
import { firstPartyLibraryAdmin } from "./features/catalog/first-party-library-admin";
import { localLibraryAdminPreview } from "./features/catalog/local-library-admin-preview";
import {
  oldRoute,
  routeFor,
  routePath,
  type RouteBridge,
} from "./shared/workshop-route";
import { workshopPath } from "./shared/workshop-path";
import { t } from "./i18n/locale";

const libraryAdmin =
  import.meta.env.MODE === "local-preview"
    ? localLibraryAdminPreview(
        location.hostname,
        true,
        libraryCategories.map((id) => ({ id, name: libraryCategoryLabel(id) })),
      )
    : firstPartyLibraryAdmin(request);

export function RouteError({ notFound = false }: { notFound?: boolean }) {
  return (
    <main className="registration-preview">
      <h1>{notFound ? "404" : t("操作失敗，請重試。")}</h1>
      <a href={workshopPath("/")}>{t("返回工作臺")}</a>
    </main>
  );
}

export function WorkshopRouter() {
  const location = useLocation(),
    navigate = useNavigate();
  const query = new URLSearchParams(location.search);
  const queueStage =
    import.meta.env.DEV && import.meta.env.MODE === "queue-stage";
  const teamId = query.get("teamId") ?? undefined;
  const current = routeFor(location.pathname, query);
  const desiredLegacy = oldRoute(location.pathname, query);
  const guard = useRef({ dirty: false, busy: false });
  const savedNavigation = useRef(false);

  const editorGuard = useCallback((dirty: boolean, busy: boolean) => {
    guard.current = { dirty, busy };
  }, []);
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      !savedNavigation.current &&
      (guard.current.dirty || guard.current.busy) &&
      (currentLocation.pathname !== nextLocation.pathname ||
        currentLocation.search !== nextLocation.search),
  );
  useEffect(() => {
    if (blocker.state === "blocked") {
      if (
        !guard.current.busy &&
        (!guard.current.dirty || confirm(t("放棄未儲存的修改？")))
      )
        blocker.proceed();
      else blocker.reset();
    }
  }, [blocker]);

  const move: RouteBridge["move"] = (target, options) => {
    const path = routePath(target);
    const nextUrl = new URL(path, "http://workshop.invalid");
    const language = query.get("lang");
    if (language) nextUrl.searchParams.set("lang", language);
    if (queueStage && teamId !== undefined)
      nextUrl.searchParams.set("teamId", teamId);
    const to = nextUrl.pathname + nextUrl.search;
    if (to === location.pathname + location.search && !location.hash) return;
    savedNavigation.current = !!options?.saved;
    try {
      navigate(to, { replace: options?.replace, preventScrollReset: false });
    } finally {
      savedNavigation.current = false;
    }
  };
  if (desiredLegacy)
    return <Navigate to={desiredLegacy + location.hash} replace />;
  if (
    current.kind !== "not-found" &&
    location.pathname !== "/" &&
    location.pathname.endsWith("/")
  ) {
    return (
      <Navigate
        to={location.pathname.slice(0, -1) + location.search + location.hash}
        replace
      />
    );
  }
  if (current.kind === "legacy") return <LegacyEditor />;
  if (current.kind === "registration")
    return <RegistrationPreview request={request} query={query} />;
  if (current.kind === "not-found") return <RouteError notFound />;
  if (queueStage && current.kind === "editor") {
    if (current.mode !== "new" || current.id || teamId !== undefined)
      return <RouteError notFound />;
    return (
      <main className="registration-preview">
        <StageAssemblyEditor
          back={() => move({ kind: "page", tab: "home" })}
          onSaved={() => move({ kind: "page", tab: "assembly" })}
        />
      </main>
    );
  }
  const stageLibrary =
    current.kind === "admin" ||
    (current.kind === "page" && current.tab === "library");
  const stageAssets =
    current.kind === "page" &&
    (current.tab === "single" || current.tab === "assembly")
      ? current.tab
      : undefined;
  if (
    queueStage &&
    (stageLibrary ||
      stageAssets ||
      current.kind === "task" ||
      (current.kind === "page" && current.tab === "tasks"))
  ) {
    const scope = new URLSearchParams();
    const lang = query.get("lang");
    if (lang) scope.set("lang", lang);
    if (teamId !== undefined) scope.set("teamId", teamId);
    function stageLink(path: string) {
      return workshopPath(path) + (scope.size ? "?" + scope : "");
    }
    return (
      <main className="registration-preview">
        <nav aria-label={t("工作臺")}>
          <a href={stageLink("/")}>{t("返回工作臺")}</a>
          {" · "}
          <a href={stageLink("/tasks")}>{t("任務中心")}</a>
          {" · "}
          <a href={stageLink("/models")}>{t("我的模型")}</a>
          {" · "}
          <a href={stageLink("/models/assemblies")}>{t("組裝模型")}</a>
          {" · "}
          <a href={stageLink("/library")}>Robot Library</a>
        </nav>
        {stageLibrary ? (
          <StageRobotLibrary
            key={current.kind === "admin" ? "admin" : "catalog"}
            adminUi={
              import.meta.env.VITE_WORKSHOP_STAGE_LIBRARY_ADMIN_UI === "1"
            }
            adminPage={current.kind === "admin"}
            onAdmin={() => move({ kind: "admin" })}
            onCancel={() => move({ kind: "page", tab: "library" })}
          />
        ) : stageAssets ? (
          <StageAssetList
            key={JSON.stringify([teamId, stageAssets])}
            kind={stageAssets}
            onKindChange={(kind) => {
              if (kind !== stageAssets) move({ kind: "page", tab: kind });
            }}
            teamId={teamId}
          />
        ) : (
          <QueuePreview
            key={JSON.stringify([
              teamId,
              current.kind === "task" ? current.id : null,
            ])}
            teamId={teamId}
            initialJobId={current.kind === "task" ? current.id : undefined}
          />
        )}
      </main>
    );
  }

  return (
    <Workshop
      queueStage={queueStage}
      teamId={teamId}
      request={request}
      libraryAdmin={libraryAdmin}
      routing={{ current, move, editorGuard }}
    />
  );
}
