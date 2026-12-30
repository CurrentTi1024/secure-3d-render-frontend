import { searchHint } from "../i18n/search-hints";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Check,
  ChevronsUpDown,
  LockKeyhole,
  UsersRound,
  ShieldCheck,
} from "lucide-react";
import type { AccessContext } from "./request";
import { t } from "../i18n/locale";
import {
  canManageRoles,
  canManageTeams,
  type ManagementSection,
} from "../features/management/admin-contract";
import { managementLabel } from "../features/management/management-copy";
import "./workspace-scope.css";

export function workspaceRequiresSelection(context?: AccessContext) {
  return (
    !!context?.isAdmin &&
    !context.readOnly &&
    !context.permissions.canEdit &&
    context.workspaces.some(
      (w) => w.teamId === context.activeTeamId && w.role.canEdit,
    )
  );
}
export function workspaceName(context: AccessContext) {
  return (
    context.workspaces.find(
      (workspace) => workspace.teamId === context.activeTeamId,
    )?.teamName ?? (context.workspaces.length ? t("選擇隊伍") : t("尚無隊伍"))
  );
}

export function actorDisplayName(context: AccessContext) {
  const name =
    typeof context.actorName === "string" ? context.actorName.trim() : "";
  return name || context.actorNt;
}

export function actorInitials(context: AccessContext) {
  const display = actorDisplayName(context);
  if (/[\u3400-\u9fff\u3040-\u30ff\uac00-\ud7af]/u.test(display))
    return Array.from(display).slice(0, 2).join("");
  const words = display.trim().split(/\s+/u).filter(Boolean);
  if (words.length > 1)
    return [words[0], words.at(-1)!]
      .map((word) => Array.from(word)[0])
      .join("")
      .toUpperCase();
  return Array.from(display).slice(0, 2).join("").toUpperCase() || "—";
}

/** Non-interactive context retained on editor headers; no workspace selection may
 * bypass the navigation guard while an editor session is open. */
export function WorkspaceScopeControl({ context }: { context: AccessContext }) {
  if (!context.isAdmin && context.workspaces.length <= 1) return null;
  return (
    <div className="workspace-scope-control">
      <span className="workspace-scope-target" title={workspaceName(context)}>
        {workspaceName(context)}
      </span>
      {context.isAdmin && (
        <span
          className="workspace-admin-badge"
          title={t("管理員操作：{0}", [context.actorNt])}
        >
          {t("管理員操作：{0}", [context.actorNt])}
        </span>
      )}
    </div>
  );
}

/** One visible, non-interactive scope indicator in the workspace heading. */
export function CurrentWorkspaceBadge({
  context,
}: {
  context?: AccessContext;
}) {
  if (!context?.activeTeamId) return null;
  const name = workspaceName(context);
  return (
    <div
      className="workspace-current-badge"
      data-testid="workspace-current-badge"
      title={`${t("目前隊伍")}: ${name}`}
    >
      <i className="workspace-active-dot" aria-hidden="true" />
      <span>{t("目前隊伍")}</span>
      <strong dir="auto">{name}</strong>
      {context.readOnly && <ReadOnlyIndicator />}
      {workspaceRequiresSelection(context) && (
        <span className="workspace-readonly-badge">{t("選擇隊伍以編輯")}</span>
      )}
    </div>
  );
}

export function ReadOnlyIndicator() {
  return (
    <span
      className="workspace-readonly-badge"
      data-testid="workspace-readonly-badge"
    >
      <LockKeyhole size={12} aria-hidden="true" />
      {t("唯讀模式")}
    </span>
  );
}

/** No navigation or tool shell may mount for an ineligible identity. */
export function WorkspaceEligibilityPage({
  context,
  onManagement,
}: {
  context: AccessContext;
  onManagement?: (section: ManagementSection) => void;
}) {
  return (
    <main
      className="workspace-eligibility-page"
      data-testid="workspace-eligibility-page"
    >
      <section
        className="workspace-unavailable"
        data-testid="workspace-unavailable"
        aria-labelledby="workspace-eligibility-title"
      >
        <div className="workspace-eligibility-brand">
          Forma <span>Robotic Workshop</span>
        </div>
        <div className="workspace-unavailable-icon">
          <UsersRound size={25} aria-hidden="true" />
        </div>
        <h1 id="workspace-eligibility-title">
          {t(context.isAdmin ? "尚無可操作的隊伍" : "目前無參賽資格")}
        </h1>
        <p>
          {t(
            context.isAdmin
              ? "目前沒有可用的隊伍資料。"
              : "此登入帳號目前沒有可用的參賽隊伍。",
          )}
        </p>
        {!context.isAdmin && (
          <p>{t("若已取得參賽資格，請確認登入帳號或向活動方核對隊伍資料。")}</p>
        )}
        <div className="workspace-eligibility-account">
          <ManagementPerson context={context} onManagement={onManagement} />
        </div>
      </section>
    </main>
  );
}

type MenuBounds = {
  left: number;
  width: number;
  maxHeight: number;
  top?: number;
  bottom?: number;
};

/** The portal is fixed to the trigger, not clipped by the scrollable V2 rail. */
function workspaceMenuBounds(trigger: HTMLButtonElement): MenuBounds {
  const rect = trigger.getBoundingClientRect();
  const width = Math.min(
    rect.width < 80 ? 216 : rect.width,
    window.innerWidth - 16,
  );
  const rtl = document.documentElement.dir === "rtl";
  const left = Math.max(
    8,
    Math.min(
      rtl ? rect.right - width : rect.left,
      window.innerWidth - width - 8,
    ),
  );
  const above = rect.top - 16;
  const below = window.innerHeight - rect.bottom - 16;
  if (above >= 190 || above >= below)
    return {
      left,
      width,
      bottom: Math.max(8, window.innerHeight - rect.top + 8),
      maxHeight: Math.max(64, Math.min(360, above)),
    };
  return {
    left,
    width,
    top: Math.max(8, rect.bottom + 8),
    maxHeight: Math.max(64, Math.min(360, below)),
  };
}

function Person({ context }: { context: AccessContext }) {
  const display = actorDisplayName(context);
  const named = display !== context.actorNt;
  const role = context.isAdmin
    ? canManageRoles(context)
      ? managementLabel("superAdmin")
      : t("管理員")
    : undefined;
  const identity = named ? display + " · " + context.actorNt : context.actorNt;
  return (
    <span
      className={
        "workspace-person" + (context.isAdmin ? " workspace-person-admin" : "")
      }
      role="group"
      aria-label={role ? identity + " · " + role : identity}
      title={role ? identity + " · " + role : identity}
    >
      <span className="workspace-person-avatar" aria-hidden="true">
        {actorInitials(context)}
      </span>
      <span className="workspace-person-copy">
        <span className="workspace-person-primary">
          {named && (
            <strong className="workspace-actor-name" dir="auto">
              {display}
            </strong>
          )}
          {!named && (
            <strong className="workspace-actor-nt standalone" dir="auto">
              {context.actorNt}
            </strong>
          )}
          {role && (
            <span
              className="workspace-admin-badge workspace-role-badge"
              title={role}
            >
              <ShieldCheck aria-hidden="true" size={12} />
              <span>{role}</span>
            </span>
          )}
        </span>
        {named && (
          <span className="workspace-actor-nt" dir="auto">
            {context.actorNt}
          </span>
        )}
      </span>
    </span>
  );
}

function ManagementPerson({
  context,
  onManagement,
  disabled = false,
}: {
  context: AccessContext;
  onManagement?: (section: ManagementSection) => void;
  disabled?: boolean;
}) {
  const canRoles = canManageRoles(context),
    canTeams = canManageTeams(context);
  const [open, setOpen] = useState(false);
  const [bounds, setBounds] = useState<MenuBounds>();
  const trigger = useRef<HTMLButtonElement>(null),
    menu = useRef<HTMLDivElement>(null);
  const popupId = useId();
  function dismiss(restore = false) {
    setOpen(false);
    if (restore) trigger.current?.focus();
  }
  useLayoutEffect(() => {
    if (!open || !trigger.current) return;
    const position = () => {
      if (trigger.current) setBounds(workspaceMenuBounds(trigger.current));
    };
    position();
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position, true);
    return () => {
      window.removeEventListener("resize", position);
      window.removeEventListener("scroll", position, true);
    };
  }, [open]);
  // Portal is mounted in this commit. Focus before paint so Escape and arrow
  // keys work immediately, including when the user opens and closes rapidly.
  useLayoutEffect(() => {
    if (open) menu.current?.querySelector("button")?.focus();
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const outside = (event: Event) => {
      if (
        event.target instanceof Node &&
        !trigger.current?.contains(event.target) &&
        !menu.current?.contains(event.target)
      )
        setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
    };
  }, [open]);
  useEffect(() => {
    if (disabled || (!canRoles && !canTeams)) setOpen(false);
  }, [disabled, canRoles, canTeams]);
  if (!onManagement || (!canRoles && !canTeams))
    return <Person context={context} />;
  return (
    <>
      <button
        ref={trigger}
        type="button"
        data-testid="workspace-person-menu"
        className="workspace-person-trigger"
        aria-label={managementLabel("menu")}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? popupId : undefined}
        disabled={disabled}
        onClick={() => {
          if (open) dismiss(true);
          else if (trigger.current) {
            setBounds(workspaceMenuBounds(trigger.current));
            setOpen(true);
          }
        }}
        onKeyDown={(e) => {
          if (open && e.key === "Escape") {
            e.preventDefault();
            dismiss(true);
          } else if (!open && ["ArrowDown", "ArrowUp"].includes(e.key)) {
            e.preventDefault();
            trigger.current?.click();
          }
        }}
      >
        <Person context={context} />
      </button>
      {open &&
        bounds &&
        createPortal(
          <div
            id={popupId}
            ref={menu}
            role="menu"
            aria-label={managementLabel("menu")}
            className="workspace-team-popover workspace-management-menu"
            style={bounds}
            onKeyDown={(e) => {
              const keys = ["ArrowDown", "ArrowUp", "Home", "End"];
              if (e.key === "Escape") {
                e.preventDefault();
                dismiss(true);
              } else if (keys.includes(e.key)) {
                e.preventDefault();
                const options = Array.from(
                  menu.current?.querySelectorAll("button") ?? [],
                );
                const i = options.indexOf(
                  document.activeElement as HTMLButtonElement,
                );
                const next =
                  e.key === "Home"
                    ? 0
                    : e.key === "End"
                      ? options.length - 1
                      : (i +
                          (e.key === "ArrowDown" ? 1 : -1) +
                          options.length) %
                        options.length;
                options[next]?.focus();
              }
            }}
          >
            {canRoles && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  dismiss(true);
                  onManagement("roles");
                }}
              >
                <ShieldCheck size={17} />
                <span>{managementLabel("roles")}</span>
              </button>
            )}
            {canTeams && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  dismiss(true);
                  onManagement("teams");
                }}
              >
                <UsersRound size={17} />
                <span>{managementLabel("teams")}</span>
              </button>
            )}
          </div>,
          document.body,
        )}
    </>
  );
}
/** Team choice affects only the verified active-workspace route. No identity or
 * permission is invented here; the backend remains authoritative. */
export function WorkspaceRailIdentity({
  context,
  onWorkspace,
  onManagement,
  disabled = false,
}: {
  context?: AccessContext;
  onWorkspace?: (id: string) => void;
  onManagement?: (section: ManagementSection) => void;
  disabled?: boolean;
}) {
  const popupId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const items = useRef<(HTMLButtonElement | null)[]>([]);
  const searchRef = useRef<HTMLInputElement>(null);
  const [filter, setFilter] = useState("");
  const canSearch = (context?.workspaces.length ?? 0) >= 8;
  const options = (context?.workspaces ?? []).filter(
    (w) =>
      w.teamName
        .toLocaleLowerCase()
        .includes(filter.trim().toLocaleLowerCase()) ||
      w.teamId.toLocaleLowerCase().includes(filter.trim().toLocaleLowerCase()),
  );
  const [open, setOpen] = useState(false);
  const [bounds, setBounds] = useState<MenuBounds>();
  const canSelect =
    !!context &&
    !!onWorkspace &&
    context.workspaces.length > 0 &&
    (context.isAdmin || context.workspaces.length > 1);
  const selected = options.findIndex((w) => w.teamId === context?.activeTeamId);
  function dismiss(restore = false) {
    setOpen(false);
    if (restore) trigger.current?.focus();
  }
  function toggle() {
    if (disabled || !canSelect || !trigger.current) return;
    if (open) {
      dismiss(true);
      return;
    }
    setFilter("");
    setBounds(workspaceMenuBounds(trigger.current));
    setOpen(true);
  }
  useLayoutEffect(() => {
    if (!open || !trigger.current) return;
    const anchor = trigger.current;
    function position() {
      if (anchor.isConnected) setBounds(workspaceMenuBounds(anchor));
    }
    position();
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position, true);
    const resize =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(position)
        : undefined;
    resize?.observe(anchor);
    return () => {
      resize?.disconnect();
      window.removeEventListener("resize", position);
      window.removeEventListener("scroll", position, true);
    };
  }, [open]);
  // The portal is committed before this layout effect. Focus synchronously
  // so a delayed animation frame cannot steal focus from an option while
  // the user is already navigating or pressing Enter.
  useLayoutEffect(() => {
    if (!open) return;
    if (canSearch) searchRef.current?.focus();
    else items.current[Math.max(0, selected)]?.focus();
  }, [open, canSearch, selected]);
  useEffect(() => {
    if (!open) return;
    function outside(event: PointerEvent) {
      if (!(event.target instanceof Node)) return;
      if (
        !trigger.current?.contains(event.target) &&
        !list.current?.contains(event.target)
      )
        setOpen(false);
    }
    function focusOutside(event: FocusEvent) {
      if (!(event.target instanceof Node)) return;
      if (
        !trigger.current?.contains(event.target) &&
        !list.current?.contains(event.target)
      )
        setOpen(false);
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", focusOutside);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", focusOutside);
    };
  }, [open]);
  useEffect(() => {
    if (disabled || !canSelect) setOpen(false);
  }, [disabled, canSelect]);

  if (!context)
    // Frozen offline demo fixture: keep the historical non-production footer.
    return (
      <div className="rail-team">
        <span aria-hidden="true">T01</span>
        <strong>{t("Workshop 團隊")}</strong>
      </div>
    );

  const label = workspaceName(context);
  function choose(id: string) {
    if (disabled || !canSelect) return;
    dismiss(true);
    if (id !== context!.activeTeamId || workspaceRequiresSelection(context))
      onWorkspace?.(id);
  }
  return (
    <div
      className="workspace-rail-identity"
      data-testid="workspace-rail-identity"
    >
      <ManagementPerson
        context={context}
        onManagement={onManagement}
        disabled={disabled}
      />
      <div className="workspace-rail-separator" />
      {canSelect ? (
        <>
          <button
            type="button"
            ref={trigger}
            className={
              "workspace-team-trigger" +
              (context.activeTeamId ? " has-active-team" : "")
            }
            data-testid="workspace-team-trigger"
            data-workspace-id={context.activeTeamId ?? ""}
            aria-label={t("Workshop 團隊")}
            aria-haspopup="listbox"
            aria-expanded={open}
            aria-controls={open ? popupId : undefined}
            disabled={disabled}
            title={label}
            onClick={toggle}
            onKeyDown={(event) => {
              if (
                !open &&
                (event.key === "ArrowDown" || event.key === "ArrowUp")
              ) {
                event.preventDefault();
                toggle();
              }
            }}
          >
            <span className="workspace-team-avatar" aria-hidden="true">
              <UsersRound size={17} />
            </span>
            <span className="workspace-team-copy">
              <strong dir="auto">
                {context.activeTeamId && (
                  <i className="workspace-active-dot" aria-hidden="true" />
                )}
                {label}
              </strong>
              {context.readOnly && (
                <small className="workspace-readonly-label">
                  {t("唯讀模式")}
                </small>
              )}
            </span>
            <ChevronsUpDown
              className="workspace-team-chevron"
              size={15}
              aria-hidden="true"
            />
          </button>
          {open &&
            bounds &&
            createPortal(
              <div
                className="workspace-team-popover"
                ref={list}
                style={bounds}
                data-testid="workspace-team-popover"
              >
                {canSearch && (
                  <input
                    ref={searchRef}
                    className="workspace-team-search"
                    type="search"
                    aria-label={t("搜尋隊伍")}
                    placeholder={searchHint("workspace")}
                    title={searchHint("workspace")}
                    value={filter}
                    onChange={(e) => setFilter(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                        e.preventDefault();
                        items.current[
                          e.key === "ArrowDown"
                            ? 0
                            : Math.max(0, options.length - 1)
                        ]?.focus();
                      } else if (e.key === "Escape") {
                        e.preventDefault();
                        dismiss(true);
                      } else if (e.key === "Enter" && options.length === 1) {
                        e.preventDefault();
                        choose(options[0].teamId);
                      }
                    }}
                  />
                )}
                <div
                  role="listbox"
                  id={popupId}
                  aria-label={t("Workshop 團隊")}
                  className="workspace-team-options"
                  onKeyDown={(event) => {
                    const count = options.length;
                    const focused = items.current.findIndex(
                      (el) => el === document.activeElement,
                    );
                    let next: number | undefined;
                    if (canSearch && event.key === "ArrowUp" && focused === 0) {
                      event.preventDefault();
                      searchRef.current?.focus();
                      return;
                    }
                    if (event.key === "ArrowDown")
                      next = (focused + 1 + count) % count;
                    if (event.key === "ArrowUp")
                      next = (focused - 1 + count) % count;
                    if (event.key === "Home") next = 0;
                    if (event.key === "End") next = count - 1;
                    if (next !== undefined) {
                      event.preventDefault();
                      items.current[next]?.focus();
                    } else if (event.key === "Escape" || event.key === "Tab") {
                      event.preventDefault();
                      dismiss(true);
                    } else if (
                      event.key.length === 1 &&
                      event.key !== " " &&
                      !event.ctrlKey &&
                      !event.metaKey &&
                      !event.altKey
                    ) {
                      const key = event.key.toLocaleLowerCase();
                      const offset = options
                        .slice(focused + 1)
                        .concat(options.slice(0, focused + 1))
                        .find((w) =>
                          w.teamName.toLocaleLowerCase().startsWith(key),
                        );
                      if (offset)
                        items.current[options.indexOf(offset)]?.focus();
                    }
                  }}
                >
                  {options.length === 0 && (
                    <div className="workspace-team-no-results">
                      {t("查無隊伍")}
                    </div>
                  )}
                  {options.map((workspace, i) => (
                    <button
                      type="button"
                      key={workspace.teamId}
                      role="option"
                      aria-selected={workspace.teamId === context.activeTeamId}
                      tabIndex={-1}
                      ref={(el) => {
                        items.current[i] = el;
                      }}
                      data-workspace-id={workspace.teamId}
                      onClick={() => choose(workspace.teamId)}
                    >
                      <span dir="auto">
                        {workspace.teamId === context.activeTeamId && (
                          <i
                            className="workspace-active-dot"
                            aria-hidden="true"
                          />
                        )}
                        {workspace.teamName}
                        {workspace.readOnly && (
                          <small className="workspace-readonly-label">
                            {t("唯讀模式")}
                          </small>
                        )}
                      </span>
                      {workspace.teamId === context.activeTeamId && (
                        <Check size={16} aria-hidden="true" />
                      )}
                    </button>
                  ))}
                </div>
              </div>,
              document.body,
            )}
        </>
      ) : (
        <div
          className={
            "workspace-team-static" +
            (context.activeTeamId ? " has-active-team" : "")
          }
          title={label}
          aria-label={t("目前隊伍") + ": " + label}
          data-testid="workspace-team-static"
          data-workspace-id={context.activeTeamId ?? ""}
        >
          <span className="workspace-team-avatar" aria-hidden="true">
            <UsersRound size={17} />
          </span>
          <span className="workspace-team-copy">
            <strong dir="auto">
              {context.activeTeamId && (
                <i className="workspace-active-dot" aria-hidden="true" />
              )}
              {label}
            </strong>
            {context.readOnly && (
              <small className="workspace-readonly-label">
                {t("唯讀模式")}
              </small>
            )}
          </span>
        </div>
      )}
    </div>
  );
}
