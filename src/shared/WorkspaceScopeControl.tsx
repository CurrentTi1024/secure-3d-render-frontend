import type { AccessContext } from "./request";
import { t } from "../i18n/locale";
import "./workspace-scope.css";

export function workspaceName(context: AccessContext) {
  return (
    context.workspaces.find(
      (workspace) => workspace.id === context.activeWorkspaceId,
    )?.teamName ?? t("選擇隊伍")
  );
}

// This only displays the authenticated actor and server-selected workspace.
// It never alters the identity provider or grants permission.
export function WorkspaceScopeControl({
  context,
  onWorkspace,
  disabled = false,
}: {
  context: AccessContext;
  onWorkspace?: (id: string) => void;
  disabled?: boolean;
}) {
  const canSelect =
    !!onWorkspace && (context.isAdmin || context.workspaces.length > 1);
  if (!canSelect && !context.isAdmin) return null;
  return (
    <div className="workspace-scope-control">
      {canSelect ? (
        <select
          aria-label={t("Workshop 團隊")}
          value={context.activeWorkspaceId ?? ""}
          onChange={(event) => onWorkspace?.(event.target.value)}
          disabled={disabled}
        >
          <option value="">{t("選擇隊伍")}</option>
          {context.workspaces.map((workspace) => (
            <option key={workspace.id} value={workspace.id}>
              {workspace.teamName}
            </option>
          ))}
        </select>
      ) : (
        <span className="workspace-scope-target" title={workspaceName(context)}>
          {workspaceName(context)}
        </span>
      )}
      {context.isAdmin && (
        <small
          className="workspace-admin-badge"
          title={t("管理員操作：{0}", [context.actorNt])}
        >
          {t("管理員操作：{0}", [context.actorNt])}
        </small>
      )}
    </div>
  );
}
