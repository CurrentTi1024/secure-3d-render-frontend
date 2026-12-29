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

// Temporary provider source, not a generation job. Remaining time is
// advisory (client clock); the provider remains authoritative about expiry.
export const videoDraftMessages = {
  "zh-TW": [
    "暫存剩餘 {0} 分鐘，請於到期前完成分割、傳播及預覽。",
    "影片暫存可能已到期，尚未完成的分割或傳播需重新準備。",
    "已取得完整結果，可直接提交生成；請勿離開或重新整理頁面。",
    "重新載入原影片",
  ],
  "en-US": [
    "{0} minutes of temporary storage left. Complete segmentation, tracking and preview before expiry.",
    "Temporary video storage may have expired. Prepare the video again if segmentation or tracking is incomplete.",
    "Full result received. You can submit directly; do not leave or refresh this page.",
    "Reload original video",
  ],
  "ja-JP": [
    "一時保存の残り時間は {0} 分です。期限内に分割・追跡・プレビューを完了してください。",
    "動画の一時保存期限が切れた可能性があります。未完了の場合は動画を再準備してください。",
    "結果を取得しました。このまま生成できます。ページを離れたり再読み込みしたりしないでください。",
    "元の動画を再読み込み",
  ],
  "ko-KR": [
    "임시 저장 시간이 {0}분 남았습니다. 만료 전에 분할, 추적, 미리보기를 완료하세요.",
    "영상 임시 저장이 만료되었을 수 있습니다. 완료하지 못했다면 영상을 다시 준비하세요.",
    "전체 결과를 받았습니다. 바로 생성할 수 있습니다. 페이지를 떠나거나 새로 고치지 마세요.",
    "원본 영상 다시 로드",
  ],
  "vi-VN": [
    "Còn {0} phút lưu tạm. Hãy hoàn tất phân đoạn, theo dõi và xem trước trước khi hết hạn.",
    "Bộ nhớ tạm video có thể đã hết hạn. Hãy chuẩn bị lại nếu chưa hoàn tất.",
    "Đã nhận đủ kết quả. Có thể gửi tạo mô hình; không rời hoặc tải lại trang.",
    "Tải lại video gốc",
  ],
  "th-TH": [
    "เหลือเวลาจัดเก็บชั่วคราว {0} นาที โปรดแบ่งส่วน ติดตาม และดูตัวอย่างให้เสร็จก่อนหมดเวลา",
    "วิดีโอชั่วคราวอาจหมดอายุแล้ว โปรดเตรียมใหม่หากยังทำไม่เสร็จ",
    "ได้รับผลครบแล้ว สามารถส่งสร้างได้ โปรดอย่าออกหรือรีเฟรชหน้า",
    "โหลดวิดีโอต้นฉบับใหม่",
  ],
  "id-ID": [
    "Sisa penyimpanan sementara {0} menit. Selesaikan segmentasi, pelacakan, dan pratinjau sebelum kedaluwarsa.",
    "Penyimpanan video sementara mungkin kedaluwarsa. Siapkan kembali jika belum selesai.",
    "Hasil lengkap diterima. Anda dapat mengirim langsung; jangan tinggalkan atau muat ulang halaman.",
    "Muat ulang video asli",
  ],
  "hi-IN": [
    "अस्थायी संग्रहण के {0} मिनट शेष हैं। समाप्ति से पहले विभाजन, ट्रैकिंग और पूर्वावलोकन पूरा करें।",
    "अस्थायी वीडियो की अवधि समाप्त हो सकती है। अधूरा है तो वीडियो फिर तैयार करें।",
    "पूरा परिणाम मिल गया है। सीधे सबमिट करें; पेज न छोड़ें या रीफ़्रेश करें।",
    "मूल वीडियो फिर लोड करें",
  ],
  "ar-SA": [
    "تبقّت {0} دقيقة من التخزين المؤقت. أكمل التجزئة والتتبع والمعاينة قبل انتهاء الصلاحية.",
    "ربما انتهت صلاحية التخزين المؤقت للفيديو. أعد تحضيره إن لم تكتمل العملية.",
    "تم استلام النتيجة كاملة. يمكنك الإرسال مباشرة؛ لا تغادر الصفحة أو تحدّثها.",
    "إعادة تحميل الفيديو الأصلي",
  ],
  "fr-FR": [
    "Il reste {0} min de stockage temporaire. Terminez la segmentation, le suivi et l’aperçu avant l’expiration.",
    "Le stockage temporaire a peut-être expiré. Préparez à nouveau la vidéo si nécessaire.",
    "Résultat complet reçu. Vous pouvez lancer la génération sans quitter ni actualiser la page.",
    "Recharger la vidéo originale",
  ],
  "de-DE": [
    "Noch {0} Min. temporärer Speicher. Schließen Sie Segmentierung, Verfolgung und Vorschau vor Ablauf ab.",
    "Der temporäre Videospeicher ist möglicherweise abgelaufen. Bereiten Sie das Video bei Bedarf erneut vor.",
    "Vollständiges Ergebnis erhalten. Sie können direkt generieren; verlassen oder aktualisieren Sie die Seite nicht.",
    "Originalvideo neu laden",
  ],
  "es-ES": [
    "Quedan {0} min de almacenamiento temporal. Completa la segmentación, el seguimiento y la vista previa antes del vencimiento.",
    "El almacenamiento temporal podría haber caducado. Prepara de nuevo el vídeo si no has terminado.",
    "Resultado completo recibido. Puedes generar directamente; no salgas ni recargues la página.",
    "Recargar vídeo original",
  ],
  "pt-BR": [
    "Restam {0} min de armazenamento temporário. Conclua a segmentação, o rastreamento e a prévia antes do vencimento.",
    "O armazenamento temporário pode ter expirado. Prepare novamente o vídeo se não terminou.",
    "Resultado completo recebido. Você pode gerar diretamente; não saia nem atualize a página.",
    "Recarregar vídeo original",
  ],
  "it-IT": [
    "Restano {0} min di archiviazione temporanea. Completa segmentazione, tracciamento e anteprima prima della scadenza.",
    "L’archiviazione temporanea potrebbe essere scaduta. Prepara nuovamente il video se necessario.",
    "Risultato completo ricevuto. Puoi generare direttamente; non uscire né aggiornare la pagina.",
    "Ricarica video originale",
  ],
  "nl-NL": [
    "Nog {0} min tijdelijke opslag. Voltooi segmentatie, tracking en voorbeeld vóór de vervaldatum.",
    "De tijdelijke video-opslag is mogelijk verlopen. Bereid de video opnieuw voor indien nodig.",
    "Volledig resultaat ontvangen. U kunt direct genereren; verlaat of vernieuw de pagina niet.",
    "Originele video opnieuw laden",
  ],
  "pl-PL": [
    "Pozostało {0} min przechowywania tymczasowego. Ukończ segmentację, śledzenie i podgląd przed upływem czasu.",
    "Tymczasowe przechowywanie mogło wygasnąć. Przygotuj wideo ponownie, jeśli nie ukończono pracy.",
    "Otrzymano pełny wynik. Możesz rozpocząć generowanie; nie opuszczaj ani nie odświeżaj strony.",
    "Wczytaj ponownie oryginalne wideo",
  ],
  "tr-TR": [
    "Geçici depolamada {0} dk kaldı. Süre dolmadan segmentasyonu, takibi ve önizlemeyi tamamlayın.",
    "Geçici video depolama süresi dolmuş olabilir. Tamamlanmadıysa videoyu yeniden hazırlayın.",
    "Sonuç tamamen alındı. Doğrudan oluşturabilirsiniz; sayfadan ayrılmayın veya yenilemeyin.",
    "Orijinal videoyu yeniden yükle",
  ],
  "ru-RU": [
    "Осталось {0} мин временного хранения. До истечения срока завершите сегментацию, отслеживание и предпросмотр.",
    "Срок временного хранения мог истечь. Если работа не завершена, подготовьте видео заново.",
    "Получен полный результат. Можно запустить генерацию; не закрывайте и не обновляйте страницу.",
    "Перезагрузить исходное видео",
  ],
} satisfies Record<Locale, readonly [string, string, string, string]>;

// A propagation response lacking valid image/mask pairs is distinct from
// a segmentation error; a retry must repeat tracking, not redo every mark.
export const videoInvalidFramesMessages = {
  "zh-TW": "傳播結果不完整或影格資料有誤，請重新追蹤影片。",
  "en-US":
    "Tracking returned incomplete or invalid frames. Track the video again.",
  "ja-JP":
    "追跡結果のフレームが不完全または無効です。動画を再追跡してください。",
  "ko-KR":
    "추적 결과 프레임이 불완전하거나 잘못되었습니다. 영상을 다시 추적하세요.",
  "vi-VN":
    "Kết quả theo dõi có khung hình thiếu hoặc không hợp lệ. Hãy theo dõi video lại.",
  "th-TH": "ผลการติดตามมีเฟรมไม่ครบหรือไม่ถูกต้อง โปรดติดตามวิดีโอใหม่",
  "id-ID":
    "Hasil pelacakan berisi bingkai yang tidak lengkap atau tidak valid. Lacak video lagi.",
  "hi-IN": "ट्रैकिंग में अधूरे या अमान्य फ़्रेम मिले। वीडियो फिर ट्रैक करें।",
  "ar-SA":
    "نتيجة التتبع تحتوي على إطارات ناقصة أو غير صالحة. أعد تتبع الفيديو.",
  "fr-FR":
    "Les images suivies sont incomplètes ou non valides. Relancez le suivi de la vidéo.",
  "de-DE":
    "Die Verfolgung lieferte unvollständige oder ungültige Bilder. Wiederholen Sie die Videoverfolgung.",
  "es-ES":
    "El seguimiento devolvió fotogramas incompletos o no válidos. Vuelve a seguir el vídeo.",
  "pt-BR":
    "O rastreamento retornou quadros incompletos ou inválidos. Rastreie o vídeo novamente.",
  "it-IT":
    "Il tracciamento ha restituito fotogrammi incompleti o non validi. Ripeti il tracciamento del video.",
  "nl-NL":
    "Tracking leverde onvolledige of ongeldige frames op. Volg de video opnieuw.",
  "pl-PL":
    "Śledzenie zwróciło niekompletne lub nieprawidłowe klatki. Ponów śledzenie filmu.",
  "tr-TR":
    "Takip eksik veya geçersiz kareler döndürdü. Videoyu yeniden takip edin.",
  "ru-RU":
    "Отслеживание вернуло неполные или недопустимые кадры. Повторите отслеживание видео.",
} satisfies Record<Locale, string>;
