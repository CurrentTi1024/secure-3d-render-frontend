import type { CatalogVendor } from "../../shared/types";
import { t } from "../../i18n/locale";
import { vendorLabels } from "./vendor-labels";
import "./vendor-filter.css";

export function VendorFilter({
  choices,
  allChoices,
  allCount,
  selected,
  loading = false,
  onChange,
}: {
  choices: readonly CatalogVendor[];
  allChoices: readonly CatalogVendor[];
  selected: readonly string[];
  allCount?: number;
  loading?: boolean;
  onChange: (ids: string[]) => void;
}) {
  const { label, all, empty, unclassified } = vendorLabels();
  const options = new Map(choices.map((vendor) => [vendor.id, vendor]));
  const names = new Map(allChoices.map((vendor) => [vendor.id, vendor]));
  for (const id of selected) {
    if (!options.has(id)) options.set(id, names.get(id) ?? { id, name: id });
  }
  return (
    <div
      className="vendor-filter"
      role="group"
      aria-label={label}
      aria-busy={loading}
    >
      <span className="vendor-filter-heading">{label}</span>
      <div className="vendor-filter-options">
        <button
          type="button"
          aria-pressed={!selected.length}
          onClick={() => onChange([])}
        >
          <span>{all}</span>
          {allCount !== undefined && (
            <span className="vendor-count">{allCount}</span>
          )}
        </button>
        {Array.from(options).map(([id, { name, count }]) => {
          const checked = selected.includes(id);
          return (
            <button
              key={id}
              type="button"
              aria-pressed={checked}
              onClick={() =>
                onChange(
                  checked
                    ? selected.filter((value) => value !== id)
                    : [...selected, id],
                )
              }
            >
              <span dir="auto">
                {id === "unclassified" ? unclassified : name}
              </span>
              {count !== undefined && (
                <span className="vendor-count">{count}</span>
              )}
            </button>
          );
        })}
        {!options.size && (
          <span className="vendor-filter-empty">
            {loading ? t("正在讀取模型…") : empty}
          </span>
        )}
      </div>
    </div>
  );
}
