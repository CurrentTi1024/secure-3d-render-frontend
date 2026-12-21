import { locale, type Locale } from "../i18n/locale";

const labels: Record<Locale, string> = {
  "zh-TW": "每頁顯示",
  "en-US": "Items per page",
  "ja-JP": "1 ページの表示件数",
  "ko-KR": "페이지당 항목 수",
  "vi-VN": "Số mục mỗi trang",
  "th-TH": "รายการต่อหน้า",
  "id-ID": "Item per halaman",
  "hi-IN": "प्रति पृष्ठ आइटम",
  "ar-SA": "العناصر في كل صفحة",
  "fr-FR": "Éléments par page",
  "de-DE": "Einträge pro Seite",
  "es-ES": "Elementos por página",
  "pt-BR": "Itens por página",
  "it-IT": "Elementi per pagina",
  "nl-NL": "Items per pagina",
  "pl-PL": "Pozycji na stronę",
  "tr-TR": "Sayfa başına öğe",
  "ru-RU": "Элементов на странице",
};
export const pageSizeLabel = () => labels[locale];
