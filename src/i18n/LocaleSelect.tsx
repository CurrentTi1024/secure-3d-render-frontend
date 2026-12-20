import { useEffect, useRef, useState } from "react";
import { Globe2 } from "lucide-react";
import { changeLanguage, locale, locales, t } from "./locale";
import "./locale.css";

export function LocaleSelect({ blocked = false }: { blocked?: boolean }) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null),
    select = useRef<HTMLSelectElement>(null);
  useEffect(() => {
    if (open) select.current?.focus();
  }, [open]);
  return (
    <div className="workshop-locale">
      <button
        type="button"
        className="workshop-locale-button"
        disabled={blocked}
        ref={button}
        title={t("介面語言")}
        aria-label={t("介面語言")}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <Globe2 aria-hidden="true" />
        <span>{locales.find(([id]) => id === locale)?.[1]}</span>
      </button>
      {open && (
        <div
          className="workshop-locale-popover"
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              setOpen(false);
              button.current?.focus();
            }
          }}
        >
          <select
            ref={select}
            aria-label={t("介面語言")}
            value={locale}
            onChange={(event) => {
              setOpen(false);
              changeLanguage(event.target.value);
            }}
          >
            {locales.map(([id, label]) => (
              <option key={id} value={id} lang={id}>
                {label}
              </option>
            ))}
          </select>
        </div>
      )}
    </div>
  );
}
