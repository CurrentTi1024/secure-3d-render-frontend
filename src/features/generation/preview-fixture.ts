import { locale, type Locale } from "../../i18n/locale";

const notes: Record<Locale, readonly [string, string, string]> = {
  "zh-TW": [
    "範例：預先描繪的 EFEM 設備輪廓，非即時 AI 分割。",
    "未選取範例設備。請在設備上標記保留點，並移除上面的排除點。",
    "本機測試遮罩，只驗證標記流程，未執行 AI 分割。",
  ],
  "en-US": [
    "Sample: pre-annotated EFEM equipment outline, not live AI segmentation.",
    "No sample equipment selected. Mark an area to keep on the equipment and remove any exclusion marks on it.",
    "Local test mask for the marking workflow only. No AI segmentation was run.",
  ],
  "ja-JP": [
    "サンプル：事前に注釈した EFEM 装置の輪郭です。リアルタイムの AI セグメンテーションではありません。",
    "サンプル装置が選択されていません。装置上に保持点を追加し、装置上の除外点を削除してください。",
    "マーク操作を確認するためのローカルテスト用マスクです。AI セグメンテーションは実行していません。",
  ],
  "ko-KR": [
    "예제: 미리 표시한 EFEM 장비 윤곽입니다. 실시간 AI 분할 결과가 아닙니다.",
    "예제 장비가 선택되지 않았습니다. 장비에 유지점을 추가하고 장비 위의 제외점을 제거하세요.",
    "표시 흐름을 확인하기 위한 로컬 테스트 마스크입니다. AI 분할은 실행하지 않았습니다.",
  ],
  "vi-VN": [
    "Ví dụ: đường viền thiết bị EFEM được đánh dấu sẵn, không phải phân vùng AI theo thời gian thực.",
    "Chưa chọn thiết bị mẫu. Hãy đánh dấu điểm giữ lại trên thiết bị và xóa các điểm loại trừ trên đó.",
    "Mặt nạ thử nghiệm cục bộ chỉ để kiểm tra thao tác đánh dấu. Không chạy phân vùng AI.",
  ],
  "th-TH": [
    "ตัวอย่าง: เส้นขอบอุปกรณ์ EFEM ที่ระบุไว้ล่วงหน้า ไม่ได้แบ่งส่วนด้วย AI แบบเรียลไทม์",
    "ยังไม่ได้เลือกอุปกรณ์ตัวอย่าง ให้ทำเครื่องหมายจุดที่ต้องการเก็บไว้บนอุปกรณ์ แล้วนำจุดที่ระบุให้ตัดออกออกจากอุปกรณ์",
    "มาสก์ทดสอบในเครื่องใช้ตรวจสอบขั้นตอนการทำเครื่องหมายเท่านั้น ไม่ได้ใช้ AI แบ่งส่วน",
  ],
  "id-ID": [
    "Contoh: garis tepi perangkat EFEM yang telah dianotasi, bukan segmentasi AI langsung.",
    "Perangkat contoh belum dipilih. Tandai titik yang ingin dipertahankan pada perangkat dan hapus tanda pengecualian yang ada di atasnya.",
    "Masker uji lokal hanya untuk memeriksa alur penandaan. Segmentasi AI tidak dijalankan.",
  ],
  "hi-IN": [
    "नमूना: EFEM उपकरण की पहले से चिह्नित रूपरेखा, लाइव AI सेगमेंटेशन नहीं।",
    "नमूना उपकरण नहीं चुना गया है। उपकरण पर बनाए रखने वाला बिंदु चिह्नित करें और उस पर लगे हटाने के निशान मिटाएँ।",
    "यह स्थानीय मास्क केवल निशान लगाने की प्रक्रिया जाँचता है। AI सेगमेंटेशन नहीं चलाया गया।",
  ],
  "ar-SA": [
    "نموذج: حدود جهاز EFEM محدّدة مسبقًا، وليست نتيجة تجزئة مباشرة بالذكاء الاصطناعي.",
    "لم يُحدَّد الجهاز النموذجي. أضف نقطة إبقاء على الجهاز وأزل أي علامات استبعاد عليه.",
    "قناع اختبار محلي للتحقق من خطوات التحديد فقط. لم تُشغّل التجزئة بالذكاء الاصطناعي.",
  ],
  "fr-FR": [
    "Exemple : contour de l’équipement EFEM annoté à l’avance, sans segmentation par IA en direct.",
    "Aucun équipement sélectionné. Placez un point à conserver sur l’équipement et retirez les points à exclure qui s’y trouvent.",
    "Masque de test local uniquement destiné à vérifier le marquage. Aucune segmentation par IA n’a été exécutée.",
  ],
  "de-DE": [
    "Beispiel: vorab markierte Kontur der EFEM-Anlage, keine KI-Segmentierung in Echtzeit.",
    "Keine Beispielanlage ausgewählt. Markieren Sie einen Punkt zum Beibehalten auf der Anlage und entfernen Sie dort vorhandene Ausschlussmarkierungen.",
    "Lokale Testmaske nur zur Prüfung des Markierungsablaufs. Es wurde keine KI-Segmentierung ausgeführt.",
  ],
  "es-ES": [
    "Ejemplo: contorno del equipo EFEM anotado de antemano. No es una segmentación con IA en tiempo real.",
    "No se ha seleccionado el equipo de ejemplo. Marca un punto que quieras conservar en el equipo y elimina las marcas de exclusión que haya sobre él.",
    "Máscara de prueba local para comprobar el marcado. No se ha ejecutado ninguna segmentación con IA.",
  ],
  "pt-BR": [
    "Exemplo: contorno do equipamento EFEM anotado previamente. Não é uma segmentação com IA em tempo real.",
    "Nenhum equipamento do exemplo foi selecionado. Marque um ponto para manter no equipamento e remova as marcas de exclusão sobre ele.",
    "Máscara de teste local apenas para conferir a marcação. Nenhuma segmentação com IA foi executada.",
  ],
  "it-IT": [
    "Esempio: contorno dell’apparecchiatura EFEM annotato in precedenza, non una segmentazione con IA in tempo reale.",
    "Nessuna apparecchiatura di esempio selezionata. Contrassegna un punto da mantenere sull’apparecchiatura e rimuovi eventuali contrassegni da escludere.",
    "Maschera di test locale solo per verificare il contrassegno. Non è stata eseguita alcuna segmentazione con IA.",
  ],
  "nl-NL": [
    "Voorbeeld: vooraf gemarkeerde omtrek van de EFEM-installatie, geen live AI-segmentatie.",
    "Geen voorbeeldinstallatie geselecteerd. Markeer een punt op de installatie dat je wilt behouden en verwijder eventuele uitsluitmarkeringen erop.",
    "Lokaal testmasker om het markeren te controleren. Er is geen AI-segmentatie uitgevoerd.",
  ],
  "pl-PL": [
    "Przykład: wcześniej oznaczony kontur urządzenia EFEM, a nie segmentacja AI na żywo.",
    "Nie wybrano przykładowego urządzenia. Zaznacz na nim punkt do zachowania i usuń znajdujące się na nim oznaczenia wykluczenia.",
    "Lokalna maska testowa służąca wyłącznie do sprawdzenia oznaczania. Nie uruchomiono segmentacji AI.",
  ],
  "tr-TR": [
    "Örnek: önceden işaretlenmiş EFEM ekipmanı sınırları. Canlı yapay zekâ segmentasyonu değildir.",
    "Örnek ekipman seçilmedi. Ekipmanda korunacak bir nokta işaretleyin ve üzerindeki dışlama işaretlerini kaldırın.",
    "Yalnızca işaretleme akışını denetleyen yerel test maskesi. Yapay zekâ segmentasyonu çalıştırılmadı.",
  ],
  "ru-RU": [
    "Пример: заранее размеченный контур оборудования EFEM, а не результат сегментации ИИ в реальном времени.",
    "Оборудование в примере не выбрано. Пометьте на нём точку, которую нужно сохранить, и удалите метки исключения с оборудования.",
    "Локальная тестовая маска только для проверки разметки. Сегментация ИИ не запускалась.",
  ],
};

export function previewFixtureKind(mask: string) {
  if (mask.startsWith("test-mask-annotated-empty-")) return "empty";
  if (mask.startsWith("test-mask-annotated-")) return "annotation";
  if (mask.startsWith("test-mask-")) return "generic";
  return undefined;
}

export function previewFixtureNote(kind: "annotation" | "empty" | "generic") {
  return notes[locale][kind === "annotation" ? 0 : kind === "empty" ? 1 : 2];
}
