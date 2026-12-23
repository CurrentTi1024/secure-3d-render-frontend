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

export const libraryVisibilityMessages = {
  "zh-TW": ["包含未公開模型", "已公開", "取消公開"],
  "en-US": ["Include unpublished models", "Published", "Unpublish"],
  "ja-JP": ["未公開モデルを含める", "公開済み", "公開を取り消す"],
  "ko-KR": ["미공개 모델 포함", "게시됨", "게시 취소"],
  "vi-VN": ["Bao gồm mô hình chưa công bố", "Đã công bố", "Hủy công bố"],
  "th-TH": ["รวมโมเดลที่ยังไม่เผยแพร่", "เผยแพร่แล้ว", "ยกเลิกการเผยแพร่"],
  "id-ID": [
    "Sertakan model yang belum dipublikasikan",
    "Dipublikasikan",
    "Batalkan publikasi",
  ],
  "hi-IN": ["अप्रकाशित मॉडल शामिल करें", "प्रकाशित", "प्रकाशन हटाएँ"],
  "ar-SA": ["تضمين النماذج غير المنشورة", "منشور", "إلغاء النشر"],
  "fr-FR": ["Inclure les modèles non publiés", "Publié", "Dépublier"],
  "de-DE": [
    "Unveröffentlichte Modelle einbeziehen",
    "Veröffentlicht",
    "Veröffentlichung aufheben",
  ],
  "es-ES": [
    "Incluir modelos no publicados",
    "Publicado",
    "Retirar publicación",
  ],
  "pt-BR": [
    "Incluir modelos não publicados",
    "Publicado",
    "Cancelar publicação",
  ],
  "it-IT": [
    "Includi modelli non pubblicati",
    "Pubblicato",
    "Annulla pubblicazione",
  ],
  "nl-NL": [
    "Niet-gepubliceerde modellen opnemen",
    "Gepubliceerd",
    "Publicatie intrekken",
  ],
  "pl-PL": [
    "Uwzględnij nieopublikowane modele",
    "Opublikowano",
    "Cofnij publikację",
  ],
  "tr-TR": [
    "Yayımlanmamış modelleri dahil et",
    "Yayımlandı",
    "Yayından kaldır",
  ],
  "ru-RU": [
    "Включить неопубликованные модели",
    "Опубликовано",
    "Снять с публикации",
  ],
} as const satisfies Record<Locale, readonly [string, string, string]>;
