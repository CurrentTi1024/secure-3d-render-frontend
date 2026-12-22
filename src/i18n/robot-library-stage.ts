import type { Locale } from "./locale";

export const robotLibraryStageMessages = {
  "zh-TW": ["尚未公開", "公開"],
  "en-US": ["Not published yet", "Publish"],
  "ja-JP": ["未公開", "公開する"],
  "ko-KR": ["아직 공개되지 않음", "공개"],
  "vi-VN": ["Chưa công bố", "Công bố"],
  "th-TH": ["ยังไม่ได้เผยแพร่", "เผยแพร่"],
  "id-ID": ["Belum dipublikasikan", "Publikasikan"],
  "hi-IN": ["अभी प्रकाशित नहीं हुआ", "प्रकाशित करें"],
  "ar-SA": ["لم يُنشر بعد", "نشر"],
  "fr-FR": ["Pas encore publié", "Publier"],
  "de-DE": ["Noch nicht veröffentlicht", "Veröffentlichen"],
  "es-ES": ["Aún no publicado", "Publicar"],
  "pt-BR": ["Ainda não publicado", "Publicar"],
  "it-IT": ["Non ancora pubblicato", "Pubblica"],
  "nl-NL": ["Nog niet gepubliceerd", "Publiceren"],
  "pl-PL": ["Jeszcze nie opublikowano", "Opublikuj"],
  "tr-TR": ["Henüz yayımlanmadı", "Yayımla"],
  "ru-RU": ["Ещё не опубликовано", "Опубликовать"],
} as const satisfies Record<Locale, readonly [string, string]>;
