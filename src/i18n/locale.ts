import { textPromptMessages } from "./text-prompt";
import { previewMessages } from "./preview-views";
import { workshopMessages } from "./workshop";
import { readOnlyMessages } from "./workspace-readonly";
import { workspaceScopeMessages } from "./workspace-scope";
import { generationQueueMessages } from "./generation-queue";
import { editorToolMessages } from "./editor-tools";
import { workbenchFixMessages } from "./workbench-fixes";
import { surfaceCutMessages } from "./surface-cut";
import { importMessages } from "./imports";
import { archiveImportMessages } from "./archive-imports";
import { west } from "./core-west";
import { asia } from "./core-asia";
import { english } from "./en-US";
import { extendedWest } from "./extended-west";
import { extendedAsia } from "./extended-asia";

export const locales = [
  ["zh-TW", "繁體中文（台灣）"],
  ["en-US", "English (US)"],
  ["ja-JP", "日本語"],
  ["ko-KR", "한국어"],
  ["vi-VN", "Tiếng Việt"],
  ["th-TH", "ไทย"],
  ["id-ID", "Bahasa Indonesia"],
  ["hi-IN", "हिन्दी"],
  ["ar-SA", "العربية"],
  ["fr-FR", "Français"],
  ["de-DE", "Deutsch"],
  ["es-ES", "Español"],
  ["pt-BR", "Português (Brasil)"],
  ["it-IT", "Italiano"],
  ["nl-NL", "Nederlands"],
  ["pl-PL", "Polski"],
  ["tr-TR", "Türkçe"],
  ["ru-RU", "Русский"],
] as const;
export type Locale = (typeof locales)[number][0];
export const defaultLocale = "zh-TW" satisfies Locale;
const storageKey = "workshop.locale.v1";
const bundles: Partial<Record<Locale, Readonly<Record<string, string>>>> = {
  ...west,
  ...asia,
  "en-US": english,
};
const extended: Partial<Record<Locale, Readonly<Record<string, string>>>> = {
  ...extendedWest,
  ...extendedAsia,
};
const supported = (value?: string | null): value is Locale =>
  locales.some(([code]) => code === value);

function bootLocale(): Locale {
  if (typeof window === "undefined") return defaultLocale;
  const url = new URLSearchParams(window.location.search).get("lang");
  if (supported(url)) {
    // Persist only once the new page actually loads: a cancelled
    // language change must leave the current language preference intact.
    try {
      window.localStorage.setItem(storageKey, url);
    } catch {
      /* Query still sets the language. */
    }
    return url;
  }
  try {
    const saved = window.localStorage.getItem(storageKey);
    if (supported(saved)) return saved;
  } catch {
    /* Storage can be disabled. */
  }
  return defaultLocale;
}
export const locale = bootLocale();

type Dictionary = Readonly<Record<string, string>>;
type RegionPack = Record<string, Readonly<Record<string, Dictionary>>>;
const lazyPacks = import.meta.glob<RegionPack>("./full-*.ts");
const lazyCatalog: Partial<Record<Locale, string>> = {
  "de-DE": "full-west-a",
  "fr-FR": "full-west-a",
  "ru-RU": "full-west-a",
  "es-ES": "full-latin",
  "pt-BR": "full-latin",
  "it-IT": "full-latin",
  "ja-JP": "full-east",
  "ko-KR": "full-east",
  "vi-VN": "full-east",
  "id-ID": "full-south",
  "th-TH": "full-south",
  "hi-IN": "full-south",
  "nl-NL": "full-central",
  "pl-PL": "full-central",
  "ar-SA": "full-mena",
  "tr-TR": "full-mena",
};
let full: Dictionary | undefined;

export async function prepareLanguage() {
  const group = lazyCatalog[locale];
  const load = group ? lazyPacks["./" + group + ".ts"] : undefined;
  if (!load) return;
  try {
    const pack = await load();
    full = Object.values(pack).find((regional) =>
      Object.hasOwn(regional, locale),
    )?.[locale];
  } catch {
    // A stale cached deployment chunk must not prevent opening the workspace.
  }
}

export function configureDocumentLanguage() {
  document.documentElement.lang = locale;
  document.documentElement.dir = locale === "ar-SA" ? "rtl" : "ltr";
}

/** Only a deliberate language switch can discard an unsaved localized draft.
 * This event is separate from beforeunload and ordinary route navigation. */
export const localeChangeEvent = "workshop:locale-change";
export function changeLanguage(code: string) {
  if (!supported(code) || code === locale) return;
  if (!window.dispatchEvent(new Event(localeChangeEvent, { cancelable: true })))
    return;
  const url = new URL(window.location.href);
  url.searchParams.set("lang", code);
  window.location.assign(url);
}

export function t(key: string, values: readonly unknown[] = []): string {
  const local = bundles[locale];
  const more = extended[locale];
  const extra: Dictionary | undefined =
    locale === defaultLocale
      ? undefined
      : {
          ...importMessages[locale],
          ...editorToolMessages[locale],
          ...surfaceCutMessages[locale],
          ...workbenchFixMessages[locale],
          ...archiveImportMessages[locale],
          ...workspaceScopeMessages[locale],
          ...readOnlyMessages[locale],
          ...(previewMessages[locale] as Dictionary),
          ...(textPromptMessages[locale] as Dictionary),
        };
  const translated =
    locale === defaultLocale
      ? key
      : Object.hasOwn(workshopMessages[locale], key)
        ? workshopMessages[locale][key]
        : extra && Object.hasOwn(extra, key)
          ? extra[key]
          : local && Object.hasOwn(local, key)
            ? local[key]
            : more && Object.hasOwn(more, key)
              ? more[key]
              : full && Object.hasOwn(full, key)
                ? full[key]
                : Object.hasOwn(generationQueueMessages[locale], key)
                  ? (generationQueueMessages[locale] as Dictionary)[key]
                  : Object.hasOwn(english, key)
                    ? english[key]
                    : key;
  return translated.replace(/\{(\d+)\}/g, (token, pos: string) =>
    Number(pos) < values.length ? String(values[Number(pos)]) : token,
  );
}
