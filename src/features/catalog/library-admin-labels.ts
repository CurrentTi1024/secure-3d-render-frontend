import { locale, type Locale } from "../../i18n/locale";

const labels: Record<Locale, readonly [string, string, string, string]> = {
  "zh-TW": [
    "上傳標準模型",
    "尚未連接官網上傳服務。",
    "無法確認官網上傳權限。",
    "標準模型已上傳。",
  ],
  "en-US": [
    "Upload standard model",
    "The official website upload service is not connected.",
    "The official website could not verify upload permission.",
    "Standard model uploaded.",
  ],
  "ja-JP": [
    "標準モデルをアップロード",
    "公式サイトのアップロードサービスに接続されていません。",
    "公式サイトでアップロード権限を確認できませんでした。",
    "標準モデルをアップロードしました。",
  ],
  "ko-KR": [
    "표준 모델 업로드",
    "공식 웹사이트의 업로드 서비스가 연결되지 않았습니다.",
    "공식 웹사이트에서 업로드 권한을 확인할 수 없습니다.",
    "표준 모델을 업로드했습니다.",
  ],
  "vi-VN": [
    "Tải lên mô hình chuẩn",
    "Dịch vụ tải lên của trang web chính thức chưa được kết nối.",
    "Trang web chính thức chưa xác minh được quyền tải lên.",
    "Đã tải lên mô hình chuẩn.",
  ],
  "th-TH": [
    "อัปโหลดโมเดลมาตรฐาน",
    "ยังไม่ได้เชื่อมต่อบริการอัปโหลดของเว็บไซต์ทางการ",
    "เว็บไซต์ทางการไม่สามารถยืนยันสิทธิ์อัปโหลดได้",
    "อัปโหลดโมเดลมาตรฐานแล้ว",
  ],
  "id-ID": [
    "Unggah model standar",
    "Layanan unggah situs resmi belum terhubung.",
    "Situs resmi tidak dapat memverifikasi izin unggah.",
    "Model standar telah diunggah.",
  ],
  "hi-IN": [
    "मानक मॉडल अपलोड करें",
    "आधिकारिक वेबसाइट की अपलोड सेवा कनेक्ट नहीं है।",
    "आधिकारिक वेबसाइट अपलोड की अनुमति की पुष्टि नहीं कर सकी।",
    "मानक मॉडल अपलोड हो गया।",
  ],
  "ar-SA": [
    "رفع نموذج قياسي",
    "خدمة الرفع في الموقع الرسمي غير متصلة.",
    "تعذّر على الموقع الرسمي التحقق من صلاحية الرفع.",
    "رُفع النموذج القياسي.",
  ],
  "fr-FR": [
    "Téléverser un modèle standard",
    "Le service de téléversement du site officiel n’est pas connecté.",
    "Le site officiel n’a pas pu vérifier l’autorisation de téléverser.",
    "Modèle standard téléversé.",
  ],
  "de-DE": [
    "Standardmodell hochladen",
    "Der Upload-Dienst der offiziellen Website ist nicht verbunden.",
    "Die offizielle Website konnte die Upload-Berechtigung nicht bestätigen.",
    "Standardmodell hochgeladen.",
  ],
  "es-ES": [
    "Subir modelo estándar",
    "El servicio de subida del sitio oficial no está conectado.",
    "El sitio oficial no pudo verificar el permiso de subida.",
    "Modelo estándar subido.",
  ],
  "pt-BR": [
    "Enviar modelo padrão",
    "O serviço de envio do site oficial não está conectado.",
    "O site oficial não pôde verificar a permissão de envio.",
    "Modelo padrão enviado.",
  ],
  "it-IT": [
    "Carica modello standard",
    "Il servizio di caricamento del sito ufficiale non è collegato.",
    "Il sito ufficiale non ha potuto verificare l’autorizzazione al caricamento.",
    "Modello standard caricato.",
  ],
  "nl-NL": [
    "Standaardmodel uploaden",
    "De uploadservice van de officiële website is niet verbonden.",
    "De officiële website kon de uploadrechten niet verifiëren.",
    "Standaardmodel geüpload.",
  ],
  "pl-PL": [
    "Prześlij model standardowy",
    "Usługa przesyłania oficjalnej witryny nie jest połączona.",
    "Oficjalna witryna nie mogła zweryfikować uprawnień do przesyłania.",
    "Przesłano model standardowy.",
  ],
  "tr-TR": [
    "Standart model yükle",
    "Resmî sitenin yükleme hizmeti bağlı değil.",
    "Resmî site yükleme iznini doğrulayamadı.",
    "Standart model yüklendi.",
  ],
  "ru-RU": [
    "Загрузить стандартную модель",
    "Служба загрузки официального сайта не подключена.",
    "Официальный сайт не смог подтвердить право загрузки.",
    "Стандартная модель загружена.",
  ],
};

export function libraryAdminLabels() {
  const [title, offline, denied, success] = labels[locale];
  return { title, offline, denied, success };
}
