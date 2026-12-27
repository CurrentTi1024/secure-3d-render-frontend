import { useState, type ReactNode } from "react";
import {
  Bot,
  Boxes,
  ChevronRight,
  FolderKanban,
  House,
  Image,
  ListChecks,
  PanelLeft,
  ScanLine,
  Text,
} from "lucide-react";
import { t } from "./i18n/locale";
import { managementLabel } from "./features/management/management-copy";
import { LocaleSelect } from "./i18n/LocaleSelect";
import type { AccessContext } from "./shared/request";
import {
  WorkspaceRailIdentity,
  CurrentWorkspaceBadge,
  workspaceRequiresSelection,
} from "./shared/WorkspaceScopeControl";
import type {
  WorkshopRoute,
  RouteBridge,
  PageTab,
} from "./shared/workshop-route";
import "./styles/workshop.css";
/** Same rail, spacing, typography and breadcrumb as the approved Workshop shell. */
export function WorkshopStageShell({
  children,
  current,
  move,
  context,
  onWorkspace,
  busy = false,
}: {
  children: ReactNode;
  current: WorkshopRoute;
  move: RouteBridge["move"];
  context?: AccessContext;
  onWorkspace: (id: string) => void;
  busy?: boolean;
}) {
  const [compact, setCompact] = useState(
    () => window.matchMedia("(max-width:780px)").matches,
  );
  const tab =
    current.kind === "task"
      ? "tasks"
      : current.kind === "admin"
        ? "library"
        : current.kind === "page"
          ? current.tab
          : "home";
  const scopeUnavailable =
    !!context && (!context.activeWorkspaceId || !context.permissions?.canRead);
  const groups = [
    [t("工作臺"), [["home", t("工作臺"), House]]],
    [
      t("建立模型"),
      [
        ["image", "Image/Video to CAD", Image],
        ["text", "Text to CAD", Text],
      ],
    ],
    [t("查看進度"), [["tasks", t("任務中心"), ListChecks]]],
    [
      t("尋找模型"),
      [
        ["library", "Robot Library", Bot],
        ["single", t("我的模型"), Boxes],
      ],
    ],
  ] as const;
  const title =
    current.kind === "management"
      ? managementLabel(current.section)
      : {
          home: t("工作臺"),
          image: "Image/Video to CAD",
          text: "Text to CAD",
          tasks: t("任務中心"),
          single: t("我的模型"),
          assembly: t("我的模型"),
          library: "Robot Library",
        }[tab];
  return (
    <div className={"workshop" + (compact ? " compact" : "")}>
      <div className="rail">
        <nav className="rail-nav" aria-label={t("主選單")}>
          <div className="rail-brand">
            <div className="rail-wordmark">
              <span className="rail-logo">
                <Boxes aria-hidden="true" />
              </span>
              <strong>Forma</strong>
            </div>
            <button
              aria-label={t(compact ? "展開選單" : "收起選單")}
              aria-expanded={!compact}
              onClick={() => setCompact(!compact)}
            >
              <PanelLeft />
            </button>
          </div>
          <div className="rail-links">
            {groups
              .filter(
                ([, links]) =>
                  !(context?.readOnly || workspaceRequiresSelection(context)) ||
                  links[0][0] !== "image",
              )
              .map(([label, links]) => (
                <div
                  className="rail-group"
                  role="group"
                  aria-label={label}
                  key={label}
                >
                  {label !== t("工作臺") && <small>{label}</small>}
                  {links.map(([id, name, Icon]) => (
                    <button
                      key={id}
                      title={name}
                      aria-current={
                        current.kind !== "management" &&
                        (tab === "assembly" ? "single" : tab) === id
                          ? "page"
                          : undefined
                      }
                      className={
                        current.kind !== "management" &&
                        (tab === "assembly" ? "single" : tab) === id
                          ? "active"
                          : ""
                      }
                      disabled={
                        busy ||
                        (scopeUnavailable && id !== "home" && id !== "library")
                      }
                      onClick={() => move({ kind: "page", tab: id as PageTab })}
                    >
                      <Icon />
                      <span>{name}</span>
                    </button>
                  ))}
                </div>
              ))}
            {!context?.readOnly && !workspaceRequiresSelection(context) && (
              <div className="rail-group">
                <small>{t("場景組裝")}</small>
                <button
                  title={t("3D 編輯器")}
                  disabled={busy || !context?.permissions?.canEdit}
                  onClick={() => move({ kind: "editor", mode: "new" })}
                >
                  <ScanLine />
                  <span>{t("3D 編輯器")}</span>
                </button>
              </div>
            )}
          </div>
        </nav>
        <WorkspaceRailIdentity
          context={context}
          onWorkspace={onWorkspace}
          onManagement={(section) => move({ kind: "management", section })}
          disabled={busy}
        />
      </div>
      <div className="workspace-pane">
        <header className="workspace-crumb">
          <FolderKanban aria-hidden="true" />
          <strong>{t("Robotic Workshop 3D 建模工作站")}</strong>
          <ChevronRight aria-hidden="true" />
          <span>{title}</span>
          {current.kind !== "management" && (
            <CurrentWorkspaceBadge context={context} />
          )}
          <LocaleSelect blocked={busy} />
        </header>
        <main className="content">{children}</main>
      </div>
    </div>
  );
}
