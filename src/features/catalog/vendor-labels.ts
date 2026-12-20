import { locale, type Locale } from "../../i18n/locale";

const words: Record<Locale, readonly [string, string, string, string]> = {
  "zh-TW": ["廠商", "所有廠商", "清除選擇", "目前沒有可選的廠商"],
  "en-US": [
    "Vendors",
    "All vendors",
    "Clear selection",
    "No vendors available",
  ],
  "ja-JP": [
    "メーカー",
    "すべてのメーカー",
    "選択を解除",
    "選べるメーカーがありません",
  ],
  "ko-KR": [
    "제조사",
    "모든 제조사",
    "선택 해제",
    "선택할 수 있는 제조사가 없습니다",
  ],
  "vi-VN": ["Hãng", "Tất cả hãng", "Bỏ lựa chọn", "Không có hãng để chọn"],
  "th-TH": [
    "ผู้ผลิต",
    "ผู้ผลิตทั้งหมด",
    "ล้างการเลือก",
    "ไม่มีผู้ผลิตให้เลือก",
  ],
  "id-ID": [
    "Produsen",
    "Semua produsen",
    "Hapus pilihan",
    "Tidak ada produsen yang tersedia",
  ],
  "hi-IN": [
    "निर्माता",
    "सभी निर्माता",
    "चयन हटाएँ",
    "कोई निर्माता उपलब्ध नहीं है",
  ],
  "ar-SA": [
    "الشركات المصنّعة",
    "كل الشركات المصنّعة",
    "مسح الاختيار",
    "لا توجد شركات مصنّعة متاحة",
  ],
  "fr-FR": [
    "Fabricants",
    "Tous les fabricants",
    "Effacer la sélection",
    "Aucun fabricant disponible",
  ],
  "de-DE": [
    "Hersteller",
    "Alle Hersteller",
    "Auswahl löschen",
    "Keine Hersteller verfügbar",
  ],
  "es-ES": [
    "Fabricantes",
    "Todos los fabricantes",
    "Borrar selección",
    "No hay fabricantes disponibles",
  ],
  "pt-BR": [
    "Fabricantes",
    "Todos os fabricantes",
    "Limpar seleção",
    "Nenhum fabricante disponível",
  ],
  "it-IT": [
    "Produttori",
    "Tutti i produttori",
    "Cancella selezione",
    "Nessun produttore disponibile",
  ],
  "nl-NL": [
    "Fabrikanten",
    "Alle fabrikanten",
    "Selectie wissen",
    "Geen fabrikanten beschikbaar",
  ],
  "pl-PL": [
    "Producenci",
    "Wszyscy producenci",
    "Wyczyść wybór",
    "Brak dostępnych producentów",
  ],
  "tr-TR": [
    "Üreticiler",
    "Tüm üreticiler",
    "Seçimi temizle",
    "Seçilebilecek üretici yok",
  ],
  "ru-RU": [
    "Производители",
    "Все производители",
    "Снять выбор",
    "Нет доступных производителей",
  ],
};

const unclassifiedNames: Record<Locale, string> = {
  "zh-TW": "未指定廠商",
  "en-US": "Unspecified vendor",
  "ja-JP": "メーカー未記載",
  "ko-KR": "제조사 미표기",
  "vi-VN": "Chưa rõ hãng",
  "th-TH": "ไม่ระบุผู้ผลิต",
  "id-ID": "Produsen tidak disebutkan",
  "hi-IN": "निर्माता नहीं बताया गया",
  "ar-SA": "الشركة المصنّعة غير محددة",
  "fr-FR": "Fabricant non renseigné",
  "de-DE": "Kein Hersteller angegeben",
  "es-ES": "Fabricante sin especificar",
  "pt-BR": "Fabricante não informado",
  "it-IT": "Produttore non specificato",
  "nl-NL": "Fabrikant niet vermeld",
  "pl-PL": "Nie podano producenta",
  "tr-TR": "Üretici belirtilmemiş",
  "ru-RU": "Производитель не указан",
};

export function vendorLabels() {
  const [label, all, clear, empty] = words[locale];
  return { label, all, clear, empty, unclassified: unclassifiedNames[locale] };
}
