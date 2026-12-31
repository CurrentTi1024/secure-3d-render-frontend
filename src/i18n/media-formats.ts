import { locale, type Locale } from "./locale";
const labels: Record<Locale, string> = {
  "zh-TW": "請選擇目前支援的檔案格式：",
  "en-US": "Choose a currently supported file type: ",
  "ja-JP": "現在対応しているファイル形式を選択してください：",
  "ko-KR": "현재 지원되는 파일 형식을 선택하세요: ",
  "vi-VN": "Chọn định dạng tệp hiện được hỗ trợ: ",
  "th-TH": "เลือกประเภทไฟล์ที่รองรับในขณะนี้: ",
  "id-ID": "Pilih jenis file yang saat ini didukung: ",
  "hi-IN": "वर्तमान में समर्थित फ़ाइल प्रकार चुनें: ",
  "ar-SA": "اختر نوع ملف مدعوم حاليًا: ",
  "fr-FR": "Choisissez un format de fichier actuellement pris en charge : ",
  "de-DE": "Wählen Sie einen aktuell unterstützten Dateityp: ",
  "es-ES": "Seleccione un tipo de archivo compatible actualmente: ",
  "pt-BR": "Selecione um tipo de arquivo compatível atualmente: ",
  "it-IT": "Scegli un formato di file attualmente supportato: ",
  "nl-NL": "Kies een momenteel ondersteund bestandstype: ",
  "pl-PL": "Wybierz obecnie obsługiwany typ pliku: ",
  "tr-TR": "Şu anda desteklenen bir dosya türü seçin: ",
  "ru-RU": "Выберите поддерживаемый сейчас тип файла: ",
};
export function mediaFormatIssue(formats: string) {
  return labels[locale] + formats;
}
