import { locale, type Locale } from "./locale";
const copies = {
  "zh-TW": [
    "準備互動顯示",
    "準備中…",
    "互動顯示已就緒。原始模型未變更。",
    "此模型不需要額外準備。",
    "暫時無法準備互動顯示。原始模型已保留，請稍後再試。",
  ],
  "en-US": [
    "Prepare interactive view",
    "Preparing…",
    "Interactive view is ready. The original model is unchanged.",
    "No additional preparation is needed.",
    "Interactive view could not be prepared. The original model is intact; try again later.",
  ],
  "ja-JP": [
    "操作表示を準備",
    "準備中…",
    "操作表示を準備しました。元のモデルは変更されていません。",
    "追加の準備は不要です。",
    "準備できませんでした。元のモデルは保持されています。後で再試行してください。",
  ],
  "ko-KR": [
    "대화형 보기 준비",
    "준비 중…",
    "대화형 보기가 준비되었습니다. 원본 모델은 변경되지 않았습니다.",
    "추가 준비가 필요하지 않습니다.",
    "지금 준비할 수 없습니다. 원본 모델은 보존됩니다. 나중에 다시 시도하세요.",
  ],
  "vi-VN": [
    "Chuẩn bị hiển thị tương tác",
    "Đang chuẩn bị…",
    "Hiển thị tương tác đã sẵn sàng. Mô hình gốc không thay đổi.",
    "Không cần chuẩn bị thêm.",
    "Chưa thể chuẩn bị. Mô hình gốc được giữ nguyên; hãy thử lại sau.",
  ],
  "th-TH": [
    "เตรียมมุมมองโต้ตอบ",
    "กำลังเตรียม…",
    "มุมมองโต้ตอบพร้อมแล้ว โมเดลต้นฉบับไม่เปลี่ยนแปลง",
    "ไม่จำเป็นต้องเตรียมเพิ่มเติม",
    "ยังเตรียมไม่ได้ โมเดลต้นฉบับยังอยู่ โปรดลองอีกครั้งภายหลัง",
  ],
  "id-ID": [
    "Siapkan tampilan interaktif",
    "Menyiapkan…",
    "Tampilan interaktif siap. Model asli tidak berubah.",
    "Tidak perlu persiapan tambahan.",
    "Tampilan belum dapat disiapkan. Model asli tetap utuh; coba lagi nanti.",
  ],
  "hi-IN": [
    "इंटरैक्टिव दृश्य तैयार करें",
    "तैयार हो रहा है…",
    "इंटरैक्टिव दृश्य तैयार है। मूल मॉडल अपरिवर्तित है।",
    "अतिरिक्त तैयारी आवश्यक नहीं है।",
    "अभी तैयार नहीं किया जा सका। मूल मॉडल सुरक्षित है; बाद में पुनः प्रयास करें।",
  ],
  "ar-SA": [
    "تحضير العرض التفاعلي",
    "جارٍ التحضير…",
    "العرض التفاعلي جاهز. لم يتغير النموذج الأصلي.",
    "لا حاجة إلى تحضير إضافي.",
    "تعذر التحضير الآن. النموذج الأصلي محفوظ؛ حاول لاحقًا.",
  ],
  "fr-FR": [
    "Préparer la vue interactive",
    "Préparation…",
    "Vue interactive prête. Le modèle original est intact.",
    "Aucune préparation supplémentaire n’est nécessaire.",
    "La préparation a échoué. Le modèle original est conservé ; réessayez plus tard.",
  ],
  "de-DE": [
    "Interaktive Ansicht vorbereiten",
    "Wird vorbereitet…",
    "Interaktive Ansicht ist bereit. Das Originalmodell ist unverändert.",
    "Keine weitere Vorbereitung nötig.",
    "Vorbereitung nicht möglich. Das Originalmodell bleibt erhalten; später erneut versuchen.",
  ],
  "es-ES": [
    "Preparar vista interactiva",
    "Preparando…",
    "La vista interactiva está lista. El modelo original no ha cambiado.",
    "No hace falta preparación adicional.",
    "No se pudo preparar. El modelo original se conserva; inténtalo más tarde.",
  ],
  "pt-BR": [
    "Preparar visualização interativa",
    "Preparando…",
    "Visualização interativa pronta. O modelo original permanece intacto.",
    "Nenhuma preparação adicional é necessária.",
    "Não foi possível preparar. O modelo original está preservado; tente mais tarde.",
  ],
  "it-IT": [
    "Prepara vista interattiva",
    "Preparazione…",
    "Vista interattiva pronta. Il modello originale è immutato.",
    "Non serve altra preparazione.",
    "Preparazione non riuscita. Il modello originale è intatto; riprova più tardi.",
  ],
  "nl-NL": [
    "Interactieve weergave voorbereiden",
    "Voorbereiden…",
    "Interactieve weergave is gereed. Het origineel is ongewijzigd.",
    "Geen extra voorbereiding nodig.",
    "Voorbereiding mislukt. Het origineel is behouden; probeer later opnieuw.",
  ],
  "pl-PL": [
    "Przygotuj widok interaktywny",
    "Przygotowywanie…",
    "Widok interaktywny jest gotowy. Model źródłowy nie został zmieniony.",
    "Dodatkowe przygotowanie nie jest potrzebne.",
    "Nie można przygotować widoku. Oryginał pozostaje zachowany; spróbuj później.",
  ],
  "tr-TR": [
    "Etkileşimli görünümü hazırla",
    "Hazırlanıyor…",
    "Etkileşimli görünüm hazır. Orijinal model değişmedi.",
    "Ek hazırlık gerekmiyor.",
    "Hazırlanamadı. Orijinal model korunuyor; daha sonra yeniden deneyin.",
  ],
  "ru-RU": [
    "Подготовить интерактивный вид",
    "Подготовка…",
    "Интерактивный вид готов. Исходная модель не изменилась.",
    "Дополнительная подготовка не требуется.",
    "Не удалось подготовить. Исходная модель сохранена; повторите позже.",
  ],
} as const satisfies Record<
  Locale,
  readonly [string, string, string, string, string]
>;
const keys = [
  "prepare",
  "preparing",
  "ready",
  "not_needed",
  "unavailable",
] as const;
export function displayPreparationCopy(key: (typeof keys)[number]) {
  return copies[locale][keys.indexOf(key)];
}
