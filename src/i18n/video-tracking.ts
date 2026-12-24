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
