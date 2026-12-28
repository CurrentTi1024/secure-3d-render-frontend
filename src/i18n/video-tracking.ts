import type { Locale } from "./locale";

// Provider reason codes are stable; feedback remains text, not trusted markup.
export const videoTrackingMessages = {
  "zh-TW": [
    "有效影格不足 16 張。請使用較長且清晰的影片。",
    "追蹤目標遺失。請重新選擇清晰影格並標記目標。",
    "拍攝角度不足。請使用涵蓋更多角度的影片。",
  ],
  "en-US": [
    "Fewer than 16 valid frames. Use a longer, clear video.",
    "Tracking lost. Choose a clear frame and mark the target again.",
    "Insufficient view coverage. Use a video showing more angles.",
  ],
  "ja-JP": [
    "有効なフレームが16枚未満です。長く鮮明な動画を使用してください。",
    "追跡対象を見失いました。鮮明なフレームを選び、対象を再指定してください。",
    "撮影角度が不足しています。より多くの角度から撮影した動画を使用してください。",
  ],
  "ko-KR": [
    "유효한 프레임이 16개 미만입니다. 더 길고 선명한 영상을 사용하세요.",
    "추적 대상을 잃었습니다. 선명한 프레임을 선택하고 대상을 다시 표시하세요.",
    "촬영 각도가 부족합니다. 더 다양한 각도의 영상을 사용하세요.",
  ],
  "vi-VN": [
    "Có ít hơn 16 khung hình hợp lệ. Hãy dùng video dài và rõ hơn.",
    "Mất dấu đối tượng. Chọn khung hình rõ và đánh dấu lại đối tượng.",
    "Thiếu góc nhìn. Hãy dùng video có nhiều góc quay hơn.",
  ],
  "th-TH": [
    "มีเฟรมที่ใช้ได้น้อยกว่า 16 เฟรม โปรดใช้วิดีโอที่ยาวและชัดเจนขึ้น",
    "สูญเสียการติดตาม โปรดเลือกเฟรมที่ชัดและทำเครื่องหมายเป้าหมายใหม่",
    "มุมมองไม่เพียงพอ โปรดใช้วิดีโอที่ถ่ายจากหลายมุม",
  ],
  "id-ID": [
    "Kurang dari 16 bingkai valid. Gunakan video yang lebih panjang dan jelas.",
    "Pelacakan hilang. Pilih bingkai yang jelas dan tandai target lagi.",
    "Cakupan sudut kurang. Gunakan video dengan lebih banyak sudut.",
  ],
  "hi-IN": [
    "16 से कम मान्य फ़्रेम हैं। लंबा और स्पष्ट वीडियो इस्तेमाल करें।",
    "लक्ष्य का ट्रैक खो गया। स्पष्ट फ़्रेम चुनें और लक्ष्य फिर चिह्नित करें।",
    "दृश्य कोण कम हैं। अधिक कोणों वाला वीडियो इस्तेमाल करें।",
  ],
  "ar-SA": [
    "أقل من 16 إطارًا صالحًا. استخدم فيديو أطول وواضحًا.",
    "فُقد تتبع الهدف. اختر إطارًا واضحًا وحدد الهدف مجددًا.",
    "زوايا العرض غير كافية. استخدم فيديو يعرض زوايا أكثر.",
  ],
  "fr-FR": [
    "Moins de 16 images valides. Utilisez une vidéo plus longue et nette.",
    "Suivi perdu. Sélectionnez une image nette et marquez à nouveau la cible.",
    "Angles de vue insuffisants. Utilisez une vidéo avec davantage d’angles.",
  ],
  "de-DE": [
    "Weniger als 16 gültige Bilder. Verwenden Sie ein längeres, klares Video.",
    "Verfolgung verloren. Wählen Sie ein klares Bild und markieren Sie das Ziel erneut.",
    "Zu wenige Blickwinkel. Verwenden Sie ein Video mit mehr Perspektiven.",
  ],
  "es-ES": [
    "Menos de 16 fotogramas válidos. Usa un vídeo más largo y claro.",
    "Se perdió el seguimiento. Elige un fotograma claro y vuelve a marcar el objetivo.",
    "Ángulos de visión insuficientes. Usa un vídeo con más ángulos.",
  ],
  "pt-BR": [
    "Menos de 16 quadros válidos. Use um vídeo mais longo e nítido.",
    "Rastreamento perdido. Escolha um quadro nítido e marque o alvo novamente.",
    "Ângulos insuficientes. Use um vídeo com mais ângulos.",
  ],
  "it-IT": [
    "Meno di 16 fotogrammi validi. Usa un video più lungo e nitido.",
    "Tracciamento perso. Scegli un fotogramma nitido e contrassegna nuovamente l’obiettivo.",
    "Angolazioni insufficienti. Usa un video con più angolazioni.",
  ],
  "nl-NL": [
    "Minder dan 16 geldige frames. Gebruik een langere, duidelijke video.",
    "Tracking verloren. Kies een duidelijk frame en markeer het doel opnieuw.",
    "Onvoldoende kijkhoeken. Gebruik een video met meer hoeken.",
  ],
  "pl-PL": [
    "Mniej niż 16 prawidłowych klatek. Użyj dłuższego, wyraźnego filmu.",
    "Utracono śledzenie. Wybierz wyraźną klatkę i ponownie oznacz cel.",
    "Za mało kątów widzenia. Użyj filmu z większą liczbą ujęć.",
  ],
  "tr-TR": [
    "16'dan az geçerli kare. Daha uzun ve net bir video kullanın.",
    "Takip kayboldu. Net bir kare seçip hedefi yeniden işaretleyin.",
    "Yetersiz görüş açısı. Daha fazla açı gösteren bir video kullanın.",
  ],
  "ru-RU": [
    "Меньше 16 допустимых кадров. Используйте более длинное и чёткое видео.",
    "Отслеживание потеряно. Выберите чёткий кадр и отметьте цель снова.",
    "Недостаточно ракурсов. Используйте видео с большим числом ракурсов.",
  ],
} satisfies Record<Locale, readonly [string, string, string]>;

// Browser-owned keyframe selection. All locales distinguish the count of
// annotated keyframes from the total decoded frames in the source clip.
export const videoPromptUi = {
  "zh-TW": [
    "已標記 {0}/{1} 個影格",
    "已達標記上限，請先清空其中一個影格的標記。",
  ],
  "en-US": [
    "{0}/{1} annotated frames",
    "Keyframe limit reached. Clear one annotated frame before adding another.",
  ],
  "ja-JP": [
    "マーク済みフレーム {0}/{1}",
    "上限に達しました。別のフレームを追加する前に、マーク済みのフレームを一つ消去してください。",
  ],
  "ko-KR": [
    "표시된 프레임 {0}/{1}",
    "프레임 표시 한도에 도달했습니다. 새 프레임을 추가하기 전에 기존 표시를 지우세요.",
  ],
  "vi-VN": [
    "Đã đánh dấu {0}/{1} khung hình",
    "Đã đạt giới hạn. Hãy xóa dấu trên một khung hình trước khi thêm khung khác.",
  ],
  "th-TH": [
    "ทำเครื่องหมายแล้ว {0}/{1} เฟรม",
    "ถึงขีดจำกัดแล้ว โปรดล้างเครื่องหมายในเฟรมหนึ่งก่อนเพิ่มเฟรมใหม่",
  ],
  "id-ID": [
    "{0}/{1} bingkai ditandai",
    "Batas bingkai tercapai. Hapus tanda pada satu bingkai sebelum menambahkan yang lain.",
  ],
  "hi-IN": [
    "{0}/{1} फ़्रेम चिह्नित",
    "फ़्रेम सीमा पूरी हो गई है। नया फ़्रेम जोड़ने से पहले किसी एक फ़्रेम के चिह्न हटाएँ।",
  ],
  "ar-SA": [
    "تم تحديد {0}/{1} إطار",
    "بلغت الحد الأقصى للإطارات. امسح علامات أحد الإطارات قبل إضافة إطار آخر.",
  ],
  "fr-FR": [
    "{0}/{1} images annotées",
    "Limite atteinte. Effacez les annotations d’une image avant d’en ajouter une autre.",
  ],
  "de-DE": [
    "{0}/{1} markierte Bilder",
    "Maximale Anzahl erreicht. Löschen Sie die Markierungen eines Bildes, bevor Sie ein weiteres hinzufügen.",
  ],
  "es-ES": [
    "{0}/{1} fotogramas marcados",
    "Límite alcanzado. Borra las marcas de un fotograma antes de añadir otro.",
  ],
  "pt-BR": [
    "{0}/{1} quadros marcados",
    "Limite atingido. Limpe as marcações de um quadro antes de adicionar outro.",
  ],
  "it-IT": [
    "{0}/{1} fotogrammi annotati",
    "Limite raggiunto. Cancella le annotazioni di un fotogramma prima di aggiungerne un altro.",
  ],
  "nl-NL": [
    "{0}/{1} gemarkeerde frames",
    "Limiet bereikt. Wis de markeringen van een frame voordat u een nieuw frame toevoegt.",
  ],
  "pl-PL": [
    "Oznaczone klatki: {0}/{1}",
    "Osiągnięto limit. Usuń oznaczenia jednej klatki przed dodaniem kolejnej.",
  ],
  "tr-TR": [
    "{0}/{1} işaretli kare",
    "Kare sınırına ulaşıldı. Yeni bir kare eklemeden önce bir karenin işaretlerini temizleyin.",
  ],
  "ru-RU": [
    "Отмечено кадров: {0}/{1}",
    "Достигнут предел. Удалите метки одного кадра, прежде чем добавить новый.",
  ],
} satisfies Record<Locale, readonly [string, string]>;

// Localized only for the exact retry-exhausted interactive provider notice.
export const interactiveBusyMessages = {
  "zh-TW": "服務忙碌中，請稍後再試。",
  "en-US": "The service is busy. Please try again later.",
  "ja-JP": "サービスが混み合っています。しばらくしてから再試行してください。",
  "ko-KR": "서비스가 혼잡합니다. 잠시 후 다시 시도하세요.",
  "vi-VN": "Dịch vụ đang bận. Vui lòng thử lại sau.",
  "th-TH": "บริการกำลังยุ่ง โปรดลองอีกครั้งในภายหลัง",
  "id-ID": "Layanan sedang sibuk. Silakan coba lagi nanti.",
  "hi-IN": "सेवा व्यस्त है। कृपया कुछ देर बाद फिर प्रयास करें।",
  "ar-SA": "الخدمة مشغولة. يُرجى المحاولة مرة أخرى لاحقًا.",
  "fr-FR": "Le service est occupé. Réessayez plus tard.",
  "de-DE": "Der Dienst ist ausgelastet. Versuchen Sie es später erneut.",
  "es-ES": "El servicio está ocupado. Inténtalo de nuevo más tarde.",
  "pt-BR": "O serviço está ocupado. Tente novamente mais tarde.",
  "it-IT": "Il servizio è occupato. Riprova più tardi.",
  "nl-NL": "De dienst is bezet. Probeer het later opnieuw.",
  "pl-PL": "Usługa jest zajęta. Spróbuj ponownie później.",
  "tr-TR": "Hizmet meşgul. Lütfen daha sonra tekrar deneyin.",
  "ru-RU": "Сервис занят. Повторите попытку позже.",
} satisfies Record<Locale, string>;
