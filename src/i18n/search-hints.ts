import { locale, type Locale } from "./locale";
const names = ["model", "vendor", "category", "workspace", "taxonomy"] as const;
type SearchKind = (typeof names)[number];
// Field hints deliberately describe only the fields actually searched.
export const searchFieldHints: Record<
  Locale,
  readonly [string, string, string, string, string]
> = {
  "zh-TW": [
    "搜尋模型名稱",
    "搜尋廠商名稱",
    "搜尋分類名稱",
    "隊名或工作區 ID",
    "名稱或設定代碼",
  ],
  "en-US": [
    "Search model name",
    "Vendor name",
    "Category name",
    "Team name or workspace ID",
    "Name or config code",
  ],
  "ja-JP": [
    "モデル名を検索",
    "メーカー名",
    "カテゴリ名",
    "チーム名またはワークスペース ID",
    "名称または設定コード",
  ],
  "ko-KR": [
    "모델 이름 검색",
    "제조사 이름",
    "분류 이름",
    "팀 이름 또는 작업 공간 ID",
    "이름 또는 설정 코드",
  ],
  "vi-VN": [
    "Tìm tên mô hình",
    "Tên nhà sản xuất",
    "Tên danh mục",
    "Tên đội hoặc ID không gian làm việc",
    "Tên hoặc mã cấu hình",
  ],
  "th-TH": [
    "ค้นหาชื่อโมเดล",
    "ชื่อผู้ผลิต",
    "ชื่อหมวดหมู่",
    "ชื่อทีมหรือ ID พื้นที่ทำงาน",
    "ชื่อหรือรหัสการตั้งค่า",
  ],
  "id-ID": [
    "Cari nama model",
    "Nama vendor",
    "Nama kategori",
    "Nama tim atau ID ruang kerja",
    "Nama atau kode konfigurasi",
  ],
  "hi-IN": [
    "मॉडल का नाम खोजें",
    "विक्रेता का नाम",
    "श्रेणी का नाम",
    "टीम नाम या कार्यक्षेत्र ID",
    "नाम या कॉन्फ़िग कोड",
  ],
  "ar-SA": [
    "ابحث باسم النموذج",
    "اسم المورّد",
    "اسم الفئة",
    "اسم الفريق أو معرّف مساحة العمل",
    "الاسم أو رمز الإعداد",
  ],
  "fr-FR": [
    "Nom du modèle",
    "Nom du fabricant",
    "Nom de la catégorie",
    "Nom d’équipe ou ID d’espace",
    "Nom ou code de configuration",
  ],
  "de-DE": [
    "Modellname suchen",
    "Herstellername",
    "Kategoriename",
    "Teamname oder Arbeitsbereich-ID",
    "Name oder Konfigurationscode",
  ],
  "es-ES": [
    "Buscar nombre del modelo",
    "Nombre del fabricante",
    "Nombre de categoría",
    "Nombre del equipo o ID del espacio",
    "Nombre o código de configuración",
  ],
  "pt-BR": [
    "Buscar nome do modelo",
    "Nome do fabricante",
    "Nome da categoria",
    "Nome da equipe ou ID do espaço",
    "Nome ou código de configuração",
  ],
  "it-IT": [
    "Cerca nome del modello",
    "Nome del produttore",
    "Nome della categoria",
    "Nome del team o ID area di lavoro",
    "Nome o codice di configurazione",
  ],
  "nl-NL": [
    "Zoek modelnaam",
    "Leveranciersnaam",
    "Categorienaam",
    "Teamnaam of werkruimte-ID",
    "Naam of configuratiecode",
  ],
  "pl-PL": [
    "Szukaj nazwy modelu",
    "Nazwa producenta",
    "Nazwa kategorii",
    "Nazwa zespołu lub ID obszaru",
    "Nazwa lub kod konfiguracji",
  ],
  "tr-TR": [
    "Model adı ara",
    "Üretici adı",
    "Kategori adı",
    "Takım adı veya çalışma alanı ID",
    "Ad veya yapılandırma kodu",
  ],
  "ru-RU": [
    "Поиск по имени модели",
    "Имя производителя",
    "Название категории",
    "Имя команды или ID пространства",
    "Имя или код настройки",
  ],
};
export const searchHint = (kind: SearchKind) =>
  searchFieldHints[locale][names.indexOf(kind)];
