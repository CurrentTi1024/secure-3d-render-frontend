import { ChevronDown, Globe2 } from "lucide-react";
import { changeLanguage, locale, locales, t } from "./locale";
import "./locale.css";

export function LocaleSelect({ blocked = false }: { blocked?: boolean }) {
  const label = locales.find(([id]) => id === locale)?.[1];
  return (
    <div className="workshop-locale">
      <Globe2 className="workshop-locale-globe" aria-hidden="true" />
      <select
        className="workshop-locale-select"
        disabled={blocked}
        title={t("介面語言") + ": " + label}
        aria-label={t("介面語言")}
        value={locale}
        onChange={(event) => changeLanguage(event.target.value)}
      >
        {locales.map(([id, label]) => (
          <option key={id} value={id} lang={id}>
            {label}
          </option>
        ))}
      </select>
      <ChevronDown className="workshop-locale-chevron" aria-hidden="true" />
    </div>
  );
}
