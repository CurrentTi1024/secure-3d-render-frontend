import { locale, type Locale } from "../../i18n/locale";

const confirm: Record<Locale, string> = {
  "zh-TW": "確認",
  "en-US": "Confirm",
  "ja-JP": "確定",
  "ko-KR": "확인",
  "vi-VN": "Xác nhận",
  "th-TH": "ยืนยัน",
  "id-ID": "Konfirmasi",
  "hi-IN": "पुष्टि करें",
  "ar-SA": "تأكيد",
  "fr-FR": "Confirmer",
  "de-DE": "Bestätigen",
  "es-ES": "Confirmar",
  "pt-BR": "Confirmar",
  "it-IT": "Conferma",
  "nl-NL": "Bevestigen",
  "pl-PL": "Potwierdź",
  "tr-TR": "Onayla",
  "ru-RU": "Подтвердить",
};

export function registrationConfirmLabel() {
  return confirm[locale];
}
