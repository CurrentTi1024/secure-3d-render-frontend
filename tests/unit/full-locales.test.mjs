import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { fullWestA } from "../../src/i18n/full-west-a.ts";
import { fullLatin } from "../../src/i18n/full-latin.ts";
import { fullEast } from "../../src/i18n/full-east.ts";
import { fullSouth } from "../../src/i18n/full-south.ts";
import { fullCentral } from "../../src/i18n/full-central.ts";
import { fullMena } from "../../src/i18n/full-mena.ts";
import { archiveImportMessages } from "../../src/i18n/archive-imports.ts";
import { importMessages } from "../../src/i18n/imports.ts";
import { asia } from "../../src/i18n/core-asia.ts";
import { west } from "../../src/i18n/core-west.ts";
import { english } from "../../src/i18n/en-US.ts";
import { extendedAsia } from "../../src/i18n/extended-asia.ts";
import { extendedWest } from "../../src/i18n/extended-west.ts";
import { editorToolMessages } from "../../src/i18n/editor-tools.ts";
import { MODEL_FILE_FORMATS } from "../../src/shared/model-names.ts";

test("all 16 regional supplemental packs localize 291 exact messages and preserve placeholders", () => {
  const packs = {
    ...fullWestA,
    ...fullLatin,
    ...fullEast,
    ...fullSouth,
    ...fullCentral,
    ...fullMena,
  };
  assert.equal(Object.keys(packs).length, 16);
  const keys = Object.keys(packs["de-DE"]).sort();
  assert.equal(keys.length, 291);
  const slots = (s) => [...s.matchAll(/\{(\d+)\}/gu)].map((x) => x[1]).sort();
  for (const [locale, pack] of Object.entries(packs)) {
    assert.deepEqual(Object.keys(pack).sort(), keys, locale);
    for (const key of keys) {
      assert.ok(pack[key].trim(), locale + " " + key);
      assert.deepEqual(slots(pack[key]), slots(key), locale + " " + key);
    }
    assert.equal(Object.keys(importMessages[locale]).length, 5, locale);
    const importTip =
      "請上傳包含多個模型的組裝檔，例如已組裝好的機械手臂與夾爪。";
    assert.ok(
      importMessages[locale][importTip]?.trim(),
      locale + " assembly import tip",
    );
  }
});

test("archive import guidance and validation are complete for all 17 translated locales", () => {
  const keys = Object.keys(archiveImportMessages["en-US"]).sort();
  assert.equal(keys.length, 4);
  assert.equal(Object.keys(archiveImportMessages).length, 17);
  for (const [locale, pack] of Object.entries(archiveImportMessages)) {
    assert.deepEqual(Object.keys(pack).sort(), keys, locale);
    for (const key of keys) {
      assert.match(pack[key], /ZIP/u);
      assert.match(pack[key], /\b7z\b/u);
      if (key.includes("32 MiB")) assert.match(pack[key], /32 MiB/u);
    }
  }
});

test("all 18 locales have copy for the import dialog without English fallback", () => {
  const keys = new Set([
    MODEL_FILE_FORMATS,
    "請選擇 32 MiB 以內的 GLB、URDF、ZIP 或 7z 檔案。",
    "關閉",
  ]);
  for (const path of [
    "../../src/features/catalog/ImportModelDialog.tsx",
    "../../src/shared/ModelNameField.tsx",
  ]) {
    const source = readFileSync(new URL(path, import.meta.url), "utf8");
    for (const [, key] of source.matchAll(/\bt\(\s*"([^"]+)"\s*,?\s*\)/gu))
      keys.add(key);
  }
  assert.ok(
    keys.size >= 24,
    "The dialog's translated messages were not collected",
  );
  const locales = ["zh-TW", ...Object.keys(archiveImportMessages)];
  assert.equal(locales.length, 18);
  const packs = [
    importMessages,
    editorToolMessages,
    archiveImportMessages,
    { ...west, ...asia, "en-US": english },
    { ...extendedWest, ...extendedAsia },
    {
      ...fullWestA,
      ...fullLatin,
      ...fullEast,
      ...fullSouth,
      ...fullCentral,
      ...fullMena,
    },
  ];
  for (const locale of locales) {
    for (const key of keys) {
      const copy =
        locale === "zh-TW"
          ? key
          : packs.find((p) => p[locale]?.[key])?.[locale][key];
      assert.ok(copy?.trim(), `${locale}: ${key}`);
    }
  }
});

test("Text to CAD has a concise Description label in all 18 locales", () => {
  const regional = {
    ...fullWestA,
    ...fullLatin,
    ...fullEast,
    ...fullSouth,
    ...fullCentral,
    ...fullMena,
  };
  const copies = {
    "zh-TW": "描述",
    "en-US": english["描述"],
    ...Object.fromEntries(
      Object.entries(regional).map(([locale, dict]) => [locale, dict["描述"]]),
    ),
  };
  assert.deepEqual(copies, {
    "zh-TW": "描述",
    "en-US": "Description",
    "ja-JP": "説明",
    "ko-KR": "설명",
    "vi-VN": "Mô tả",
    "th-TH": "คำอธิบาย",
    "id-ID": "Deskripsi",
    "hi-IN": "विवरण",
    "ar-SA": "الوصف",
    "fr-FR": "Description",
    "de-DE": "Beschreibung",
    "es-ES": "Descripción",
    "pt-BR": "Descrição",
    "it-IT": "Descrizione",
    "nl-NL": "Beschrijving",
    "pl-PL": "Opis",
    "tr-TR": "Açıklama",
    "ru-RU": "Описание",
  });
});
