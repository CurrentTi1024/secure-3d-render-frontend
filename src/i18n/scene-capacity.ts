import { locale, type Locale } from "./locale";
const rows = {
  "zh-TW": [
    "每個場景最多可加入 {0} 個物件。請先移除部分物件。",
    "目前無法確認場景容量。仍可檢視既有場景，暫時無法新增物件。",
  ],
  "en-US": [
    "A scene can contain up to {0} objects. Remove some objects first.",
    "Scene capacity is unavailable. You can still view the existing scene, but cannot add objects right now.",
  ],
  "ja-JP": [
    "シーンには最大 {0} 個のオブジェクトを配置できます。先に一部を削除してください。",
    "シーンの容量を確認できません。既存のシーンは表示できますが、追加は一時的にできません。",
  ],
  "ko-KR": [
    "장면에는 최대 {0}개의 객체를 추가할 수 있습니다. 먼저 일부를 제거하세요.",
    "장면 용량을 확인할 수 없습니다. 기존 장면은 볼 수 있지만 지금은 객체를 추가할 수 없습니다.",
  ],
  "vi-VN": [
    "Mỗi cảnh chứa tối đa {0} đối tượng. Hãy xóa bớt đối tượng trước.",
    "Chưa thể xác nhận dung lượng cảnh. Vẫn xem được cảnh hiện có nhưng tạm thời không thể thêm đối tượng.",
  ],
  "th-TH": [
    "แต่ละฉากเพิ่มวัตถุได้สูงสุด {0} ชิ้น โปรดลบวัตถุบางชิ้นก่อน",
    "ไม่สามารถตรวจสอบความจุของฉากได้ ยังดูฉากเดิมได้ แต่ยังเพิ่มวัตถุไม่ได้",
  ],
  "id-ID": [
    "Satu adegan dapat berisi hingga {0} objek. Hapus sebagian objek terlebih dahulu.",
    "Kapasitas adegan tidak dapat dikonfirmasi. Adegan yang ada dapat dilihat, tetapi objek belum bisa ditambahkan.",
  ],
  "hi-IN": [
    "एक दृश्य में अधिकतम {0} ऑब्जेक्ट हो सकते हैं। पहले कुछ ऑब्जेक्ट हटाएँ।",
    "दृश्य की क्षमता उपलब्ध नहीं है। मौजूदा दृश्य देखा जा सकता है, लेकिन अभी नए ऑब्जेक्ट नहीं जोड़े जा सकते।",
  ],
  "ar-SA": [
    "يمكن أن يحتوي المشهد على {0} عناصر كحد أقصى. أزل بعض العناصر أولًا.",
    "سعة المشهد غير متاحة. يمكنك عرض المشهد الحالي، لكن لا يمكنك إضافة عناصر الآن.",
  ],
  "fr-FR": [
    "Une scène peut contenir jusqu’à {0} objets. Retirez-en quelques-uns d’abord.",
    "Capacité de la scène indisponible. La scène existante reste visible, mais l’ajout est temporairement impossible.",
  ],
  "de-DE": [
    "Eine Szene kann bis zu {0} Objekte enthalten. Entfernen Sie zuerst einige Objekte.",
    "Szenenkapazität nicht verfügbar. Die vorhandene Szene bleibt sichtbar, neue Objekte können vorerst nicht hinzugefügt werden.",
  ],
  "es-ES": [
    "Una escena admite hasta {0} objetos. Elimina algunos primero.",
    "Capacidad de escena no disponible. Puedes ver la escena existente, pero por ahora no añadir objetos.",
  ],
  "pt-BR": [
    "Uma cena pode conter até {0} objetos. Remova alguns objetos primeiro.",
    "Capacidade da cena indisponível. É possível visualizar a cena atual, mas não adicionar objetos agora.",
  ],
  "it-IT": [
    "Una scena può contenere fino a {0} oggetti. Rimuovine prima alcuni.",
    "Capacità della scena non disponibile. Puoi vedere la scena esistente, ma non aggiungere oggetti al momento.",
  ],
  "nl-NL": [
    "Een scène kan maximaal {0} objecten bevatten. Verwijder eerst enkele objecten.",
    "Scènecapaciteit is niet beschikbaar. De bestaande scène blijft zichtbaar, maar toevoegen is tijdelijk niet mogelijk.",
  ],
  "pl-PL": [
    "Scena może zawierać najwyżej {0} obiektów. Najpierw usuń część obiektów.",
    "Pojemność sceny jest niedostępna. Możesz wyświetlić bieżącą scenę, ale chwilowo nie dodasz obiektów.",
  ],
  "tr-TR": [
    "Bir sahne en çok {0} nesne içerebilir. Önce bazı nesneleri kaldırın.",
    "Sahne kapasitesi doğrulanamıyor. Mevcut sahneyi görebilirsiniz ancak şu anda nesne ekleyemezsiniz.",
  ],
  "ru-RU": [
    "Сцена может содержать до {0} объектов. Сначала удалите часть объектов.",
    "Вместимость сцены недоступна. Существующую сцену можно просматривать, но пока нельзя добавлять объекты.",
  ],
} as const satisfies Record<Locale, readonly [string, string]>;
export function sceneCapacityCopy(max?: number) {
  return max === undefined
    ? rows[locale][1]
    : rows[locale][0].replace("{0}", max.toLocaleString(locale));
}
