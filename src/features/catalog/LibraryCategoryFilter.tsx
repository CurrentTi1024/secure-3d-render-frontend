import { t } from "../../i18n/locale";
import { SegmentedControl } from "../../shared/SegmentedControl";
import {
  mergeLibraryCategories,
  type TaxonomyOption,
  type LibraryFilterCategory,
} from "../../shared/library-taxonomy";
import { libraryCategoryLabel } from "./library-category-labels";
import "./library-category-filter.css";

export function LibraryCategoryFilter({
  value,
  categories,
  onChange,
}: {
  value?: LibraryFilterCategory;
  categories?: readonly TaxonomyOption[];
  onChange: (value?: LibraryFilterCategory) => void;
}) {
  return (
    <SegmentedControl<"all" | LibraryFilterCategory>
      className="library-category-filter library-filters"
      label={t("標準庫分類")}
      value={value ?? "all"}
      options={[
        { value: "all", label: t("全部") },
        ...mergeLibraryCategories(categories).map(({ id, name }) => ({
          value: id,
          label: libraryCategoryLabel(id, name),
        })),
      ]}
      onChange={(selected) =>
        onChange(selected === "all" ? undefined : selected)
      }
    />
  );
}
