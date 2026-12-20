import { ChevronDown } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import type { CatalogVendor } from "../../shared/types";
import { vendorLabels } from "./vendor-labels";
import "./vendor-filter.css";

export function VendorFilter({
  choices,
  selected,
  onChange,
}: {
  choices: readonly CatalogVendor[];
  selected: readonly string[];
  onChange: (ids: string[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const { label, all, clear, empty, unclassified } = vendorLabels();
  const count = selected.length;

  useEffect(() => {
    if (!open) return;
    const dismissOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !root.current?.contains(event.target))
        setOpen(false);
    };
    document.addEventListener("pointerdown", dismissOutside);
    return () => document.removeEventListener("pointerdown", dismissOutside);
  }, [open]);

  // Retain a removable selected filter if its vendor is withdrawn mid-session.
  const known = new Set(choices.map((vendor) => vendor.id));
  const options = [
    ...choices,
    ...selected.filter((id) => !known.has(id)).map((id) => ({ id, name: id })),
  ];

  return (
    <div
      ref={root}
      className="vendor-filter"
      onBlur={(event) => {
        if (
          event.relatedTarget &&
          !event.currentTarget.contains(event.relatedTarget)
        )
          setOpen(false);
      }}
      onKeyDown={(event) => {
        if (!open || event.key !== "Escape") return;
        event.preventDefault();
        event.stopPropagation();
        setOpen(false);
        trigger.current?.focus();
      }}
    >
      <button
        ref={trigger}
        type="button"
        className="vendor-filter-trigger"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen(!open)}
      >
        <span>{label}</span>
        {count > 0 && <span className="vendor-filter-count">{count}</span>}
        <ChevronDown aria-hidden="true" />
      </button>
      {open && (
        <div id={id} className="vendor-filter-popover">
          <div className="vendor-filter-heading">
            <span>{count ? label : all}</span>
            <button
              type="button"
              className="vendor-filter-clear"
              aria-disabled={!count}
              onClick={() => count && onChange([])}
            >
              {clear}
            </button>
          </div>
          {options.length ? (
            <div
              className="vendor-filter-options"
              role="group"
              aria-label={label}
            >
              {options.map((vendor) => {
                const checked = selected.includes(vendor.id);
                return (
                  <label key={vendor.id}>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        onChange(
                          checked
                            ? selected.filter((id) => id !== vendor.id)
                            : [...selected, vendor.id],
                        )
                      }
                    />
                    <span dir="auto">
                      {vendor.id === "unclassified"
                        ? unclassified
                        : vendor.name}
                    </span>
                  </label>
                );
              })}
            </div>
          ) : (
            <p className="vendor-filter-empty">{empty}</p>
          )}
        </div>
      )}
    </div>
  );
}
