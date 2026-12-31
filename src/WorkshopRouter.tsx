import { RobotLoading } from "./shared/RobotRunner";
import {
  useCallback,
  useEffect,
  useRef,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import {
  Boxes,
  House,
  Image,
  Text,
  Bot,
  ListChecks,
  ScanLine,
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
import { ManagementPage } from "./features/management/ManagementPage";
import {
  canManageRoles,
  canManageTeams,
} from "./features/management/admin-contract";
import { WorkshopStageShell } from "./WorkshopStageShell";
import { ReadOnlyWorkbench } from "./features/workbench/ReadOnlyWorkbench";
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
  WorkspaceEligibilityPage,
  workspaceRequiresSelection,
} from "./shared/WorkspaceScopeControl";

import { sessionIdentity, displayIdentity } from "./shared/session-identity";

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
  const current = routeFor(location.pathname, query);
  const teamId =
    current.kind === "management"
      ? undefined
      : (query.get("teamId") ?? undefined);
  const identity = useSyncExternalStore(
    sessionIdentity.subscribe,
    sessionIdentity.getSnapshot,
  );
  const identityEpoch = identity.epoch;
  const priorIdentityEpoch = useRef(identityEpoch);
  // Every arrival at the media page obtains fresh policy before rendering
  // the choose/drop controls, reusing the existing access/context interface.
  const mediaEntry =
    current.kind === "page" && current.tab === "image"
      ? location.key
      : undefined;
  const [access, setAccess] = useState<{
    mediaEntry?: string;
    teamId?: string;
    epoch: number;
    value?: AccessContext;
    error?: string;
  }>();
  useEffect(() => {
    // An explicit team from the prior login must not be reused during revalidation.
    if (priorIdentityEpoch.current !== identityEpoch && teamId !== undefined)
      return;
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
          if (!request.signal.aborted)
            setAccess({ teamId, epoch: identityEpoch, mediaEntry, value });
        })
        .catch((error) => {
          if (!request.signal.aborted)
            setAccess({
              teamId,
              epoch: identityEpoch,
              mediaEntry,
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
          [
            "Image file type is not enabled by the current upload policy.",
            "Media exceeds the current upload limit.",
            "Multi-image count exceeds the current limit or is disabled.",
            "Multi-image media exceeds the current upload limit.",
            "Video frame timestamps exceed the current duration limit.",
            "Runtime timing policy is unavailable or invalid.",
          ].includes(issue.message) ||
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
    window.addEventListener("workshop-access-refresh", refresh);
    return () => {
      controller?.abort();
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("workshop-api-issue", onIssue);
      window.removeEventListener("workshop-access-refresh", refresh);
    };
  }, [teamId, identityEpoch, mediaEntry]);
  const context =
    access &&
    access.teamId === teamId &&
    access.epoch === identityEpoch &&
    (mediaEntry === undefined || access.mediaEntry === mediaEntry) &&
    access.value
      ? displayIdentity(access.value, identity)
      : undefined;
  const expectedTeamId =
    teamId === undefined ? (context?.activeTeamId ?? undefined) : undefined;
  const scopeKey = JSON.stringify([
    identityEpoch,
    context?.actorNt,
    teamId,
    context?.activeTeamId,
    context?.readOnly,
    context?.permissions?.canEdit,
    context?.permissions?.canSubmitRegistration,
    context?.libraryAdmin,
  ]);
  const scopedRequest = useMemo(
    () => requestFor(teamId, expectedTeamId),
    [teamId, expectedTeamId],
  );
  const desiredLegacy = oldRoute(location.pathname, query);
  const [stageBusy, setStageBusy] = useState(false);
  const guard = useRef({ dirty: false, busy: false });
  const savedNavigation = useRef(false);
  useEffect(() => {
    if (priorIdentityEpoch.current === identityEpoch) return;
    priorIdentityEpoch.current = identityEpoch;
    guard.current = { dirty: false, busy: false };
    setStageBusy(false);
    setAccess(undefined);
    const params = new URLSearchParams(location.search);
    params.delete("teamId");
    savedNavigation.current = true;
    try {
      navigate(
        {
          pathname: "/",
          search: params.toString() ? "?" + params.toString() : "",
        },
        { replace: true },
      );
    } finally {
      savedNavigation.current = false;
    }
  }, [identityEpoch, location.search, navigate]);

  useEffect(() => {
    if (context?.readOnly) {
      guard.current = { dirty: false, busy: false };
      setStageBusy(false);
    }
  }, [context?.readOnly]);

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
    if (target.kind !== "management" && queueStage && teamId !== undefined)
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
  if (!context)
    return (
      <main
        className="workshop-access-wait"
        role={
          access?.epoch === identityEpoch && access?.error ? "alert" : undefined
        }
      >
        {access?.epoch === identityEpoch && access?.error ? (
          <p>{access.error}</p>
        ) : (
          <RobotLoading label={t("載入中…")} />
        )}
      </main>
    );
  if (current.kind === "management") {
    if (
      !(current.section === "roles"
        ? canManageRoles(context)
        : canManageTeams(context))
    )
      return !context.activeTeamId && context.workspaces.length === 0 ? (
        <WorkspaceEligibilityPage context={context} />
      ) : (
        <RouteError />
      );
    return (
      <WorkshopStageShell
        current={current}
        move={move}
        context={context}
        onWorkspace={(id) => {
          if (stageBusy || guard.current.busy) return;
          const params = new URLSearchParams();
          if (id) params.set("teamId", id);
          const lang = query.get("lang");
          if (lang) params.set("lang", lang);
          navigate("/" + (params.size ? "?" + params.toString() : ""));
        }}
        busy={stageBusy}
      >
        <ManagementPage
          key={identityEpoch + ":" + current.section}
          section={current.section}
          superAdmin={canManageRoles(context)}
          onBusyChange={setStageBusy}
          onGuard={editorGuard}
        />
      </WorkshopStageShell>
    );
  }
  if (!context.activeTeamId && context.workspaces.length === 0)
    return (
      <WorkspaceEligibilityPage
        context={context}
        onManagement={(section) => move({ kind: "management", section })}
      />
    );
  if (current.kind === "legacy" || current.kind === "not-found")
    return <RouteError notFound />;
  const globalLibrary =
    current.kind === "admin" ||
    (current.kind === "page" && current.tab === "library");
  // Explicit scope must agree with authorization, including global catalog pages.
  if (teamId && context.activeTeamId !== teamId) return <RouteError />;
  if (!context.activeTeamId) return <RouteError />;
  function switchWorkspace(id: string, preserveDestination = false) {
    if (stageBusy || guard.current.busy) return;
    if (id && !context?.workspaces.some((workspace) => workspace.teamId === id))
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
  if (!globalLibrary && !context.permissions?.canRead) return <RouteError />;
  if (context.readOnly || workspaceRequiresSelection(context)) {
    const forbidden =
      current.kind === "editor" ||
      current.kind === "registration" ||
      (current.kind === "page" &&
        (current.tab === "image" || current.tab === "text"));
    const readOnlyImport =
      current.kind === "page" &&
      (current.tab === "single" || current.tab === "assembly") &&
      current.importModel;
    if (
      forbidden ||
      readOnlyImport ||
      (current.kind === "admin" && !(context.isAdmin && context.libraryAdmin))
    ) {
      const params = new URLSearchParams(location.search);
      params.delete("import");
      const target =
        current.kind === "admin"
          ? "library"
          : readOnlyImport
            ? current.tab
            : "home";
      return (
        <Navigate
          to={
            routePath({ kind: "page", tab: target }) +
            (params.size ? "?" + params.toString() : "")
          }
          replace
        />
      );
    }
    if (current.kind === "page" && current.tab === "home")
      return (
        <WorkshopStageShell
          current={current}
          move={move}
          context={context}
          onWorkspace={switchWorkspace}
          busy={stageBusy}
        >
          <ReadOnlyWorkbench
            key={scopeKey}
            move={move}
            selectionRequired={workspaceRequiresSelection(context)}
          />
        </WorkshopStageShell>
      );
  }

  if (current.kind === "registration") {
    if (!context)
      return (
        <main
          className="workshop-access-wait"
          role={
            access?.epoch === identityEpoch && access?.error
              ? "alert"
              : undefined
          }
        >
          {access?.epoch === identityEpoch && access?.error ? (
            <p>{access.error}</p>
          ) : (
            <RobotLoading label={t("載入中…")} />
          )}
        </main>
      );
    if (!context.permissions?.canSubmitRegistration) return <RouteError />;
    return (
      <RegistrationPreview
        request={scopedRequest}
        query={query}
        production
        teamId={teamId}
        expectedTeamId={expectedTeamId}
        key={scopeKey}
      />
    );
  }
  if (queueStage && current.kind === "editor") {
    if (!context)
      return (
        <main
          className="workshop-access-wait"
          role={
            access?.epoch === identityEpoch && access?.error
              ? "alert"
              : undefined
          }
        >
          {access?.epoch === identityEpoch && access?.error ? (
            <p>{access.error}</p>
          ) : (
            <RobotLoading label={t("載入中…")} />
          )}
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
          expectedTeamId={expectedTeamId}
          workspaceContext={context}
          assetId={current.id}
          mode={current.mode}
          surfaceCutEnabled={context.features?.surfaceCut === true}
          onOpenModel={(id) => move({ kind: "editor", mode: "model", id })}
          onStartAssembly={(id) => move({ kind: "editor", mode: "new", id })}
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
              scopeKey,
            ])}
            onBusyChange={setStageBusy}
            adminUi={
              context?.isAdmin === true && context?.libraryAdmin === true
            }
            authority={access!}
            teamId={teamId}
            readOnly={context.readOnly || workspaceRequiresSelection(context)}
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
            canAdmin={context.isAdmin === true}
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
            expectedTeamId={expectedTeamId}
          />
        ) : (
          <QueuePreview
            key={scopeKey}
            teamId={teamId}
            expectedTeamId={expectedTeamId}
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
      expectedTeamId={expectedTeamId}
      workspaceAccess={context}
      onWorkspace={switchWorkspace}
      request={scopedRequest}
      libraryAdmin={libraryAdmin}
      routing={{ current, move, editorGuard }}
    />
  );
}
