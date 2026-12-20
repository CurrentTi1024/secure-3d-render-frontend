import type { Locale } from "./locale";

export const archiveImportMessages: Record<
  Exclude<Locale, "zh-TW">,
  Readonly<Record<string, string>>
> = {
  "en-US": {
    "GLB、URDF、ZIP 或 7z · 最大 32 MiB": "GLB, URDF, ZIP or 7z · Max. 32 MiB",
    "請選擇 32 MiB 以內的 GLB、URDF、ZIP 或 7z 檔案。":
      "Choose a GLB, URDF, ZIP or 7z file no larger than 32 MiB.",
    "每次只匯入一個檔案。URDF 的相依檔案請打包成一個 ZIP 或 7z。":
      "Import one file at a time. Put URDF dependencies in one ZIP or 7z archive.",
    "不含外部相依檔案的 URDF 可直接上傳。若引用網格或貼圖，請將一個 URDF 和相依檔案依原目錄結構打包成未加密的 ZIP 或 7z。":
      "Upload a self-contained URDF directly. For meshes or textures, put exactly one URDF and its dependencies in one unencrypted ZIP or 7z archive. Keep the original folder structure.",
  },
  "ja-JP": {
    "GLB、URDF、ZIP 或 7z · 最大 32 MiB": "GLB、URDF、ZIP、7z · 最大 32 MiB",
    "請選擇 32 MiB 以內的 GLB、URDF、ZIP 或 7z 檔案。":
      "32 MiB 以下の GLB、URDF、ZIP または 7z ファイルを選択してください。",
    "每次只匯入一個檔案。URDF 的相依檔案請打包成一個 ZIP 或 7z。":
      "一度に読み込めるのは 1 ファイルです。URDF の依存ファイルは 1 つの ZIP または 7z にまとめてください。",
    "不含外部相依檔案的 URDF 可直接上傳。若引用網格或貼圖，請將一個 URDF 和相依檔案依原目錄結構打包成未加密的 ZIP 或 7z。":
      "外部ファイルを参照しない URDF はそのままアップロードできます。メッシュやテクスチャを参照する場合は、元のフォルダー構成を保ち、URDF を 1 つだけ含めて依存ファイルと一緒に暗号化されていない ZIP または 7z にまとめてください。",
  },
  "ko-KR": {
    "GLB、URDF、ZIP 或 7z · 最大 32 MiB":
      "GLB, URDF, ZIP 또는 7z · 최대 32 MiB",
    "請選擇 32 MiB 以內的 GLB、URDF、ZIP 或 7z 檔案。":
      "32 MiB 이하의 GLB, URDF, ZIP 또는 7z 파일을 선택하세요.",
    "每次只匯入一個檔案。URDF 的相依檔案請打包成一個 ZIP 或 7z。":
      "한 번에 파일 하나만 가져올 수 있습니다. URDF 참조 파일은 하나의 ZIP 또는 7z로 묶으세요.",
    "不含外部相依檔案的 URDF 可直接上傳。若引用網格或貼圖，請將一個 URDF 和相依檔案依原目錄結構打包成未加密的 ZIP 或 7z。":
      "외부 파일이 필요 없는 URDF는 바로 업로드하세요. 메시나 텍스처를 참조한다면 원래 폴더 구조를 유지하며 URDF 파일 하나와 참조 파일을 암호화하지 않은 ZIP 또는 7z 하나에 담으세요.",
  },
  "vi-VN": {
    "GLB、URDF、ZIP 或 7z · 最大 32 MiB":
      "GLB, URDF, ZIP hoặc 7z · Tối đa 32 MiB",
    "請選擇 32 MiB 以內的 GLB、URDF、ZIP 或 7z 檔案。":
      "Chọn tệp GLB, URDF, ZIP hoặc 7z không quá 32 MiB.",
    "每次只匯入一個檔案。URDF 的相依檔案請打包成一個 ZIP 或 7z。":
      "Mỗi lần chỉ nhập một tệp. Gói các tệp phụ thuộc của URDF vào một tệp ZIP hoặc 7z.",
    "不含外部相依檔案的 URDF 可直接上傳。若引用網格或貼圖，請將一個 URDF 和相依檔案依原目錄結構打包成未加密的 ZIP 或 7z。":
      "Có thể tải lên trực tiếp URDF không có tệp phụ thuộc. Nếu dùng lưới hoặc họa tiết, gói đúng một URDF và các tệp phụ thuộc vào một tệp ZIP hoặc 7z không mã hóa, giữ nguyên cấu trúc thư mục.",
  },
  "th-TH": {
    "GLB、URDF、ZIP 或 7z · 最大 32 MiB":
      "GLB, URDF, ZIP หรือ 7z · สูงสุด 32 MiB",
    "請選擇 32 MiB 以內的 GLB、URDF、ZIP 或 7z 檔案。":
      "เลือกไฟล์ GLB, URDF, ZIP หรือ 7z ขนาดไม่เกิน 32 MiB",
    "每次只匯入一個檔案。URDF 的相依檔案請打包成一個 ZIP 或 7z。":
      "นำเข้าได้ครั้งละหนึ่งไฟล์ ให้รวมไฟล์ที่ URDF อ้างอิงไว้ใน ZIP หรือ 7z ไฟล์เดียว",
    "不含外部相依檔案的 URDF 可直接上傳。若引用網格或貼圖，請將一個 URDF 和相依檔案依原目錄結構打包成未加密的 ZIP 或 7z。":
      "อัปโหลด URDF ที่ไม่อ้างอิงไฟล์ภายนอกได้โดยตรง หากมีเมชหรือพื้นผิว ให้รวม URDF เพียงหนึ่งไฟล์กับไฟล์ที่อ้างอิงไว้ใน ZIP หรือ 7z ที่ไม่เข้ารหัส โดยคงโครงสร้างโฟลเดอร์เดิม",
  },
  "id-ID": {
    "GLB、URDF、ZIP 或 7z · 最大 32 MiB":
      "GLB, URDF, ZIP atau 7z · Maks. 32 MiB",
    "請選擇 32 MiB 以內的 GLB、URDF、ZIP 或 7z 檔案。":
      "Pilih berkas GLB, URDF, ZIP atau 7z dengan ukuran maksimal 32 MiB.",
    "每次只匯入一個檔案。URDF 的相依檔案請打包成一個 ZIP 或 7z。":
      "Impor satu berkas setiap kali. Masukkan dependensi URDF ke satu arsip ZIP atau 7z.",
    "不含外部相依檔案的 URDF 可直接上傳。若引用網格或貼圖，請將一個 URDF 和相依檔案依原目錄結構打包成未加密的 ZIP 或 7z。":
      "Unggah langsung URDF yang tidak merujuk berkas eksternal. Jika merujuk mesh atau tekstur, simpan tepat satu URDF beserta dependensinya dalam satu arsip ZIP atau 7z yang tidak dienkripsi. Pertahankan struktur folder aslinya.",
  },
  "hi-IN": {
    "GLB、URDF、ZIP 或 7z · 最大 32 MiB":
      "GLB, URDF, ZIP या 7z · अधिकतम 32 MiB",
    "請選擇 32 MiB 以內的 GLB、URDF、ZIP 或 7z 檔案。":
      "32 MiB या उससे छोटी GLB, URDF, ZIP या 7z फ़ाइल चुनें।",
    "每次只匯入一個檔案。URDF 的相依檔案請打包成一個 ZIP 或 7z。":
      "एक बार में एक फ़ाइल इंपोर्ट करें। URDF की सहायक फ़ाइलों को एक ZIP या 7z में रखें।",
    "不含外部相依檔案的 URDF 可直接上傳。若引用網格或貼圖，請將一個 URDF 和相依檔案依原目錄結構打包成未加密的 ZIP 或 7z。":
      "बाहरी फ़ाइलों के बिना URDF सीधे अपलोड करें। अगर वह मेश या टेक्सचर का उपयोग करती है, तो ठीक एक URDF और उसकी सहायक फ़ाइलें बिना एन्क्रिप्शन वाले एक ZIP या 7z में रखें। फ़ोल्डर की मूल संरचना बनाए रखें।",
  },
  "ar-SA": {
    "GLB、URDF、ZIP 或 7z · 最大 32 MiB":
      "GLB أو URDF أو ZIP أو 7z · الحد الأقصى 32 MiB",
    "請選擇 32 MiB 以內的 GLB、URDF、ZIP 或 7z 檔案。":
      "اختر ملف GLB أو URDF أو ZIP أو 7z لا يتجاوز 32 MiB.",
    "每次只匯入一個檔案。URDF 的相依檔案請打包成一個 ZIP 或 7z。":
      "استورد ملفًا واحدًا في كل مرة. ضع الملفات التابعة لـ URDF في أرشيف ZIP أو 7z واحد.",
    "不含外部相依檔案的 URDF 可直接上傳。若引用網格或貼圖，請將一個 URDF 和相依檔案依原目錄結構打包成未加密的 ZIP 或 7z。":
      "ارفع ملف URDF المستقل مباشرةً. إذا كان يشير إلى شبكات هندسية أو خامات، فضع ملف URDF واحدًا فقط وملفاته التابعة في أرشيف ZIP أو 7z غير مشفّر مع إبقاء بنية المجلدات الأصلية.",
  },
  "fr-FR": {
    "GLB、URDF、ZIP 或 7z · 最大 32 MiB": "GLB, URDF, ZIP ou 7z · 32 MiB max.",
    "請選擇 32 MiB 以內的 GLB、URDF、ZIP 或 7z 檔案。":
      "Sélectionnez un fichier GLB, URDF, ZIP ou 7z de 32 MiB maximum.",
    "每次只匯入一個檔案。URDF 的相依檔案請打包成一個 ZIP 或 7z。":
      "Importez un fichier à la fois. Regroupez les dépendances de l’URDF dans une seule archive ZIP ou 7z.",
    "不含外部相依檔案的 URDF 可直接上傳。若引用網格或貼圖，請將一個 URDF 和相依檔案依原目錄結構打包成未加密的 ZIP 或 7z。":
      "Téléversez directement un URDF autonome. S’il fait référence à des maillages ou des textures, placez exactement un fichier URDF et ses dépendances dans une archive ZIP ou 7z non chiffrée, sans modifier l’arborescence.",
  },
  "de-DE": {
    "GLB、URDF、ZIP 或 7z · 最大 32 MiB":
      "GLB, URDF, ZIP oder 7z · Max. 32 MiB",
    "請選擇 32 MiB 以內的 GLB、URDF、ZIP 或 7z 檔案。":
      "Wählen Sie eine GLB-, URDF-, ZIP- oder 7z-Datei mit höchstens 32 MiB.",
    "每次只匯入一個檔案。URDF 的相依檔案請打包成一個 ZIP 或 7z。":
      "Importieren Sie jeweils eine Datei. Legen Sie die URDF-Abhängigkeiten in ein einziges ZIP- oder 7z-Archiv.",
    "不含外部相依檔案的 URDF 可直接上傳。若引用網格或貼圖，請將一個 URDF 和相依檔案依原目錄結構打包成未加密的 ZIP 或 7z。":
      "Laden Sie eine eigenständige URDF-Datei direkt hoch. Bei externen Meshes oder Texturen gehören exakt eine URDF-Datei und ihre Abhängigkeiten in ein unverschlüsseltes ZIP- oder 7z-Archiv. Behalten Sie die ursprüngliche Ordnerstruktur bei.",
  },
  "es-ES": {
    "GLB、URDF、ZIP 或 7z · 最大 32 MiB": "GLB, URDF, ZIP o 7z · Máx. 32 MiB",
    "請選擇 32 MiB 以內的 GLB、URDF、ZIP 或 7z 檔案。":
      "Selecciona un archivo GLB, URDF, ZIP o 7z de 32 MiB como máximo.",
    "每次只匯入一個檔案。URDF 的相依檔案請打包成一個 ZIP 或 7z。":
      "Importa un archivo cada vez. Agrupa las dependencias del URDF en un único ZIP o 7z.",
    "不含外部相依檔案的 URDF 可直接上傳。若引用網格或貼圖，請將一個 URDF 和相依檔案依原目錄結構打包成未加密的 ZIP 或 7z。":
      "Sube directamente un URDF autónomo. Si hace referencia a mallas o texturas, guarda exactamente un URDF y sus dependencias en un ZIP o 7z sin cifrar. Conserva la estructura de carpetas original.",
  },
  "pt-BR": {
    "GLB、URDF、ZIP 或 7z · 最大 32 MiB": "GLB, URDF, ZIP ou 7z · Máx. 32 MiB",
    "請選擇 32 MiB 以內的 GLB、URDF、ZIP 或 7z 檔案。":
      "Escolha um arquivo GLB, URDF, ZIP ou 7z de até 32 MiB.",
    "每次只匯入一個檔案。URDF 的相依檔案請打包成一個 ZIP 或 7z。":
      "Importe um arquivo por vez. Reúna as dependências do URDF em um único ZIP ou 7z.",
    "不含外部相依檔案的 URDF 可直接上傳。若引用網格或貼圖，請將一個 URDF 和相依檔案依原目錄結構打包成未加密的 ZIP 或 7z。":
      "Envie diretamente um URDF que não dependa de outros arquivos. Se ele usar malhas ou texturas, coloque exatamente um URDF e suas dependências em um ZIP ou 7z não criptografado. Mantenha a estrutura original de pastas.",
  },
  "it-IT": {
    "GLB、URDF、ZIP 或 7z · 最大 32 MiB": "GLB, URDF, ZIP o 7z · Max 32 MiB",
    "請選擇 32 MiB 以內的 GLB、URDF、ZIP 或 7z 檔案。":
      "Scegli un file GLB, URDF, ZIP o 7z di massimo 32 MiB.",
    "每次只匯入一個檔案。URDF 的相依檔案請打包成一個 ZIP 或 7z。":
      "Importa un file alla volta. Raggruppa le dipendenze dell’URDF in un unico archivio ZIP o 7z.",
    "不含外部相依檔案的 URDF 可直接上傳。若引用網格或貼圖，請將一個 URDF 和相依檔案依原目錄結構打包成未加密的 ZIP 或 7z。":
      "Carica direttamente un URDF autonomo. Se usa mesh o texture esterne, inserisci esattamente un URDF e le sue dipendenze in un archivio ZIP o 7z non cifrato. Mantieni la struttura originale delle cartelle.",
  },
  "nl-NL": {
    "GLB、URDF、ZIP 或 7z · 最大 32 MiB": "GLB, URDF, ZIP of 7z · Max. 32 MiB",
    "請選擇 32 MiB 以內的 GLB、URDF、ZIP 或 7z 檔案。":
      "Kies een GLB-, URDF-, ZIP- of 7z-bestand van maximaal 32 MiB.",
    "每次只匯入一個檔案。URDF 的相依檔案請打包成一個 ZIP 或 7z。":
      "Importeer één bestand tegelijk. Bundel de URDF-afhankelijkheden in één ZIP- of 7z-archief.",
    "不含外部相依檔案的 URDF 可直接上傳。若引用網格或貼圖，請將一個 URDF 和相依檔案依原目錄結構打包成未加密的 ZIP 或 7z。":
      "Upload een zelfstandig URDF-bestand rechtstreeks. Verwijst het naar meshes of texturen, plaats dan precies één URDF en de afhankelijkheden in een onversleuteld ZIP- of 7z-archief. Behoud de oorspronkelijke mappenstructuur.",
  },
  "pl-PL": {
    "GLB、URDF、ZIP 或 7z · 最大 32 MiB":
      "GLB, URDF, ZIP lub 7z · Maks. 32 MiB",
    "請選擇 32 MiB 以內的 GLB、URDF、ZIP 或 7z 檔案。":
      "Wybierz plik GLB, URDF, ZIP lub 7z o rozmiarze do 32 MiB.",
    "每次只匯入一個檔案。URDF 的相依檔案請打包成一個 ZIP 或 7z。":
      "Importuj po jednym pliku. Zbierz pliki zależne URDF w jednym archiwum ZIP lub 7z.",
    "不含外部相依檔案的 URDF 可直接上傳。若引用網格或貼圖，請將一個 URDF 和相依檔案依原目錄結構打包成未加密的 ZIP 或 7z。":
      "Prześlij samodzielny plik URDF bezpośrednio. Jeśli korzysta z siatek lub tekstur, umieść dokładnie jeden plik URDF wraz z jego zależnościami w niezaszyfrowanym archiwum ZIP lub 7z. Zachowaj oryginalny układ folderów.",
  },
  "tr-TR": {
    "GLB、URDF、ZIP 或 7z · 最大 32 MiB":
      "GLB, URDF, ZIP veya 7z · En fazla 32 MiB",
    "請選擇 32 MiB 以內的 GLB、URDF、ZIP 或 7z 檔案。":
      "32 MiB’ı aşmayan bir GLB, URDF, ZIP veya 7z dosyası seçin.",
    "每次只匯入一個檔案。URDF 的相依檔案請打包成一個 ZIP 或 7z。":
      "Her seferinde bir dosya içe aktarın. URDF bağımlılıklarını tek bir ZIP veya 7z arşivinde toplayın.",
    "不含外部相依檔案的 URDF 可直接上傳。若引用網格或貼圖，請將一個 URDF 和相依檔案依原目錄結構打包成未加密的 ZIP 或 7z。":
      "Dış dosyalara başvurmayan bir URDF’yi doğrudan yükleyin. Geometri ağı veya doku kullanıyorsa tam bir URDF dosyasını ve bağımlılıklarını şifrelenmemiş bir ZIP ya da 7z arşivinde toplayın. Orijinal klasör yapısını koruyun.",
  },
  "ru-RU": {
    "GLB、URDF、ZIP 或 7z · 最大 32 MiB": "GLB, URDF, ZIP или 7z · До 32 MiB",
    "請選擇 32 MiB 以內的 GLB、URDF、ZIP 或 7z 檔案。":
      "Выберите файл GLB, URDF, ZIP или 7z размером до 32 MiB.",
    "每次只匯入一個檔案。URDF 的相依檔案請打包成一個 ZIP 或 7z。":
      "Импортируйте по одному файлу. Поместите зависимости URDF в один архив ZIP или 7z.",
    "不含外部相依檔案的 URDF 可直接上傳。若引用網格或貼圖，請將一個 URDF 和相依檔案依原目錄結構打包成未加密的 ZIP 或 7z。":
      "Самодостаточный файл URDF можно загрузить напрямую. Если он ссылается на сетки или текстуры, поместите ровно один URDF и его зависимости в незашифрованный архив ZIP или 7z. Сохраните исходную структуру папок.",
  },
};
