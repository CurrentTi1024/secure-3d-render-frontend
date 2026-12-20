import { locale, type Locale } from "../../i18n/locale";
import { WorkshopApiError } from "../../shared/request";

const message: Record<Locale, string> = {
  "zh-TW":
    "此預覽的後端版本較舊，不支援這個分類。請開啟新版預覽，重試不會解決。",
  "en-US":
    "This preview uses an older backend that does not support this category. Open the latest preview; retrying will not help.",
  "ja-JP":
    "このプレビューは旧バージョンのサーバーを使用しているため、この分類には対応していません。最新版のプレビューを開いてください。",
  "ko-KR":
    "이 미리보기의 서버는 이전 버전이라 이 분류를 지원하지 않습니다. 최신 미리보기를 여세요.",
  "vi-VN":
    "Máy chủ của bản xem trước này chưa hỗ trợ danh mục này. Hãy mở bản xem trước mới nhất.",
  "th-TH":
    "เซิร์ฟเวอร์ของตัวอย่างนี้เป็นรุ่นเก่าที่ไม่รองรับหมวดหมู่นี้ โปรดเปิดตัวอย่างเวอร์ชันล่าสุด",
  "id-ID":
    "Server pratinjau ini belum mendukung kategori ini. Buka pratinjau versi terbaru.",
  "hi-IN":
    "इस प्रीव्यू का पुराना सर्वर इस श्रेणी को नहीं पहचानता। नया प्रीव्यू खोलें।",
  "ar-SA": "خادم هذه المعاينة قديم ولا يدعم هذه الفئة. افتح أحدث معاينة.",
  "fr-FR":
    "Le serveur de cet aperçu est trop ancien pour cette catégorie. Ouvrez l’aperçu le plus récent.",
  "de-DE":
    "Der Server dieser Vorschau unterstützt diese Kategorie noch nicht. Öffnen Sie die neueste Vorschau.",
  "es-ES":
    "El servidor de esta vista previa no admite esta categoría. Abre la vista previa más reciente.",
  "pt-BR":
    "O servidor desta prévia não oferece suporte a esta categoria. Abra a prévia mais recente.",
  "it-IT":
    "Il server di questa anteprima non supporta questa categoria. Apri l’anteprima più recente.",
  "nl-NL":
    "De server van dit voorbeeld ondersteunt deze categorie niet. Open de nieuwste preview.",
  "pl-PL":
    "Serwer tego podglądu nie obsługuje tej kategorii. Otwórz najnowszy podgląd.",
  "tr-TR":
    "Bu önizlemenin sunucusu bu kategoriyi desteklemiyor. En yeni önizlemeyi açın.",
  "ru-RU":
    "Сервер этой предварительной версии не поддерживает эту категорию. Откройте новую версию.",
};

export function unsupportedLibraryCategory(
  category: string | undefined,
  error: unknown,
) {
  if (
    !category ||
    !["tool", "dexterous_hand", "quadruped", "unclassified"].includes(category)
  )
    return undefined;
  return error instanceof WorkshopApiError && error.code === 422
    ? message[locale]
    : undefined;
}
