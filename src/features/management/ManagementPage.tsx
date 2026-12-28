import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ShieldCheck,
  UsersRound,
  Search,
  Plus,
  Trash2,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  LockKeyhole,
  UnlockKeyhole,
} from "lucide-react";
import { t, locale } from "../../i18n/locale";
import { postWorkshop, QueueRequestError } from "../../shared/stage-http";
import { RobotLoading } from "../../shared/RobotRunner";
import { issueCopy } from "../../shared/issue-copy";
import { pageSizeLabel } from "../../shared/pager-labels";
import {
  managementLabel as m,
  managementTotalLabel,
  managementSearchPlaceholder,
} from "./management-copy";
import {
  validNt,
  type ManagementSection,
  type RoleRow,
  type TeamRow,
  type TeamList,
} from "./admin-contract";
import "./management.css";
const PAGE_SIZES = [10, 20, 50];
const stamp = (value: string) => {
  const time = new Date(value);
  return Number.isFinite(time.getTime())
    ? new Intl.DateTimeFormat(locale, {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(time)
    : "—";
};
const labelError = (error: unknown) =>
  error instanceof QueueRequestError
    ? issueCopy(error)
    : t("操作失敗，請重試。");

/** Compact one-line preview; the disclosure is a portal so long IDs and large
 * rosters never resize the table or push adjacent readonly controls. */
function MemberNtPreview({
  row,
  open,
  setExpanded,
}: {
  row: TeamRow;
  open: boolean;
  setExpanded: (id: string | undefined) => void;
}) {
  const onChange = (next: boolean) =>
    setExpanded(next ? row.teamId : undefined);
  const trigger = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [bounds, setBounds] = useState<{
    left: number;
    width: number;
    top?: number;
    bottom?: number;
    maxHeight: number;
  }>();
  useLayoutEffect(() => {
    if (!open || !trigger.current) return;
    const position = () => {
      if (!trigger.current) return;
      const rect = trigger.current.getBoundingClientRect();
      const width = Math.min(360, window.innerWidth - 16);
      const left = Math.max(
        8,
        Math.min(rect.left, window.innerWidth - width - 8),
      );
      const below = window.innerHeight - rect.bottom - 16,
        above = rect.top - 16;
      setBounds({
        left,
        width,
        maxHeight: Math.max(72, Math.min(280, Math.max(above, below))),
        ...(below >= 160 || below >= above
          ? { top: rect.bottom + 8 }
          : { bottom: window.innerHeight - rect.top + 8 }),
      });
    };
    position();
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position, true);
    return () => {
      window.removeEventListener("resize", position);
      window.removeEventListener("scroll", position, true);
    };
  }, [open]);
  const placed = bounds !== undefined;
  useLayoutEffect(() => {
    if (open && placed) list.current?.focus();
  }, [open, placed]);
  useEffect(() => {
    if (!open) return;
    const outside = (event: Event) => {
      if (
        event.target instanceof Node &&
        !trigger.current?.contains(event.target) &&
        !list.current?.contains(event.target)
      )
        onChange(false);
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
    };
  }, [open, setExpanded, row.teamId]);
  const memberNt = row.members.map((member) => member.nt);
  if (!memberNt.length) return <>—</>;
  return (
    <>
      <div className="management-member-preview">
        <span className="management-member-tag" dir="auto" title={memberNt[0]}>
          {memberNt[0]}
        </span>
        <button
          ref={trigger}
          className="management-members"
          type="button"
          aria-expanded={open}
          aria-controls={open ? "members-" + row.teamId : undefined}
          aria-label={m("showMembers") + " " + row.teamName}
          title={m("showMembers") + " · " + memberNt.length}
          onClick={() => onChange(!open)}
          onKeyDown={(event) => {
            if (open && event.key === "Escape") {
              event.preventDefault();
              onChange(false);
            }
          }}
        >
          {memberNt.length > 1 ? (
            "+" + (memberNt.length - 1)
          ) : (
            <UsersRound size={15} aria-hidden="true" />
          )}
        </button>
      </div>
      {open &&
        bounds &&
        createPortal(
          <div
            ref={list}
            id={"members-" + row.teamId}
            className="management-member-list"
            role="region"
            aria-label={m("members") + " " + row.teamName}
            tabIndex={0}
            style={bounds}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.preventDefault();
                onChange(false);
                trigger.current?.focus();
              }
            }}
          >
            <div className="management-member-caption">
              {m("members")} · {memberNt.length}
            </div>
            {memberNt.map((nt) => (
              <span key={nt} dir="auto" title={nt}>
                {nt}
              </span>
            ))}
          </div>,
          document.body,
        )}
    </>
  );
}

export function ManagementPage({
  section,
  superAdmin,
  onBusyChange,
  onGuard,
}: {
  section: ManagementSection;
  superAdmin: boolean;
  onBusyChange: (busy: boolean) => void;
  onGuard: (dirty: boolean, busy: boolean) => void;
}) {
  const isRoles = section === "roles";
  const [query, setQuery] = useState(""),
    [keyword, setKeyword] = useState(""),
    [page, setPage] = useState(1),
    [pageSize, setPageSize] = useState(20);
  const [roles, setRoles] = useState<RoleRow[]>(),
    [teams, setTeams] = useState<TeamList>();
  const [refresh, setRefresh] = useState(0),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(""),
    [error, setError] = useState(""),
    [loadError, setLoadError] = useState("");
  const [adding, setAdding] = useState(false),
    [nt, setNt] = useState("");
  const [confirm, setConfirm] = useState<RoleRow>(),
    [expanded, setExpanded] = useState<string>();
  const alive = useRef(true),
    activeWrite = useRef(false);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      onBusyChange(false);
      onGuard(false, false);
    };
  }, [onBusyChange, onGuard]);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setLoadError("");
    setConfirm(undefined);
    setExpanded(undefined);
    (isRoles
      ? postWorkshop<{ items: RoleRow[] }>(
          "role/list",
          {},
          { signal: controller.signal },
        )
      : postWorkshop<TeamList>(
          "team/list",
          { keyword, page, pageSize },
          { signal: controller.signal },
        )
    )
      .then((data) => {
        if (controller.signal.aborted) return;
        if (!Array.isArray(data?.items))
          throw Error("Invalid management response");
        if (isRoles) {
          const items = data.items as RoleRow[];
          if (
            items.some(
              (r) =>
                typeof r.nt !== "string" ||
                r.role !== "admin" ||
                (r.priority !== 0 && r.priority !== 1) ||
                typeof r.createdAt !== "string",
            )
          )
            throw Error("Invalid role response");
          setRoles(items);
        } else {
          const result = data as TeamList;
          if (
            !Number.isSafeInteger(result.total) ||
            result.total < 0 ||
            result.items.some(
              (r) =>
                typeof r.teamId !== "string" ||
                typeof r.teamName !== "string" ||
                !Array.isArray(r.members) ||
                r.members.some(
                  (member) =>
                    typeof member?.nt !== "string" ||
                    (member.username !== null &&
                      typeof member.username !== "string"),
                ) ||
                typeof r.readOnly !== "boolean" ||
                typeof r.updatedAt !== "string" ||
                !Number.isFinite(Date.parse(r.updatedAt)),
            )
          )
            throw Error("Invalid team response");
          setTeams(result);
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setRoles(undefined);
          setTeams(undefined);
          setLoadError(labelError(err));
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [isRoles, keyword, page, pageSize, refresh]);
  const filtered = (roles ?? []).filter((r) =>
    r.nt.toLocaleLowerCase().includes(keyword.toLocaleLowerCase()),
  );
  const total = isRoles ? filtered.length : (teams?.total ?? 0),
    totalPages = Math.max(1, Math.ceil(total / pageSize));
  const effectivePage = Math.min(page, totalPages);
  const shownRoles = filtered.slice(
    (effectivePage - 1) * pageSize,
    effectivePage * pageSize,
  );
  useEffect(() => {
    if (!loading && !loadError && page > totalPages) setPage(totalPages);
  }, [loading, page, totalPages, loadError]);
  const reload = () => setRefresh((r) => r + 1);
  async function write(path: string, body: unknown) {
    if (activeWrite.current || loading) return;
    activeWrite.current = true;
    setBusy(true);
    onBusyChange(true);
    onGuard(false, true);
    setError("");
    setMessage("");
    try {
      const result = await postWorkshop<unknown>(path, body);
      if (!alive.current) return;
      if (path === "team/set-readonly") {
        const row = result as TeamRow;
        setTeams((prior) =>
          prior
            ? {
                ...prior,
                items: prior.items.map((team) =>
                  team.teamId === row.teamId ? row : team,
                ),
              }
            : prior,
        );
      }
      setMessage(m("success"));
      setAdding(false);
      setNt("");
      setConfirm(undefined);
      setLoading(true);
      reload();
      window.dispatchEvent(new Event("workshop-access-refresh"));
    } catch (err) {
      if (!alive.current) return;
      setError(labelError(err));
      // A stale update timestamp or ambiguous network outcome must be re-read, not retried.
      if (
        !(err instanceof QueueRequestError) ||
        err.code === 409 ||
        err.origin === "http"
      ) {
        setMessage(m("reload"));
        setConfirm(undefined);
        setAdding(false);
        setNt("");
        setLoading(true);
        reload();
        window.dispatchEvent(new Event("workshop-access-refresh"));
      }
    } finally {
      activeWrite.current = false;
      if (alive.current) {
        setBusy(false);
        onBusyChange(false);
        onGuard(false, false);
      }
    }
  }
  function search(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setPage(1);
    setKeyword(query.trim());
  }
  const disabled = loading || busy;
  const changePage = (next: number) => {
    if (!disabled) {
      setPage(next);
      setConfirm(undefined);
      setExpanded(undefined);
    }
  };
  return (
    <section
      className="management-page"
      data-testid={"management-" + section}
      aria-busy={disabled}
    >
      <header className="management-heading">
        <div className="management-title-icon">
          {isRoles ? <ShieldCheck /> : <UsersRound />}
        </div>
        <h1>{m(section)}</h1>
        {isRoles && (
          <button
            className="management-primary"
            type="button"
            disabled={disabled || !superAdmin}
            onClick={() => {
              setAdding((v) => !v);
              setError("");
              setNt("");
            }}
          >
            <Plus size={17} />
            {m("addAdmin")}
          </button>
        )}
      </header>
      {adding && isRoles && superAdmin && (
        <form
          className="management-add"
          onSubmit={(e) => {
            e.preventDefault();
            const value = nt.trim();
            if (!validNt(value)) {
              setError(m("invalidNt"));
              return;
            }
            void write("role/create", { nt: value });
          }}
        >
          <label>
            NT
            <input
              autoFocus
              value={nt}
              onChange={(e) => setNt(e.target.value)}
              maxLength={256}
              required
              disabled={busy}
            />
          </label>
          <button
            className="management-plain"
            type="button"
            onClick={() => setAdding(false)}
            disabled={busy}
          >
            {t("取消")}
          </button>
          <button
            className="management-primary"
            disabled={disabled || !nt.trim()}
          >
            {t("儲存")}
          </button>
        </form>
      )}
      {(error || message) && (
        <div className="management-notices">
          {error && (
            <div role="alert" className="management-alert">
              {error}
            </div>
          )}
          {message && <div role="status">{message}</div>}
        </div>
      )}
      <div className="management-table-card">
        <form className="management-search" onSubmit={search}>
          <Search size={18} />
          <input
            type="search"
            aria-label={managementSearchPlaceholder(isRoles)}
            placeholder={managementSearchPlaceholder(isRoles)}
            title={managementSearchPlaceholder(isRoles)}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            maxLength={128}
            disabled={busy}
          />
          <button
            type="submit"
            className="management-plain"
            disabled={disabled}
          >
            {t("搜尋")}
          </button>
          <button
            className="management-icon-btn"
            type="button"
            disabled={disabled}
            aria-label={m("reload")}
            title={m("reload")}
            onClick={reload}
          >
            <RefreshCw size={17} />
          </button>
        </form>
        {loading && (
          <div className="management-state">
            <RobotLoading label={t("載入中…")} />
          </div>
        )}
        {!loading && loadError && (
          <div className="management-state">
            <p role="alert">{loadError}</p>
            <button className="management-plain" onClick={reload}>
              {t("重新整理")}
            </button>
          </div>
        )}
        {!loading && !loadError && (
          <>
            <div className="management-scroll">
              <table role="table">
                <thead role="rowgroup">
                  <tr role="row">
                    {(isRoles
                      ? [
                          "NT",
                          t("角色"),
                          m("updatedBy"),
                          m("createdAt"),
                          m("updatedAt"),
                          t("操作"),
                        ]
                      : [
                          m("teamId"),
                          m("teamName"),
                          m("members"),
                          t("唯讀模式"),
                          m("updatedAt"),
                        ]
                    ).map((text, i) => (
                      <th role="columnheader" key={i} scope="col">
                        {text}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody role="rowgroup">
                  {isRoles
                    ? shownRoles.map((r) => (
                        <tr role="row" key={r.nt}>
                          <td role="cell" data-label="NT">
                            <strong dir="auto">{r.nt}</strong>
                          </td>
                          <td role="cell" data-label={t("角色")}>
                            <span
                              className={
                                "management-tag " +
                                (r.priority === 0 ? "super" : "")
                              }
                            >
                              {m(r.priority === 0 ? "superAdmin" : "admin")}
                            </span>
                          </td>
                          <td
                            role="cell"
                            data-label={m("updatedBy")}
                            dir="auto"
                          >
                            {r.updatedBy || "—"}
                          </td>
                          <td role="cell" data-label={m("createdAt")}>
                            {stamp(r.createdAt)}
                          </td>
                          <td role="cell" data-label={m("updatedAt")}>
                            {stamp(r.updatedAt)}
                          </td>
                          <td role="cell" data-label={t("操作")}>
                            {superAdmin &&
                              r.priority === 1 &&
                              (confirm?.nt === r.nt ? (
                                <div className="management-confirm">
                                  <span>{m("removeConfirm")}</span>
                                  <button
                                    className="management-plain"
                                    disabled={busy}
                                    onClick={() => setConfirm(undefined)}
                                  >
                                    {t("取消")}
                                  </button>
                                  <button
                                    className="management-danger"
                                    disabled={disabled}
                                    onClick={() =>
                                      void write("role/delete", {
                                        nt: r.nt,
                                        expectedCreatedAt: r.createdAt,
                                      })
                                    }
                                  >
                                    {m("confirmRemove")}
                                  </button>
                                </div>
                              ) : (
                                <button
                                  className="management-icon-btn danger"
                                  type="button"
                                  aria-label={t("刪除") + " " + r.nt}
                                  title={t("刪除")}
                                  disabled={disabled}
                                  onClick={() => setConfirm(r)}
                                >
                                  <Trash2 size={17} />
                                </button>
                              ))}
                          </td>
                        </tr>
                      ))
                    : teams?.items.map((r) => (
                        <tr role="row" key={r.teamId}>
                          <td role="cell" data-label={m("teamId")}>
                            <strong dir="auto">{r.teamId}</strong>
                          </td>
                          <td role="cell" data-label={m("teamName")} dir="auto">
                            {r.teamName}
                          </td>
                          <td role="cell" data-label={m("members")}>
                            <MemberNtPreview
                              row={r}
                              open={expanded === r.teamId}
                              setExpanded={setExpanded}
                            />
                          </td>
                          <td role="cell" data-label={t("唯讀模式")}>
                            <button
                              className={
                                "management-switch " +
                                (r.readOnly ? "readonly" : "")
                              }
                              role="switch"
                              aria-checked={r.readOnly}
                              aria-label={t("唯讀模式") + " " + r.teamName}
                              disabled={disabled}
                              onClick={() =>
                                void write("team/set-readonly", {
                                  teamId: r.teamId,
                                  expectedUpdatedAt: r.updatedAt,
                                  expectedReadOnly: r.readOnly,
                                  readOnly: !r.readOnly,
                                })
                              }
                            >
                              <span
                                className="management-switch-track"
                                aria-hidden="true"
                              />
                              {r.readOnly ? (
                                <LockKeyhole size={14} />
                              ) : (
                                <UnlockKeyhole size={14} />
                              )}
                              <span>
                                {r.readOnly ? t("唯讀模式") : m("editable")}
                              </span>
                            </button>
                          </td>
                          <td role="cell" data-label={m("updatedAt")}>
                            {stamp(r.updatedAt)}
                          </td>
                        </tr>
                      ))}
                </tbody>
              </table>
              {!total && <div className="management-state">{m("empty")}</div>}
            </div>
            <footer className="management-pager">
              <span>
                {managementTotalLabel()}:{" "}
                {new Intl.NumberFormat(locale).format(total)}
              </span>
              <div>
                <label>
                  {pageSizeLabel()}{" "}
                  <select
                    value={pageSize}
                    disabled={disabled}
                    onChange={(e) => {
                      setPageSize(Number(e.target.value));
                      setPage(1);
                    }}
                  >
                    {PAGE_SIZES.map((n) => (
                      <option key={n}>{n}</option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  aria-label={t("上一頁")}
                  disabled={disabled || effectivePage <= 1}
                  onClick={() => changePage(effectivePage - 1)}
                >
                  <ChevronLeft size={16} />
                </button>
                <span>
                  {effectivePage} / {totalPages}
                </span>
                <button
                  type="button"
                  aria-label={t("下一頁")}
                  disabled={disabled || effectivePage >= totalPages}
                  onClick={() => changePage(effectivePage + 1)}
                >
                  <ChevronRight size={16} />
                </button>
              </div>
            </footer>
          </>
        )}
      </div>
    </section>
  );
}
