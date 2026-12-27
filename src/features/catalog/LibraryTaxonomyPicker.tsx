import { searchHint } from "../../i18n/search-hints";
import { RobotLoading } from "../../shared/RobotRunner";
import { ChevronDown, Plus, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { t } from "../../i18n/locale";
import {
  canonicalTaxonomyName,
  equalTaxonomyName,
  type TaxonomyOption,
} from "../../shared/library-taxonomy";
import { taxonomyLabels } from "./library-taxonomy-labels";
import "./library-taxonomy-picker.css";

type Props = {
  label: string;
  kind: "vendor" | "category";
  searchByCode?: boolean;
  selected?: TaxonomyOption;
  onSelect: (value?: TaxonomyOption) => void;
  search?: (query: string, signal: AbortSignal) => Promise<TaxonomyOption[]>;
  create?: (name: string, signal: AbortSignal) => Promise<TaxonomyOption>;
  disabled?: boolean;
};

export function LibraryTaxonomyPicker({
  label,
  kind,
  searchByCode = false,
  selected,
  onSelect,
  search,
  create,
  disabled,
}: Props) {
  const copy = taxonomyLabels();
  const id = useId(),
    listbox = id + "-choices";
  const control = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const editing = useRef(false);
  const mutation = useRef<AbortController>();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<TaxonomyOption[]>([]);
  const [retry, setRetry] = useState(0);
  const [loading, setLoading] = useState(false);
  const [settledTerm, setSettledTerm] = useState<string>();
  const [failed, setFailed] = useState(false);
  const [writeError, setWriteError] = useState(false);
  const [creating, setCreating] = useState(false);
  const [active, setActive] = useState(-1);
  const ready = !!search && !disabled;
  const term = canonicalTaxonomyName(query);
  const canAdd =
    !!create &&
    !!term &&
    settledTerm === term &&
    !failed &&
    !loading &&
    !items.some(({ name }) => equalTaxonomyName(name, term));

  useEffect(() => () => mutation.current?.abort(), []);
  useEffect(() => {
    if (!open || !ready || !search || editing.current) return;
    const controller = new AbortController();
    setLoading(true);
    setFailed(false);
    setItems([]);
    setActive(-1);
    const timer = setTimeout(() => {
      void Promise.resolve()
        .then(() => search(term, controller.signal))
        .then((options) => {
          if (!controller.signal.aborted) {
            setItems(options);
            setSettledTerm(term);
          }
        })
        .catch(() => {
          if (!controller.signal.aborted) setFailed(true);
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
    }, 180);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [open, ready, retry, search, term]);

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (
        event.target instanceof Node &&
        !control.current?.contains(event.target) &&
        !mutation.current
      )
        setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);

  function openList() {
    if (!ready || mutation.current) return;
    if (!open) {
      setQuery(selected?.name ?? "");
      setOpen(true);
      setWriteError(false);
    }
  }
  function select(option?: TaxonomyOption) {
    onSelect(option);
    setQuery(option?.name ?? "");
    setOpen(false);
    setWriteError(false);
    input.current?.focus();
  }
  function clear() {
    onSelect(undefined);
    setQuery("");
    setWriteError(false);
    setOpen(true);
    input.current?.focus();
  }
  async function add() {
    if (!canAdd || !create || mutation.current) return;
    const controller = new AbortController();
    mutation.current = controller;
    setCreating(true);
    setWriteError(false);
    try {
      const option = await create(term, controller.signal);
      if (!controller.signal.aborted) select(option);
    } catch {
      if (!controller.signal.aborted) setWriteError(true);
    } finally {
      if (mutation.current === controller) mutation.current = undefined;
      if (!controller.signal.aborted) setCreating(false);
    }
  }

  return (
    <div
      className="library-taxonomy-picker"
      ref={control}
      onBlur={(event) => {
        if (
          event.relatedTarget &&
          !event.currentTarget.contains(event.relatedTarget) &&
          !mutation.current
        )
          setOpen(false);
      }}
    >
      <label htmlFor={id}>{label}</label>
      <div className="library-taxonomy-input">
        <input
          id={id}
          type="text"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={open && ready}
          aria-controls={open && ready ? listbox : undefined}
          aria-activedescendant={
            open && active >= 0 && items[active]
              ? listbox + "-" + active
              : undefined
          }
          placeholder={searchHint(searchByCode ? "taxonomy" : kind)}
          title={searchHint(searchByCode ? "taxonomy" : kind)}
          maxLength={100}
          autoComplete="off"
          disabled={!ready}
          readOnly={creating}
          value={open ? query : (selected?.name ?? "")}
          onClick={openList}
          onChange={(event) => {
            if (selected) onSelect(undefined);
            setQuery(event.currentTarget.value);
            setOpen(true);
            setWriteError(false);
          }}
          onCompositionStart={() => {
            editing.current = true;
          }}
          onCompositionEnd={() => {
            editing.current = false;
            setRetry((n) => n + 1);
          }}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return;
            if (event.key === "Escape" && open) {
              event.preventDefault();
              if (!creating) setOpen(false);
            } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              event.preventDefault();
              if (!open) {
                openList();
                return;
              }
              if (!items.length) return;
              const next =
                active < 0
                  ? event.key === "ArrowDown"
                    ? 0
                    : items.length - 1
                  : (active +
                      (event.key === "ArrowDown" ? 1 : -1) +
                      items.length) %
                    items.length;
              setActive(next);
              document
                .getElementById(listbox + "-" + next)
                ?.scrollIntoView({ block: "nearest" });
            } else if (event.key === "Enter" && open) {
              event.preventDefault();
              if (active >= 0 && items[active] && !creating)
                select(items[active]);
            }
          }}
        />
        {selected && (
          <button
            type="button"
            aria-label={label + " · " + copy.clear}
            onClick={clear}
            disabled={!ready || creating}
          >
            <X aria-hidden="true" />
          </button>
        )}
        <button
          type="button"
          aria-label={label}
          tabIndex={-1}
          disabled={!ready || creating}
          onClick={() => {
            if (open) setOpen(false);
            else {
              openList();
              input.current?.focus();
            }
          }}
        >
          <ChevronDown aria-hidden="true" />
        </button>
      </div>
      {open && ready && (
        <div className="library-taxonomy-popover">
          <ul
            id={listbox}
            role="listbox"
            aria-label={label}
            aria-busy={loading}
          >
            {items.map((option, index) => (
              <li
                key={option.id}
                id={listbox + "-" + index}
                role="option"
                aria-selected={active === index}
                onPointerDown={(event) => event.preventDefault()}
                onClick={() => !creating && select(option)}
                dir="auto"
              >
                {option.name}
              </li>
            ))}
          </ul>
          {loading && <RobotLoading compact label={t("正在讀取模型…")} />}
          {!loading && failed && (
            <div className="library-taxonomy-feedback">
              <p role="alert">{copy.failed}</p>
              <button type="button" onClick={() => setRetry((n) => n + 1)}>
                {t("重試")}
              </button>
            </div>
          )}
          {!loading && !failed && !items.length && (
            <p role="status">{copy.empty}</p>
          )}
          {canAdd && (
            <button
              type="button"
              className="library-taxonomy-add"
              disabled={creating}
              onClick={() => void add()}
            >
              <Plus aria-hidden="true" /> {copy.add} <bdi>{term}</bdi>
            </button>
          )}
          {writeError && <p role="alert">{copy.createFailed}</p>}
        </div>
      )}
    </div>
  );
}
