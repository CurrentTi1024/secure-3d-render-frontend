import { locale, type Locale } from "../../i18n/locale";

const labels: Record<Locale, readonly [string, string, string, string]> = {
  "zh-TW": [
    "參考連結",
    "廠商選型參考",
    "請輸入有效的 HTTP 或 HTTPS 網址。",
    "編輯參考連結",
  ],
  "en-US": [
    "Reference link",
    "Manufacturer lineups",
    "Enter a valid HTTP or HTTPS URL.",
    "Edit reference link",
  ],
  "ja-JP": [
    "参考リンク",
    "メーカー製品一覧",
    "有効な HTTP または HTTPS の URL を入力してください。",
    "参考リンクを編集",
  ],
  "ko-KR": [
    "참고 링크",
    "제조사 제품군",
    "유효한 HTTP 또는 HTTPS 주소를 입력하세요.",
    "참고 링크 편집",
  ],
  "vi-VN": [
    "Liên kết tham khảo",
    "Danh mục của nhà sản xuất",
    "Nhập địa chỉ HTTP hoặc HTTPS hợp lệ.",
    "Sửa liên kết tham khảo",
  ],
  "th-TH": [
    "ลิงก์อ้างอิง",
    "กลุ่มผลิตภัณฑ์ของผู้ผลิต",
    "ป้อน URL แบบ HTTP หรือ HTTPS ที่ถูกต้อง",
    "แก้ไขลิงก์อ้างอิง",
  ],
  "id-ID": [
    "Tautan referensi",
    "Lini produk produsen",
    "Masukkan URL HTTP atau HTTPS yang valid.",
    "Edit tautan referensi",
  ],
  "hi-IN": [
    "संदर्भ लिंक",
    "निर्माताओं की उत्पाद श्रृंखला",
    "मान्य HTTP या HTTPS URL दर्ज करें।",
    "संदर्भ लिंक संपादित करें",
  ],
  "ar-SA": [
    "رابط مرجعي",
    "تشكيلات منتجات المصنّعين",
    "أدخل عنوان HTTP أو HTTPS صالحًا.",
    "تحرير الرابط المرجعي",
  ],
  "fr-FR": [
    "Lien de référence",
    "Gammes des fabricants",
    "Saisissez une URL HTTP ou HTTPS valide.",
    "Modifier le lien de référence",
  ],
  "de-DE": [
    "Referenzlink",
    "Produktreihen der Hersteller",
    "Eine gültige HTTP- oder HTTPS-URL eingeben.",
    "Referenzlink bearbeiten",
  ],
  "es-ES": [
    "Enlace de referencia",
    "Gamas de fabricantes",
    "Introduce una URL HTTP o HTTPS válida.",
    "Editar el enlace de referencia",
  ],
  "pt-BR": [
    "Link de referência",
    "Linhas dos fabricantes",
    "Digite uma URL HTTP ou HTTPS válida.",
    "Editar link de referência",
  ],
  "it-IT": [
    "Link di riferimento",
    "Gamme dei produttori",
    "Inserisci un URL HTTP o HTTPS valido.",
    "Modifica link di riferimento",
  ],
  "nl-NL": [
    "Referentielink",
    "Productlijnen van fabrikanten",
    "Voer een geldige HTTP- of HTTPS-URL in.",
    "Referentielink bewerken",
  ],
  "pl-PL": [
    "Link referencyjny",
    "Oferta producentów",
    "Wprowadź prawidłowy adres HTTP lub HTTPS.",
    "Edytuj link referencyjny",
  ],
  "tr-TR": [
    "Referans bağlantısı",
    "Üreticilerin ürün serileri",
    "Geçerli bir HTTP veya HTTPS adresi girin.",
    "Referans bağlantısını düzenle",
  ],
  "ru-RU": [
    "Справочная ссылка",
    "Линейки производителей",
    "Введите действительный URL HTTP или HTTPS.",
    "Изменить справочную ссылку",
  ],
};
export function libraryReferenceLabels() {
  const [label, directory, invalid, edit] = labels[locale];
  return { label, directory, invalid, edit };
}

export function safeReferenceUrl(value?: string | null) {
  if (
    !value ||
    value.length > 2048 ||
    !/^https?:\/\//iu.test(value) ||
    /[\s\\\u0000-\u001f\u007f]/u.test(value)
  )
    return;
  try {
    const url = new URL(value);
    if (!url.hostname || url.username || url.password) return;
    return url.href;
  } catch {
    return undefined;
  }
}

export const manufacturerLineups = [
  ["abb", "ABB", "https://www.abb.com/global/en/areas/robotics/products"],
  ["denso", "DENSO", "https://www.denso-wave.com/en/robot/"],
  ["fanuc", "FANUC", "https://www.fanuc.eu/eu-en/robot-finder"],
  [
    "kassow-robots",
    "Kassow Robots",
    "https://www.kassowrobots.com/products/7-axis-collaborative-robot-arm-kr-series",
  ],
  [
    "kawasaki",
    "Kawasaki Robotics",
    "https://kawasakirobotics.com/tw/products/",
  ],
  [
    "kuka",
    "KUKA",
    "https://www.kuka.com/en-de/products/robot-systems/industrial-robots",
  ],
  [
    "mitsubishi-electric",
    "Mitsubishi Electric",
    "https://www.mitsubishielectric.com/fa/products/rbt/robot/",
  ],
  ["onrobot", "OnRobot", "https://onrobot.com/en/products"],
  ["qb-robotics", "qbrobotics", "https://qbrobotics.com/"],
  ["robotiq", "Robotiq", "https://robotiq.com/products/adaptive-grippers"],
  [
    "staubli",
    "Stäubli",
    "https://www.staubli.com/global/en/robotics/products/industrial-robots/cleanroom.html",
  ],
  [
    "techman",
    "Techman Robot",
    "https://www.tm-robot.com/zh-hant/product/tm-ai-cobot-s-series",
  ],
  [
    "universal-robots",
    "Universal Robots",
    "https://www.universal-robots.com/products/",
  ],
  [
    "wonik",
    "Wonik Robotics",
    "https://wonikrobotics.com/en/sub/product/hand.php",
  ],
  [
    "yaskawa",
    "Yaskawa Motoman",
    "https://www.motoman.com/en-us/products/robots/industrial",
  ],
] as const;
