import type { Locale } from "./locale";

export const workspaceScopeKeys = [
  "管理員操作：{0}",
  "僅隊伍成員可報名",
] as const;
type Row = readonly [string, string];
const packs = {
  "zh-TW": ["管理員操作：{0}", "僅隊伍成員可報名"],
  "en-US": ["Acting as admin: {0}", "Only team members can register"],
  "ja-JP": ["管理者として操作中：{0}", "チームメンバーのみ登録できます"],
  "ko-KR": ["관리자로 작업 중: {0}", "팀 구성원만 등록할 수 있습니다"],
  "vi-VN": [
    "Thao tác với quyền quản trị: {0}",
    "Chỉ thành viên đội mới được đăng ký",
  ],
  "th-TH": [
    "ดำเนินการในฐานะผู้ดูแล: {0}",
    "เฉพาะสมาชิกทีมเท่านั้นที่ลงทะเบียนได้",
  ],
  "id-ID": [
    "Bertindak sebagai admin: {0}",
    "Hanya anggota tim yang dapat mendaftar",
  ],
  "hi-IN": [
    "प्रशासक के रूप में कार्यरत: {0}",
    "केवल टीम सदस्य पंजीकरण कर सकते हैं",
  ],
  "ar-SA": ["العمل كمسؤول: {0}", "يمكن لأعضاء الفريق فقط التسجيل"],
  "fr-FR": [
    "Action en tant qu’administrateur : {0}",
    "Seuls les membres de l’équipe peuvent s’inscrire",
  ],
  "de-DE": ["Aktion als Admin: {0}", "Nur Teammitglieder können sich anmelden"],
  "es-ES": [
    "Actuando como administrador: {0}",
    "Solo los miembros del equipo pueden inscribirse",
  ],
  "pt-BR": [
    "Atuando como administrador: {0}",
    "Apenas membros da equipe podem se inscrever",
  ],
  "it-IT": [
    "Operazione come amministratore: {0}",
    "Solo i membri del team possono iscriversi",
  ],
  "nl-NL": [
    "Handelen als beheerder: {0}",
    "Alleen teamleden kunnen zich inschrijven",
  ],
  "pl-PL": [
    "Działanie jako administrator: {0}",
    "Tylko członkowie zespołu mogą się zarejestrować",
  ],
  "tr-TR": [
    "Yönetici olarak işlem: {0}",
    "Yalnızca ekip üyeleri kayıt olabilir",
  ],
  "ru-RU": [
    "Действие от имени администратора: {0}",
    "Только участники команды могут зарегистрироваться",
  ],
} satisfies Record<Locale, Row>;

export const workspaceScopeMessages = Object.fromEntries(
  Object.entries(packs).map(([locale, row]) => [
    locale,
    Object.fromEntries(
      workspaceScopeKeys.map((key, index) => [key, row[index]]),
    ),
  ]),
) as Record<Locale, Record<(typeof workspaceScopeKeys)[number], string>>;
