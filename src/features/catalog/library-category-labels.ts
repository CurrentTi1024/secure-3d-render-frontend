import { locale, t, type Locale } from "../../i18n/locale";
import type { LibraryFilterCategory } from "../../shared/library-taxonomy";

const words: Record<Locale, readonly [string, string, string, string, string]> =
  {
    "zh-TW": ["末端工具", "靈巧手", "四足機器人", "零件", "未分類"],
    "en-US": [
      "End effectors",
      "Dexterous hands",
      "Quadrupeds",
      "Parts",
      "Unclassified",
    ],
    "ja-JP": [
      "エンドエフェクター",
      "多指ハンド",
      "四足歩行ロボット",
      "部品",
      "未分類",
    ],
    "ko-KR": ["엔드 이펙터", "다지 로봇 손", "사족 로봇", "부품", "미분류"],
    "vi-VN": [
      "Công cụ đầu cuối",
      "Bàn tay khéo léo",
      "Robot bốn chân",
      "Linh kiện",
      "Chưa phân loại",
    ],
    "th-TH": [
      "อุปกรณ์ปลายแขน",
      "มือกลหลายข้อต่อ",
      "หุ่นยนต์สี่ขา",
      "ชิ้นส่วน",
      "ยังไม่จัดหมวดหมู่",
    ],
    "id-ID": [
      "Alat ujung lengan",
      "Tangan robot terampil",
      "Robot berkaki empat",
      "Komponen",
      "Belum diklasifikasikan",
    ],
    "hi-IN": [
      "एंड इफ़ेक्टर",
      "बहु-उंगली रोबोटिक हाथ",
      "चार पैरों वाले रोबोट",
      "पुर्जे",
      "अवर्गीकृत",
    ],
    "ar-SA": [
      "أدوات طرفية",
      "أيدٍ روبوتية مرنة",
      "روبوتات رباعية الأرجل",
      "قطع",
      "غير مصنّفة",
    ],
    "fr-FR": [
      "Effecteurs terminaux",
      "Mains robotiques dextres",
      "Robots quadrupèdes",
      "Pièces",
      "Non classés",
    ],
    "de-DE": [
      "Endeffektoren",
      "Geschickte Roboterhände",
      "Vierbeinige Roboter",
      "Bauteile",
      "Nicht klassifiziert",
    ],
    "es-ES": [
      "Efectores finales",
      "Manos robóticas diestras",
      "Robots cuadrúpedos",
      "Piezas",
      "Sin clasificar",
    ],
    "pt-BR": [
      "Efetores finais",
      "Mãos robóticas hábeis",
      "Robôs quadrúpedes",
      "Peças",
      "Não classificados",
    ],
    "it-IT": [
      "Organi terminali",
      "Mani robotiche destre",
      "Robot quadrupedi",
      "Componenti",
      "Non classificati",
    ],
    "nl-NL": [
      "Eindeffectoren",
      "Behendige robothanden",
      "Vierpotige robots",
      "Onderdelen",
      "Niet ingedeeld",
    ],
    "pl-PL": [
      "Efektory końcowe",
      "Zręczne dłonie robotyczne",
      "Roboty czworonożne",
      "Części",
      "Niesklasyfikowane",
    ],
    "tr-TR": [
      "Uç efektörler",
      "Becerikli robot elleri",
      "Dört ayaklı robotlar",
      "Parçalar",
      "Sınıflandırılmamış",
    ],
    "ru-RU": [
      "Концевые инструменты",
      "Многопальцевые кисти",
      "Четвероногие роботы",
      "Детали",
      "Без категории",
    ],
  };
const advanced = [
  "tool",
  "dexterous_hand",
  "quadruped",
  "part",
  "unclassified",
] as const;

export function libraryCategoryLabel(
  category: LibraryFilterCategory,
  displayName?: string,
): string {
  if (category === "arm") return t("機械手臂");
  if (category === "gripper") return t("夾爪");
  const index = advanced.findIndex((id) => id === category);
  return index >= 0 ? words[locale][index] : displayName || words[locale][4];
}
