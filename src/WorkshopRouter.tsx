import { useCallback, useEffect, useRef, useMemo, useState } from "react";
import {
  Boxes,
  House,
  Image,
  Text,
  Bot,
  ListChecks,
  ScanLine,
  UsersRound,
} from "lucide-react";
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
import { WorkshopStageShell } from "./WorkshopStageShell";
import { RegistrationPreview } from "./features/workbench/RegistrationPreview";
import { request, requestFor, type AccessContext } from "./shared/request";
import { issueCopy } from "./shared/issue-copy";
import { QueueRequestError, postWorkshop } from "./shared/stage-http";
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
import {
  actorDisplayName,
  actorInitials,
} from "./shared/WorkspaceScopeControl";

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
  const queueStage = true;
  const teamId = query.get("teamId") ?? undefined;
  const [access, setAccess] = useState<{
    teamId?: string;
    value?: AccessContext;
    error?: string;
  }>();
  useEffect(() => {
    let controller: AbortController | undefined;
    function refresh() {
      if (controller && !controller.signal.aborted) return;
      const request = new AbortController();
      controller = request;
      void postWorkshop<AccessContext>(
        "access/context",
        {},
        { teamId, signal: request.signal },
      )
        .then((value) => {
          if (!request.signal.aborted) setAccess({ teamId, value });
        })
        .catch((error) => {
          if (!request.signal.aborted)
            setAccess({
              teamId,
              error:
                error instanceof QueueRequestError
                  ? issueCopy(error)
                  : error instanceof Error
                    ? error.message
                    : t("操作失敗，請重試。"),
            });
        })
        .finally(() => {
          if (controller === request) controller = undefined;
        });
    }
    function onVisibility() {
      if (!document.hidden) refresh();
    }
    function onIssue(event: Event) {
      const issue = (event as CustomEvent<QueueRequestError>).detail;
      if (
        issue &&
        ([401, 403].includes(issue.code) ||
          (issue.code === 409 &&
            issue.message ===
              "Workspace selection has changed. Refresh the workspace."))
      )
        refresh();
    }
    refresh();
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("workshop-api-issue", onIssue);
    return () => {
      controller?.abort();
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("workshop-api-issue", onIssue);
    };
  }, [teamId]);
  const context = access?.teamId === teamId ? access?.value : undefined;
  const expectedWorkspaceId =
    teamId === undefined
      ? (context?.activeWorkspaceId ?? undefined)
      : undefined;
  const scopeKey = JSON.stringify([
    context?.actorNt,
    teamId,
    context?.activeWorkspaceId,
  ]);
  const scopedRequest = useMemo(
    () => requestFor(teamId, expectedWorkspaceId),
    [teamId, expectedWorkspaceId],
  );
  const current = routeFor(location.pathname, query);
  const desiredLegacy = oldRoute(location.pathname, query);
  const [stageBusy, setStageBusy] = useState(false);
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
  if (current.kind === "legacy") return <RouteError notFound />;
  if (current.kind === "not-found") return <RouteError notFound />;
  if (!context)
    return (
      <main role={access?.error ? "alert" : "status"}>
        {access?.error ?? t("載入中…")}
      </main>
    );
  const globalLibrary =
    current.kind === "admin" ||
    (current.kind === "page" && current.tab === "library");
  // Explicit URL scope must agree with the authorization response. Never
  // allow another team's editor state or requests to survive a scope switch.
  if (!globalLibrary && teamId && context.activeWorkspaceId !== teamId)
    return <RouteError />;
  function switchWorkspace(id: string, preserveDestination = false) {
    if (stageBusy || guard.current.busy) return;
    if (id && !context?.workspaces.some((workspace) => workspace.id === id))
      return;
    const params = new URLSearchParams();
    const lang = query.get("lang");
    if (lang) params.set("lang", lang);
    if (id) params.set("teamId", id);
    const path = preserveDestination
      ? location.pathname
      : current.kind === "task"
        ? routePath({ kind: "page", tab: "tasks" })
        : current.kind === "page"
          ? routePath({ kind: "page", tab: current.tab })
          : current.kind === "admin"
            ? routePath({ kind: "admin" })
            : routePath({ kind: "page", tab: "home" });
    navigate(path + (params.size ? "?" + params.toString() : ""));
  }
  if (!globalLibrary && !context.activeWorkspaceId) {
    const choose = context.workspaces.length > 0;
    const title = choose
      ? t("選擇隊伍")
      : context.isAdmin
        ? t("尚無可操作的隊伍")
        : t("目前無複賽參賽資格");
    return (
      <WorkshopStageShell
        current={current}
        move={move}
        context={context}
        onWorkspace={(id) => switchWorkspace(id, true)}
      >
        <div
          className="workspace-unavailable"
          data-testid="workspace-unavailable"
        >
          <div className="workspace-unavailable-icon">
            <UsersRound size={25} aria-hidden="true" />
          </div>
          <h1>{title}</h1>
          <p>
            {choose
              ? t("請從左下角選擇欲操作的隊伍。")
              : context.isAdmin
                ? t("目前沒有可用的隊伍資料。")
                : t(
                    "此登入帳號目前沒有可用的複賽隊伍，建模、任務與報名功能尚未開放。",
                  )}
          </p>
          {!choose && !context.isAdmin && (
            <p>
              {t("若已取得複賽資格，請確認登入帳號或向活動方核對隊伍資料。")}
            </p>
          )}
          {!choose && (
            <button
              type="button"
              className="primary"
              onClick={() => move({ kind: "page", tab: "library" })}
            >
              {t("瀏覽 Robot Library")}
            </button>
          )}
        </div>
      </WorkshopStageShell>
    );
  }
  if (!globalLibrary && !context.permissions?.canRead) return <RouteError />;
  if (current.kind === "registration") {
    if (!context)
      return (
        <main role={access?.error ? "alert" : "status"}>
          {access?.error ?? t("載入中…")}
        </main>
      );
    if (!context.permissions?.canSubmitRegistration) return <RouteError />;
    return (
      <RegistrationPreview
        request={scopedRequest}
        query={query}
        production
        teamId={teamId}
        expectedWorkspaceId={expectedWorkspaceId}
        key={scopeKey}
      />
    );
  }
  if (queueStage && current.kind === "editor") {
    if (!context)
      return (
        <main role={access?.error ? "alert" : "status"}>
          {access?.error ?? t("載入中…")}
        </main>
      );
    if (!context.permissions?.canEdit) return <RouteError />;
    return (
      <main className="workshop-editor">
        <nav className="stage-editor-rail" aria-label={t("\u4e3b\u9078\u55ae")}>
          <span className="stage-editor-brand">
            <Boxes size={23} aria-hidden="true" />
          </span>
          <div className="stage-editor-rail-links">
            {(
              [
                ["home", t("\u5de5\u4f5c\u81fa"), House],
                ["image", "Image/Video to CAD", Image],
                ["text", "Text to CAD", Text],
                ["tasks", t("\u4efb\u52d9\u4e2d\u5fc3"), ListChecks],
                ["library", "Robot Library", Bot],
                ["single", t("\u6211\u7684\u6a21\u578b"), Boxes],
              ] as const
            ).map(([tab, label, Icon]) => (
              <button
                key={tab}
                type="button"
                title={label}
                aria-label={label}
                onClick={() => move({ kind: "page", tab })}
              >
                <Icon size={19} aria-hidden="true" />
              </button>
            ))}
            <button
              type="button"
              className="active"
              aria-current="page"
              title={t("3D \u7de8\u8f2f\u5668")}
              aria-label={t("3D \u7de8\u8f2f\u5668")}
              disabled
            >
              <ScanLine size={20} />
            </button>
          </div>
          <span
            className="stage-editor-rail-team"
            title={
              actorDisplayName(context) === context.actorNt
                ? context.actorNt
                : actorDisplayName(context) + " · " + context.actorNt
            }
          >
            {actorInitials(context)}
          </span>
        </nav>
        <StageAssemblyEditor
          key={JSON.stringify([scopeKey, current.mode, current.id])}
          teamId={teamId}
          expectedWorkspaceId={expectedWorkspaceId}
          workspaceContext={context}
          assetId={current.id}
          mode={current.mode}
          surfaceCutEnabled={context.features?.surfaceCut === true}
          onGuard={editorGuard}
          back={() => move({ kind: "page", tab: "home" })}
          onSaved={() =>
            move(
              {
                kind: "page",
                tab: current.mode === "model" ? "single" : "assembly",
              },
              { saved: true },
            )
          }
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
    return (
      <WorkshopStageShell
        current={current}
        move={move}
        context={context}
        onWorkspace={switchWorkspace}
        busy={stageBusy}
      >
        {stageLibrary ? (
          <StageRobotLibrary
            key={JSON.stringify([
              current.kind === "admin" ? "admin" : "catalog",
              teamId,
              context.actorNt,
              context.libraryAdmin,
            ])}
            onBusyChange={setStageBusy}
            adminUi={context?.libraryAdmin === true}
            adminPage={current.kind === "admin"}
            onAdmin={() => move({ kind: "admin" })}
            onCancel={() => move({ kind: "page", tab: "library" })}
          />
        ) : stageAssets ? (
          <StageAssetList
            key={JSON.stringify([scopeKey, stageAssets])}
            canSubmitRegistration={
              context?.permissions?.canSubmitRegistration === true
            }
            onBusyChange={setStageBusy}
            kind={stageAssets}
            initialImport={
              current.kind === "page" && current.importModel === true
            }
            onCloseImport={() => {
              if (current.kind === "page" && current.importModel)
                move({ kind: "page", tab: stageAssets }, { replace: true });
            }}
            canWrite={context?.permissions?.canEdit === true}
            onStartAssembly={(id) => move({ kind: "editor", mode: "new", id })}
            onEdit={(id, kind) =>
              move({
                kind: "editor",
                mode: kind === "assembly" ? "assembly" : "model",
                id,
              })
            }
            onKindChange={(kind) => {
              if (kind !== stageAssets) move({ kind: "page", tab: kind });
            }}
            teamId={teamId}
            expectedWorkspaceId={expectedWorkspaceId}
          />
        ) : (
          <QueuePreview
            key={scopeKey}
            teamId={teamId}
            expectedWorkspaceId={expectedWorkspaceId}
            onBusyChange={setStageBusy}
            initialJobId={current.kind === "task" ? current.id : undefined}
            canWrite={context?.permissions?.canEdit === true}
            onOpenJob={(id) => move({ kind: "task", id })}
            onCloseJob={() => move({ kind: "page", tab: "tasks" })}
            onCalibrate={(id) =>
              move({ kind: "editor", mode: "model", id }, { saved: true })
            }
          />
        )}
      </WorkshopStageShell>
    );
  }

  if (context && !context.permissions?.canEdit) {
    if (current.kind === "page" && current.tab === "home")
      return (
        <Navigate
          to={routePath({ kind: "page", tab: "single" }) + location.search}
          replace
        />
      );
    return <RouteError />;
  }
  return (
    <Workshop
      key={scopeKey}
      queueStage={queueStage}
      teamId={teamId}
      expectedWorkspaceId={expectedWorkspaceId}
      workspaceAccess={context}
      onWorkspace={switchWorkspace}
      request={scopedRequest}
      libraryAdmin={libraryAdmin}
      routing={{ current, move, editorGuard }}
    />
  );
}
