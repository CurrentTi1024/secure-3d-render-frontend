import { searchHint } from "../../i18n/search-hints";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Check, ChevronDown, Factory, Search, Shapes, X } from "lucide-react";
import { locale, t } from "../../i18n/locale";
import { SegmentedControl } from "../../shared/SegmentedControl";
import { vendorLabels } from "./vendor-labels";
import type { Locale } from "../../i18n/locale";
import "./library-browse-filters.css";

type FacetChoice = { id: string; name: string; count?: number };
const words: Record<Locale, readonly [string, string, string]> = {
  "zh-TW": ["更多分類", "清除篩選", "找到 {n} 個模型"],
  "en-US": ["More categories", "Reset filters", "{n} models found"],
  "ja-JP": ["その他の分類", "絞り込みを解除", "{n} 件のモデル"],
  "ko-KR": ["더 많은 분류", "필터 초기화", "모델 {n}개"],
  "vi-VN": ["Thêm danh mục", "Xóa bộ lọc", "Tìm thấy {n} mô hình"],
  "th-TH": ["หมวดหมู่เพิ่มเติม", "ล้างตัวกรอง", "พบ {n} โมเดล"],
  "id-ID": ["Kategori lainnya", "Atur ulang filter", "{n} model ditemukan"],
  "hi-IN": ["और श्रेणियाँ", "फ़िल्टर हटाएँ", "{n} मॉडल मिले"],
  "ar-SA": [
    "المزيد من الفئات",
    "إعادة ضبط عوامل التصفية",
    "تم العثور على {n} نموذج",
  ],
  "fr-FR": [
    "Plus de catégories",
    "Réinitialiser les filtres",
    "{n} modèles trouvés",
  ],
  "de-DE": [
    "Weitere Kategorien",
    "Filter zurücksetzen",
    "{n} Modelle gefunden",
  ],
  "es-ES": ["Más categorías", "Restablecer filtros", "{n} modelos encontrados"],
  "pt-BR": ["Mais categorias", "Redefinir filtros", "{n} modelos encontrados"],
  "it-IT": ["Altre categorie", "Reimposta filtri", "{n} modelli trovati"],
  "nl-NL": ["Meer categorieën", "Filters wissen", "{n} modellen gevonden"],
  "pl-PL": ["Więcej kategorii", "Wyczyść filtry", "Znaleziono {n} modeli"],
  "tr-TR": ["Daha fazla kategori", "Filtreleri sıfırla", "{n} model bulundu"],
  "ru-RU": ["Ещё категории", "Сбросить фильтры", "Найдено моделей: {n}"],
};
type PickerProps = {
  kind: "category" | "vendor";
  label: string;
  summary: string;
  options: readonly FacetChoice[];
  selected: readonly string[];
  allLabel: string;
  allCount?: number;
  summaryCount?: number;
  empty: string;
  loading: boolean;
  multiple?: boolean;
  onChange: (ids: string[]) => void;
  icon: ReactNode;
};
function FacetPicker(p: PickerProps) {
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  function close(returnFocus = false) {
    setOpen(false);
    setQuery("");
    if (returnFocus) trigger.current?.focus();
  }
  useEffect(() => {
    if (!open) return;
    input.current?.focus();
    function outside(e: PointerEvent) {
      if (!root.current?.contains(e.target as Node)) close();
    }
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);
  const q = query.trim().normalize("NFKC").toLocaleLowerCase();
  const options = p.options.filter((f) =>
    f.name.normalize("NFKC").toLocaleLowerCase().includes(q),
  );
  return (
    <div
      className={"library-facet-picker library-facet-picker-" + p.kind}
      ref={root}
      onKeyDown={(e) => {
        if (open && e.key === "Escape") {
          e.preventDefault();
          close(true);
        }
      }}
    >
      <button
        type="button"
        ref={trigger}
        className="library-facet-trigger"
        data-testid={p.kind + "-facet-trigger"}
        aria-label={
          p.label +
          ": " +
          p.summary +
          (p.summaryCount === undefined
            ? ""
            : " · " +
              words[locale][2].replace(
                "{n}",
                new Intl.NumberFormat(locale).format(p.summaryCount),
              ))
        }
        aria-expanded={open}
        aria-controls={id}
        data-selected={p.selected.length > 0}
        onClick={() => (open ? close() : setOpen(true))}
      >
        {p.icon}
        <span className="library-facet-trigger-label">{p.summary}</span>
        {p.summaryCount !== undefined && (
          <span className="library-facet-number">{p.summaryCount}</span>
        )}
        <ChevronDown size={16} aria-hidden="true" />
      </button>
      {open && (
        <div
          id={id}
          className="library-facet-popover"
          role="group"
          aria-label={p.label}
        >
          <div className="library-facet-search">
            <Search size={16} aria-hidden="true" />
            <input
              ref={input}
              type="search"
              aria-label={p.label + " " + t("搜尋")}
              placeholder={searchHint(p.kind)}
              title={searchHint(p.kind)}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <div
            className={
              "library-facet-options " +
              (p.kind === "vendor"
                ? "vendor-filter-options"
                : "category-filter-options")
            }
            aria-busy={p.loading}
          >
            <button
              type="button"
              aria-pressed={!p.selected.length}
              disabled={p.loading}
              onClick={() => {
                p.onChange([]);
                if (!p.multiple) close(true);
              }}
            >
              <span>{p.allLabel}</span>
              <span className="library-facet-option-right">
                {p.allCount !== undefined && (
                  <span className="vendor-count">{p.allCount}</span>
                )}
                {!p.selected.length && <Check size={15} aria-hidden="true" />}
              </span>
            </button>
            {options.map((f) => {
              const checked = p.selected.includes(f.id);
              return (
                <button
                  type="button"
                  key={f.id}
                  aria-pressed={checked}
                  disabled={p.loading}
                  onClick={() => {
                    p.onChange(
                      p.multiple
                        ? checked
                          ? p.selected.filter((x) => x !== f.id)
                          : [...p.selected, f.id]
                        : [f.id],
                    );
                    if (!p.multiple) close(true);
                  }}
                >
                  <span dir="auto">{f.name}</span>
                  <span className="library-facet-option-right">
                    {f.count !== undefined && (
                      <span className="vendor-count">{f.count}</span>
                    )}
                    {checked && <Check size={15} aria-hidden="true" />}
                  </span>
                </button>
              );
            })}
            {options.length === 0 && (
              <p className="library-facet-empty">
                {p.loading ? t("載入中…") : p.empty}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
export function LibraryBrowseFilters(p: {
  query: string;
  search: string;
  category?: string;
  vendorIds: readonly string[];
  categories: readonly FacetChoice[];
  categoryCount?: number;
  vendors: readonly FacetChoice[];
  vendorCount?: number;
  total?: number;
  loading: boolean;
  onQuery: (value: string) => void;
  onSearch: () => void;
  onCategory: (id?: string) => void;
  onVendors: (ids: string[]) => void;
  onReset: () => void;
  footer: ReactNode;
}) {
  const [more, reset, found] = words[locale];
  const vendor = vendorLabels();
  // Short quick choices on the first line; the complete list remains searchable.
  const quick =
    p.categories.length <= 6
      ? p.categories.slice()
      : p.categories
          .filter((f) => f.count === undefined || f.count > 0)
          .slice(0, 6);
  const selectedCategory = p.categories.find((f) => f.id === p.category);
  if (selectedCategory && !quick.some((f) => f.id === selectedCategory.id))
    quick.splice(Math.min(quick.length, 5), 1, selectedCategory);
  const selectedVendors = p.vendorIds.map(
    (id) => p.vendors.find((f) => f.id === id)?.name ?? id,
  );
  const vendorSummary =
    selectedVendors.length === 0
      ? vendor.all
      : selectedVendors.slice(0, 2).join(" · ") +
        (selectedVendors.length > 2 ? " +" + (selectedVendors.length - 2) : "");
  const active = Boolean(
    p.search || p.query || p.category || p.vendorIds.length,
  );
  return (
    <div className="stage-library-filter-panel library-browse">
      <div className="library-browse-category">
        <span className="library-browse-category-label">
          <Shapes size={17} aria-hidden="true" />
          {t("模型類型")}
        </span>
        <SegmentedControl
          className="library-category-filter library-filters library-facet-counts"
          label={t("標準庫分類")}
          value={p.category ?? "all"}
          options={[
            { value: "all", label: t("全部"), count: p.categoryCount },
            ...quick.map((f) => ({
              value: f.id,
              label: f.name,
              count: f.count,
            })),
          ]}
          onChange={(id) => p.onCategory(id === "all" ? undefined : id)}
        />
        {p.categories.length > quick.length && (
          <FacetPicker
            kind="category"
            label={t("標準庫分類")}
            summary={more}
            options={p.categories}
            selected={p.category ? [p.category] : []}
            allLabel={t("全部")}
            allCount={p.categoryCount}
            empty={t("沒有匹配的模型")}
            loading={p.loading}
            onChange={(ids) => p.onCategory(ids[0])}
            icon={<Shapes size={16} aria-hidden="true" />}
          />
        )}
      </div>
      <div className="library-browse-primary">
        <FacetPicker
          kind="vendor"
          label={vendor.label}
          summary={vendorSummary}
          options={p.vendors}
          selected={p.vendorIds}
          allLabel={vendor.all}
          allCount={p.vendorCount}
          summaryCount={p.total}
          empty={vendor.empty}
          loading={p.loading}
          multiple
          onChange={p.onVendors}
          icon={<Factory size={17} aria-hidden="true" />}
        />
        <form
          className="stage-catalog-search"
          onSubmit={(e) => {
            e.preventDefault();
            p.onSearch();
          }}
        >
          <label className="workspace-search">
            <Search aria-hidden="true" />
            <input
              type="search"
              aria-label={searchHint("model")}
              placeholder={searchHint("model")}
              title={searchHint("model")}
              value={p.query}
              maxLength={128}
              onChange={(e) => p.onQuery(e.target.value)}
            />
          </label>
          <button type="submit" className="library-browse-submit">
            {t("搜尋")}
          </button>
        </form>
      </div>
      <div className="library-browse-footer">
        <div className="library-browse-secondary">{p.footer}</div>
        <div className="library-browse-summary">
          <span role="status">
            {p.total === undefined
              ? p.loading
                ? t("載入中…")
                : ""
              : found.replace(
                  "{n}",
                  new Intl.NumberFormat(locale).format(p.total),
                )}
          </span>
          {active && (
            <button
              className="library-browse-reset"
              type="button"
              onClick={p.onReset}
            >
              <X size={14} aria-hidden="true" />
              {reset}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
