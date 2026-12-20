import { t } from "../../i18n/locale";
import { SegmentedControl } from "../../shared/SegmentedControl";
import {
  libraryFilterCategories,
  type LibraryFilterCategory,
} from "../../shared/library-taxonomy";
import { libraryCategoryLabel } from "./library-category-labels";
import "./library-category-filter.css";

export function LibraryCategoryFilter({
  value,
  onChange,
}: {
  value?: LibraryFilterCategory;
  onChange: (value?: LibraryFilterCategory) => void;
}) {
  return (
    <SegmentedControl<"all" | LibraryFilterCategory>
      className="library-category-filter library-filters"
      label={t("標準庫分類")}
      value={value ?? "all"}
      options={[
        { value: "all", label: t("全部") },
        ...libraryFilterCategories.map((category) => ({
          value: category,
          label: libraryCategoryLabel(category),
        })),
      ]}
      onChange={(selected) =>
        onChange(selected === "all" ? undefined : selected)
      }
    />
  );
}
