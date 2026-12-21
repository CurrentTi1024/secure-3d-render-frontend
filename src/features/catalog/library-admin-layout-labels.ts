import { locale, type Locale } from "../../i18n/locale";

const copy: Record<Locale, readonly [string, string]> = {
  "zh-TW": [
    "將標準模型加入 Robot Library，供參賽者在 3D 編輯器中使用。",
    "選填",
  ],
  "en-US": [
    "Add a standard model to Robot Library for participants to use in the 3D editor.",
    "Optional",
  ],
  "ja-JP": [
    "参加者が 3D エディターで使える標準モデルを Robot Library に追加します。",
    "任意",
  ],
  "ko-KR": [
    "참가자가 3D 편집기에서 사용할 표준 모델을 Robot Library에 추가합니다.",
    "선택 사항",
  ],
  "vi-VN": [
    "Thêm mô hình chuẩn vào Robot Library để người tham gia dùng trong trình chỉnh sửa 3D.",
    "Không bắt buộc",
  ],
  "th-TH": [
    "เพิ่มโมเดลมาตรฐานลงใน Robot Library เพื่อให้ผู้เข้าร่วมใช้ในตัวแก้ไข 3D",
    "ไม่บังคับ",
  ],
  "id-ID": [
    "Tambahkan model standar ke Robot Library untuk digunakan peserta di editor 3D.",
    "Opsional",
  ],
  "hi-IN": [
    "प्रतिभागियों के 3D एडिटर में इस्तेमाल के लिए Robot Library में एक मानक मॉडल जोड़ें।",
    "वैकल्पिक",
  ],
  "ar-SA": [
    "أضف نموذجًا قياسيًا إلى Robot Library ليستخدمه المشاركون في محرّر 3D.",
    "اختياري",
  ],
  "fr-FR": [
    "Ajoutez un modèle standard à Robot Library pour que les participants l’utilisent dans l’éditeur 3D.",
    "Facultatif",
  ],
  "de-DE": [
    "Fügen Sie Robot Library ein Standardmodell hinzu, das Teilnehmende im 3D-Editor verwenden können.",
    "Optional",
  ],
  "es-ES": [
    "Añade un modelo estándar a Robot Library para que los participantes lo usen en el editor 3D.",
    "Opcional",
  ],
  "pt-BR": [
    "Adicione um modelo padrão à Robot Library para uso dos participantes no editor 3D.",
    "Opcional",
  ],
  "it-IT": [
    "Aggiungi un modello standard a Robot Library per l’uso dei partecipanti nell’editor 3D.",
    "Facoltativo",
  ],
  "nl-NL": [
    "Voeg een standaardmodel toe aan Robot Library dat deelnemers in de 3D-editor kunnen gebruiken.",
    "Optioneel",
  ],
  "pl-PL": [
    "Dodaj model standardowy do Robot Library, aby uczestnicy mogli używać go w edytorze 3D.",
    "Opcjonalnie",
  ],
  "tr-TR": [
    "Katılımcıların 3D düzenleyicide kullanması için Robot Library’ye standart bir model ekleyin.",
    "İsteğe bağlı",
  ],
  "ru-RU": [
    "Добавьте стандартную модель в Robot Library, чтобы участники могли использовать её в 3D-редакторе.",
    "Необязательно",
  ],
};

export function libraryAdminLayoutLabels() {
  const [description, optional] = copy[locale];
  return { description, optional };
}
