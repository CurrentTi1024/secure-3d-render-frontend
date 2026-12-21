import type { CatalogVendor } from "../../shared/types";
import { vendorLabels } from "./vendor-labels";
import "./vendor-filter.css";

export function VendorFilter({
  choices,
  allChoices,
  selected,
  onChange,
}: {
  choices: readonly CatalogVendor[];
  allChoices: readonly CatalogVendor[];
  selected: readonly string[];
  onChange: (ids: string[]) => void;
}) {
  const { label, all, empty, unclassified } = vendorLabels();
  const options = new Map(choices.map((vendor) => [vendor.id, vendor.name]));
  const names = new Map(allChoices.map((vendor) => [vendor.id, vendor.name]));
  for (const id of selected) {
    if (!options.has(id)) options.set(id, names.get(id) ?? id);
  }
  return (
    <div className="vendor-filter" role="group" aria-label={label}>
      <span className="vendor-filter-heading">{label}</span>
      <div className="vendor-filter-options">
        <button
          type="button"
          aria-pressed={!selected.length}
          onClick={() => onChange([])}
        >
          {all}
        </button>
        {Array.from(options, ([id, name]) => {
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
            </button>
          );
        })}
        {!options.size && <span className="vendor-filter-empty">{empty}</span>}
      </div>
    </div>
  );
}
