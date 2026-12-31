# Workshop V2.4 前端整合、功能與驗收

本文件是目前唯一有效的前端設計說明；API schema、狀態機、PG 資料與業務規則以 [API V2.4 契約](https://github.com/CurrentTi1024/secure-3d-render-api/tree/main/docs/v2.4) 為準。歷史設計版本由 Git 紀錄保存，不再作為正式操作指引。

## 路由與通訊

- React 18 + TypeScript + Vite，React Router 維護可深連結的正式路由（見 README）。切換頁面或隊伍時取消舊查詢，未儲存／處理中的編輯和生成有離開保護。舊網址導向對應現行路由，已停用的 legacy 路徑回 404。
- `src/shared/stage-http.ts` 是單一 Axios instance 與精確路由白名單。業務 API 使用同源 `POST /api/workbench/v1/…`（40 C）或 `/api/image2cad/v1/…`（6 A），依白名單切換 Axios baseURL，保留相對 suffix 與 access/context 身分核對；HTTP 非 200 顯示 error，HTTP 200 但 code 非 0 顯示後端英文 message 的 warning；缺欄位／多欄位、錯誤二進位回應不得視為成功。原始 PNG 必須符合 MIME、大小、簽名與解碼檢查；關閉、切換作用域時釋放短期 object URL。
- OAuth2 Proxy is the only authentication flow. The browser sends same-origin session cookies; the proxy injects the verified official bearer into protected API requests. No browser token input, token callback, or token persistence. Backend enforces roster and explicit workspace scope. The live demo authorizes roster access before mounting its isolated fixture; the frozen prototype is only a historical visual test artifact. Default workspace is chosen deterministically by the API; accounts without active teams cannot access any Workshop tool. All media credentials remain route-specific.
- 團隊隔離使用服務端已驗證的 `access/context`（官網原始文字 team_id；activeTeamId 與 workspaces[].teamId），明確切隊時 URL teamId／`X-Team-Id` 是範圍選擇，不是身分聲明；使用隱含隊伍時以 `X-Expected-Team-Id` 防止作用域漂移。角色、寫入能力及全域 Library Admin 由伺服器驗證。Admin 可明確選擇其他有效隊伍，仍用自己 bearer 與 NT、不可代報；本人為該隊有效成員才依普通成員申請報名。切換隊伍重置任務、模型選擇與草稿。裁切、管理功能同時需正式服務能力與授權，不從網址或本機角色推斷。

## 建模及任務

- Image2CAD 互動分割及遮罩影片預覽只在 `image/segment`、`video/segment`、`video/propagate`、`video/preview` 收到完整的 HTTP 200 `{"code":429,"message":"Image2CAD busy.","data":null}` 時自動退避重試，首次加最多 3 次（預設等待 10/20/30 秒，各加 0–250 ms 隨機抖動；access/context.mediaLimits.interactiveRetryBaseSeconds 直接取得 DB 有效值，三次按 1/2/3 倍計算）；保留同一份完整輸入／requestId。等待期間維持原載入狀態、不中途提示；全部用盡才顯示一次本地化「服務忙碌中，請稍後再試」。取消、切換素材／身分／頁面停止後續重試，其他業務錯誤、HTTP 429/503 與網路錯誤不自動重送，仍顯示既有原始提示。上傳、建立或消費正式 job 不適用此規則。

- 單圖、多圖及影片暫停畫面：模型名稱共同置於原始素材/分割預覽兩欄上方。兩欄等寬、等高且桌面同列；手機改為上下同尺寸面板。原始畫面與彩色 mask canvas 採同一原始寬高比、完整 contain 顯示及中心對齊，明確約束 grid/canvas 尺寸，禁止裁切物體或拉伸以填滿容器。分割影格回應若不符合原尺寸/同一 frameIndex 與相對 PTS/灰度 PNG base64/契約欄位，分別顯示工程診斷碼 VIDEO_SEGMENT_RESPONSE_DIMENSIONS / FRAME / MASK / SCHEMA；不忽略錯誤、不放寬契約、不派送 job。傳播前需有效分割預覽，傳播後取得真正可解碼及播放的帶遮罩 MP4 與已驗證的全部 16 個影格／mask 才允許送出。
- 影像上傳 PNG/JPEG 或 MP4/WebM；依實際支援的內容識別並正規化錯誤或缺漏的 MIME，保留原始位元組及 SHA-256。影片使用 `requestVideoFrameCallback` 的實際 mediaTime 相對首個呈現樣本，對映服務端 PTS（不猜 FPS 或以 seek 時間自認成功）。使用者選檔後可立即本機播放，背景自動上傳暫存；播放到目標畫面暫停，直接在影片上標記，不需分別點擊準備、截幀及重新選幀。單圖、多圖與影片皆有個別點擦除、復原/重做及清空（可復原），每張照片或影格的歷史互不影響。瀏覽器保留完整點選草稿，不截斷超額點位；現行 Provider wire snapshot 仍維持最多 64 個影格、每格 64 個點且每個已提交影格至少一個保留點，超出時明示服務限制並可編輯恢復，待 Provider 實測修訂後再鬆綁送出契約。分割與追蹤都傳依 frameIndex 遞增的完整 prompts，無 provider revision、objectId 或黏性 Pod；分割為純計算不需 requestId，追蹤重送同一請求保留 requestId，回傳不可變 propagationId；遮罩影片預覽使用同一 propagationId。點位異動或來源更換即撤銷舊結果並忽略遲到回應；僅播放／seek 不變更已有確認快照，預覽圖明示對應的影格。正式送出凍結 propagationId、尺寸、frameCount 與 16 組實際解碼的 RGB 影格和對應遮罩；僅傳 16 張原始影格（不含影片），不依賴 provider 暫存；換來源／退出／成功送出後由前端撤銷 Blob URL、取消請求；provider 以共享儲存 TTL 回收，不依賴 close 或 Pod 本地狀態。
- Text2CAD 固定產出 URDF ZIP、不提供 GLB/URDF 格式選擇。初始頁保留模型名稱與描述範例；「開始需求確認」後左欄變為 AI 建模引導，右欄固定顯示初始頁的描述範例與提示，不顯示問答歷史；完整歷史仍用於記憶體中的 PromptCheck payload。每輪發 `job/text-create`：`{conversationId,requestId,name,messages:[{role,content}],locale}`；每次邏輯請求新 requestId、同輪網路重試保留完整 payload。`stage=question` 與 `confirm` 均為 passed=false、不建立任務；`feedback` 是單一 Markdown 字串。只有一個連續 A./B./C. 編號的 single/multi fenced block 才轉為選擇按鈕，普通 Markdown、安全 GFM 表格、程式碼及不合規格式按普通內容呈現；禁止執行 HTML 或載入 AI 任意遠端資源。最終規格顯示於左欄，「需要調整（N）」展開輸入框、送 n+換行+補充，「確認生成（Y）」送 y；只在明確送出 y 且伺服器回 `stage=passed,passed=true,feedback=""` 後，使用全新的 requestId 發出同一路徑正式生成 payload `{requestId,name,prompt,options:{format:"urdf"}}`；prompt 是精確確認過的上一輪 assistant feedback。正式生成回應遺失時保留該 UUID 及完整輸入，不重跑 PromptCheck、不重複建立任務；有效 JobResult 才跳轉任務中心。等待使用統一的彩色平台遊戲風格 RobotRunner（奔跑、跳躍、追逐金色立方體）、提醒不刷新、支援 reduced motion，逾時依環境變數；不使用假進度或生成 slot。取消未確認的本機引導只取消瀏覽器等待並忽略遲到結果，最終確認請求執行中不提供誤導性取消。前端僅在目前頁面記憶體保留原始描述、重試精確歷史及 passed 判斷；不持久化對話到 PG 或 localStorage。後端只驗證身分、隊伍、輸入 schema 及正式命令冪等；PromptCheck 是產品引導，不是安全授權。
- 初始描述去除首尾空白一次，不作 Unicode normalization；多輪歷史最多 129 筆、合計 32,000 Unicode code points（非 UTF-16 長度），超限提示返回精簡描述。保留 Tab、CR、LF，拒絕不支援控制字元與孤立 surrogate。名稱使用固定 SINGLE- 前綴和使用者輸入後綴；同一 payload 的重送沿用 requestId，驗證 receipt，確定 queued/running/pending_review 等合法狀態後才導入任務頁。
- 任務 8 階段：uploading / upload_failed / queued / running / pending_review / failed / saved / discarded。任務中心支持搜尋、來源與狀態篩選、9/18/36 分頁；工作臺讀取未篩選待檢視總數。可見時每 60 秒依活動狀態更新、返回前景重新更新、背景暫停；不由瀏覽器觸發 Worker。失敗重試保留同一任務並檢查 attempt；接受結果需在 pending_review 且預覽全部解碼後，選「儲存並校正尺寸」或「廢棄結果」。成功儲存才進正式模型編輯，不新增無依據的任務或資產。

## 上傳政策與 transport timeout 單一來源（2026-12-31）

- 每次進入 Image/Video to CAD 先重新讀取 `POST /api/workbench/v1/access/context`，取 `mediaLimits` 及 `features`。檔案大小、影片時長、多圖張數及合計 bytes 只使用 API 回傳值；前端不再查驗自己寫死的 20/200MB、180s、16 張或重算 aggregate。
- `imageFileTypes`、`videoFileTypes` 是由 PG `image_file_types`、`video_file_types` 配置產生的 mimeType/extensions。選檔 accept、提示、檔案內容正規化後的允許類型檢查使用同一份資料；不以副檔名冒充真格式。空或無效政策不渲染可用上傳動作，刷新或回前景重讀；修改 DBA 政策不需要前端重新部署。
- `runtimeLimits.{promptCheckTimeoutMs,editorFrameTimeoutMs,editorSaveTimeoutMs}` 由 API 依 DB 加 transport headroom 回傳。PromptCheck、editor frame/open、save/import/library upload 直接使用，不再固定前端 390／45／240 秒；未提供或無效的對應值明確拒絕操作。正式 Gateway 的傳輸容量是部署物理邊界，與 DB 業務期限分開。互動 BUSY 退避由 API 回傳，三次重試的協議不變。
- 保留獨立解碼／協議安全邊界（正確像素／mask、支援 decoder 真實內容、分割點 wire 限制、Provider 真實 payload、影格 PTS）；無另一套可調業務值。範例教學在獨立 synthetic transport 使用自身測試素材。

## 媒體放大檢視

- 單圖、多圖當前照片、原影片、分割 Mask、傳播帶 Mask 影片使用同一右上角放大按鈕。大視窗以內容比例完整顯示，照片可由適合視窗繼續 2×／4× 放大並捲動檢視；無原圖降採樣副本，遮罩以經驗證的原始灰階 PNG 疊色。原始編輯點、選取和已確認 Mask 不變。影片獨立播放、暫停、拖曳進度，從目前畫面開始；關閉回原時間點，原本播放中則恢復，不以檢視器的時間寫入標註或 API。
- 模型來源檢視、裁切原圖及前後預覽、任務有結果的縮圖、參賽確認縮圖、文字描述範例提供相同入口；模型與 Robot Library 卡片直接沿用既有七視角檢視而非雙重按鈕。標註、視角、裁切或結果決策不被放大動作觸發。無私有模型或新增 API 協議；大圖使用已授權光柵或本機媒體。
- 原生 modal top layer 支援 Escape／關閉／點擊背景和焦點回復，無瀏覽器 fullscreen 權限依賴；桌面及手機等比適配，放大圖可滾動。不為此新增業務限制。

## 受保護多視角共用元件

- 新生成結果、受支援的新匯入和新組裝：front, back, left, right, top, bottom, iso（+X,+Y,+Z）七向 PNG。舊已存資產若缺 metadata，保留六向相容；明確空陣列意為無圖。忽略未知或重複值，不用其他圖片偽造 iso。讀取 job/list、job/detail、asset/list 與庫內資產的 availableViews；縮圖只取第一個有效視角。沒有視角就不發請求。
- 共用視窗桌面約 80% 寬，先看所有有效圖片，點選左側大圖、右側縮圖以滾輪循環切換。最多兩個預覽請求同時執行；關閉、切隊取消未完成讀取，全部已解碼才開啟結果決策。組裝預覽從渲染服務取七個獨立畫面，失敗不替換假圖。所有前端只接收 PNG/no-model-download metadata，不外露原始 GLB、URDF、MinIO URL 或私有 Render 路由。

## 我的模型與 Robot Library

- 固定名稱為 SINGLE- 或 ASSEMBLY-，副檔名不作模型名稱。匯入最大 32 MiB；自包含 GLB／URDF 或保留 mesh 依賴的單一 URDF + ZIP/7z，且未加密。使用者選單體／組裝分類；匯入組裝檔視為一個來源物件、不臆測原始獨立裝配。保留原版本與關節。名稱、revision、預覽、編輯/刪除由正式 POST API 處理；軟刪除不刪 DB/MinIO 原件。
- Library 分類與廠商聯動篩選、可複選廠商，切分類清除廠商選項、回第一頁並保留搜尋；換頁大小重設第一頁，不清分類/搜尋。未指定廠商不猜品牌。分類包括手臂、夾爪、末端、靈巧手、四足與零件，管理員可新增類別。分類與廠商的穩定 ASCII ID 取自 common config，管理表單單選、遠端搜尋、新增後選取。僅實際有效分類可供上傳；未知分類可檢視。
- 上傳只對 `libraryAdmin` 已授權管理員顯示，寫入前再確認。使用 `config/query`、`config/upsert`、`library/upload`、`library/visibility`、`library/reference` 等正式路由；先上傳未公開檔，確認後獨立上架，管理員可查看未公開及撤下，使用 revision CAS 與 requestId，重試不重複入庫。URL 只允許 http/https 且點擊前不載入；各廠商官網產品參考可見但不代表資產庫存。本機 demo 不授予正式管理權。
- 「挑選參賽」使用行內確認列，不開預覽彈窗；只有實際團隊成員可將組裝的 assemblyId 與 assemblyVersion 導至同源報名頁。工作臺不提交報名，不寫正式報名紀錄；官網仍須重新驗證角色、所屬與版本。既有模型修改會影響版本驗證，舊版本不可當作最新作品。

## 3D 編輯器

- 服務端提供 PNG、位置、選取、相機與完整原生關節資料，前端 Canvas/DOM 只做視覺過渡；無模型原始檔。左鍵旋轉，右鍵或 Shift+左鍵平移，滾輪縮放，可折疊雙側欄；預覽收合側欄，空場景由「選擇模型」聚焦繼續。模型庫可依類別／廠商逐頁載入，不全量拉；非模態來源預覽後才明確加入。標準庫尺寸鎖定，自有模型可等比例或按規則調整尺寸，單位換算成 mm；URDF 原生 joint 角度、attachment parent/link、選取與兩點測量不猜物理坐標。
- 開啟組裝由 API 提供授權不可變原始 pins；加入既有組裝，原位只 remap instance/parent ID，保留來源資產 ID/revision、原 pin ID、姿態與關節。不將 pin 注入可選資產庫。Save 完整 scene、frameSeq、關節、尺寸與 revision CAS；初始 revision 0 有效。只有場景 leaf 可移除，存在子物件的 parent 拒絕刪除，不刪來源資產。
- 一個 active frame + 一個可替換 pending frame 避免每次輸入都造成重疊 CPU 渲染；等待現有請求 settle，忽略過時回應，僅送最新 pose。Unmount 中止 transport 及待送項；這不是服務端全域並發管理。等待 frame 時禁用風險 Save/Preview。近似畫面明確標示，點選或量測先請求精確顯示，禁止在 proxy 上作權威精確量測；原始幾何不改。Undo/Redo 記錄本地場景 add/remove、transform、joint、dimensions、attachment，最多 40 步，每次完整手勢一筆；相機、選取、量測、名稱輸入與服務端寫入均不入歷史。保存、載入、渲染期間受限，使用原生輸入的快捷鍵不被覆蓋。
- GLB 表面裁切屬受控能力，預設關閉。僅已保存、單體、可寫入的 Image/Video-to-CAD AI GLB（已校正、一個未 pin instance），不允許 URDF、上傳、庫內、組裝、read-only 或未存變更。伺服器 capability 回傳精確 authored AABB，前端不以圖像像素或已校正尺寸猜幾何；六個正交方向可拖曳矩形、預設居中或直接輸入 authored metre 範圍（Y up）。預覽必須同一攝影機前後真實 PNG，1000×700 驗證、顯示結果畫面才允許確認；ISO 與六方向可供獨立檢視。receipt 與 asset/revision/view/recipe/expiry 識別。裁切方向/座標/選區/深度變動撤銷舊意圖；已產生預覽後的檢視角度切換自動取得同一裁切 recipe 的前後 PNG（ISO 第一，另六個正交角度），等待期間保留並標示舊角度相片，成功解碼兩張才切換；同一 recipe 的已看角度可在 receipt 有效期內重用，最多七組。新角度失敗保留上次成功相片，確認仍須當前有效 receipt 和「裁切後」。非同步鎖定與手勢結束防止 race，不新增 API 或模型下載。取消 known intent，未連線由 TTL 清理。僅覆寫同一 asset ID/revision+1；若結果不確定回模型庫重新開啟，未確認不重試。保護既有組裝 pin；裁切回傳七向 PNG。面數 receipt 硬上限各 1,000,000；伺服器部署預算可更低。不是 Boolean 閉合實體挖空、不生成封蓋；禁止將研究當正式功能。

## 語系與教學

預設臺灣繁體 zh-TW，18 語系、ar-SA RTL。使用 i18n/locale t() 與語系表，保留 placeholder、原始檔名／識別碼與後端英文錯誤。支援桌面／窄畫面、鍵盤、讀屏和減少動態效果；避免裁切長文及需要 hover 才見關鍵資訊。

Live-demo 是目前教學入口，依競賽四階段、18 步實際 React DOM 操作與獨立 fixture transport，使用同一示範設備的三個合成角度／夾爪插圖；本教學合成機台、機械手臂和夾爪均使用原 V2 工業模型及七個實際光柵視角，ISO 優先。播放前靜止、上下步和暫停有真實狀態；不聯網或下載模型。歷史凍結的 V2 HTML 只作視覺對照及離線 regression fixture，v1 已移除；不是第二套業務設計。[UI 驗收清單](ui-acceptance.md) 和 [對照測量](visual-parity/README.md) 分開保存可重現證據。

## 驗收證據與重跑

### V2.4 整合驗收（2026-12-24）

- 已合併的前端原生整合基準 a1023801e22aa1e3cf194c9c43510fac64f73e32：真實 Chrome / API / PG / MinIO / Render disposable stack。Prompt Check 6 canonical POST，約 10 秒，拒絕原因保留、修改後通過；刻意丟失成功回應後相同 requestId 取得同一 jobId。驗證隱含工作區確認標頭、固定 URDF、無直接生成服務或模型檔流量。上游檢查器為合成 HTTP fixture、非真實 AI 模型；七向生成由 Worker 聯調驗收。
- 同一組聯合實際服務 GLB 裁切：28 POST、revision 1→2、12→20 三角面、七張 512×360 原生 PNG、零瀏覽器錯誤／模型下載。功能預設關閉，受來源／角色／版本／資源限制，不能宣稱實體挖空。
- 正式建置 c4553445cdc82c93fbed66d274640fe299e1d9de：修正全域 section 高度，桌機 1440×900 約 62 px、手機 390×844 約 64 px；animation/status/submit 均未遮擋。Prettier、TypeScript、54/54 units、12/12 Chromium 套件與 18 個 demo checkpoint 通過。後續 31570cc 修復慢影片回應的測試 race，不改正式產品功能。這是發佈基準證據，不代表正式部署已完成。

### 仍有參考價值的早期功能實驗

以下是對應原始提交的**歷史實測證據**，不是現行 V2.4 再執行或目前 SLA。完整過往驗證與實驗分支由 Git 查閱。

- 實際 Vite/API/PG/MinIO/VTK browser fixture 驗證 GLB 匯入、預覽、校正覆寫、組裝儲存重開、URDF revolute 關節弧度╱角度轉換與保存。初期 render/save 競爭引發 503，現行 Save/Preview 有 frame guard。慢 HTTP fixture X=1→10→100，只保留 1 與最新 100；100 個連續待送動作收斂為一個。
- 兩個合成 indexed ripple-grid GLB 原始 1,280,000 / 1,008,200 三角面、各 <32 MiB，實際單 CPU/1GiB/inflight=1 Render：單體顯示 750,000 面/1.524 s；合計 2,288,200 面，顯示 983,040 面/9.736 s；保存 4.437 s。保留原始 pins、proxy 標示、禁止 proxy 精確量測。這是舊資源配置的單一 browser 場景，現行資源容量參考 Render 的最新報告，不將它當新上限。
- Delegated-admin 實際 Edge Chromium synthetic identity + API a685ad68e56a19a0a3954d2b150014b208647d93 + PG/MinIO/Render，35 POST，真實 1000×700 PNG，異隊 rename revision 2→3，實際 admin actor 保留，外隊報名受拒、自己隊伍可導入。測試資料三筆生成 row 綁正確隊伍／actor；測試時 Worker 停用。官方 roster/SSO/正式報名未驗收。
- 裁切安全實驗揭露 pointer held + keyboard Preview 競爭，舊 recipe 回應可能套用至新座標。現行 capture 取消、鎖定與 exact recipe receipt 對應保留，測試重現釋放 pointer 不變座標／舊結果失效。裁切基準測試確認前後同攝影機 PNG 不同、局部表面移除保留後面，非挖空。正式最新整合成果以本節上方 V2.4 數據為準。

- 凍結 V2 視覺原型的早期測試 SHA-256 ff2520f935e069c071300d9d950ff75ad21a64b56c87fd277345ed55bdae76b6 曾以兩種瀏覽器模擬 100 次（10 類×10），不是 100 名真人，也不是現行 V2.4 的重測報告。
- 已移除已失效的舊 HTTP 路由專用測試（生成、舊 queue、目錄／廠商、上架、單位、場景移動與裝配、歷史 URDF 檔案預覽等）。保留下列仍有價值的測試情境：排除遮罩背景並保留鍵盤標記、切換來源與重複送出；任務 source/status/keyword 合併查詢、變更頁型重設分頁、晚回舊請求不可覆蓋、窄螢幕與 RTL；廠商 OR、分類/名稱 AND、切分類清空廠商；管理員搜尋/新增 taxonomy、自動選取、權限撤銷；拖曳停止後延遲 PNG 不回跳、無 autosave、單位轉換與 URDF link 安裝；同一模型重複加入且獨立姿態；受保護輪廓、遮蔽、拖曳選取和 Esc；非模態卡片錨點與捲動、舊搜尋結果取消，匯入原始 ZIP/7z bytes 與檔名、報名單選/取消/版本異動、iframe 手機版與 no autosave。現行 canonical suite 對應多數核心案例，實際未重跑的細分矩陣保留為回歸驗收要求，不虛報通過。
- 舊真實 Chrome archive 測試曾驗證相對 mesh、7z 魔數、URDF visual GLB ZIP/7z、hinge revolute 與 jaw link、六張 PNG 解碼且 SHA 不全相同。舊 GET 介面已失效，測試不再當作最新版可執行 gate；後續在正式實際模型 corpus 驗收需以目前七向 POST、現行角色／資產 revision 和可拋棄環境執行這些檢查。現行 API/Render 的 archive tests 與前端真實原生 URDF/GLB harness 仍有效。

### 重跑方式

```powershell
npm run check
npm run build
npm run test:routing
node tests/e2e/workshop-contract.test.mjs
node tests/e2e/v24-text-contract.test.mjs
node tests/e2e/v24-contract-hardening.test.mjs
node tests/e2e/v24-preview-views.test.mjs
npm run test:stage4:browser
node tests/e2e/workshop-editor.test.mjs
node tests/e2e/workshop-workspace.test.mjs
node tests/e2e/workshop-admin-scope.test.mjs
node tests/e2e/workshop-locales.test.mjs
node tests/e2e/workshop-nested-assembly.test.mjs
node tests/e2e/workshop-scene-history.test.mjs
node tests/e2e/workshop-surface-cut.test.mjs
```

上述為隔離 Chromium contract fixtures，真正 API 互動需可拋棄 loopback stack，使用以下目前保留的 opt-in harness，**不可使用公司 credential、正式 DB、正式資產**：

| 驗收 | Harness / 明確啟用 |
| --- | --- |
| Prompt Check 與回應遺失重試 | `v24-prompt-real.test.mjs` / WORKSHOP_PROMPT_BROWSER_JSON |
| Library 發佈、角色與 preview | `v24-library-real.test.mjs` / WORKSHOP_V24_STAGE4_BROWSER_FIXTURE |
| Admin scope | `workshop-admin-scope-real.test.mjs` / WORKSHOP_ADMIN_BROWSER_FIXTURE |
| GLB 裁切 | `workshop-surface-cut-real.test.mjs` / WORKSHOP_CUT_BROWSER_FIXTURE=1，API port、合成 token/team/asset/revision/AABB |
| 模型匯入、關節、組裝與 dense 場景 | `workshop-real-platform.test.mjs` / `workshop-dense-real.test.mjs`；保留既有 fixture 環境變數名稱 WORKSHOP_V23_BROWSER_FIXTURE=1、WORKSHOP_V23_BROWSER_TOKEN、WORKSHOP_API_PORT、WORKSHOP_V23_BROWSER_PORT，非舊業務版本 |
| 視覺矩陣 | `workshop-visual-parity.test.mjs` / WORKSHOP_VISUAL_LOCALES=1（18×9），輸出至暫存目錄 |

工作臺教學以建置後 `tests/e2e/workshop-demo-build.test.cjs`（凍結 fixture）和 `workshop-live-demo.test.mjs`（現行 React）驗證；執行完整指令見 CI。真實 mutation fixture 由啟動者清理 PG/MinIO/Render，不可留有運行中的舊服務擾動下一輪。

**正式上線 Gate：** 真實官網身份/roster、閘道 ACL 與逾時、兩個正式 CAD provider（含 Prompt Check）、代表性的實際影像／影片 PTS/VFR、多檔 vendor URDF 與材質組裝、正式報名 sandbox、部署環境容量/壓力/失敗恢復、全面可及性與裝置覆蓋。通過本機、合成服務或遠端 CI 不是正式 PROD 認證。GLB surface-cut 僅在經資格確認且啟用的部署使用；閉合實體挖空不在正式路由。

### 本次版本整理驗收

- 在獨立的 chore/workshop-v24-cleanup 分支重新執行 Prettier/TypeScript、54 單元、正式 Vite build、12 個現行 Chromium 契約與功能 suites，全數通過。更新後的 root 與 /robotic-workshop/ 兩條 SPA 路徑實測深連結、瀏覽器前進/返回、reload、舊網址改寫、無權管理、編輯器及 404，全部 canonical POST。
- 15 個現行視覺捕捉狀態無記錄錯誤；凍結離線 Chrome 展示及現行 React 18 步教學均通過，另有離線組裝、視角切換／名稱／分頁回歸。這是整理後實際測試結果，不是所有真實部署功能重測。隔離 PG/MinIO/Render 的 opt-in harness 保持原協定，未在本次文件及命名整理重啟完整真實服務，請勿將既有驗收數據誤作本輪新資料。

## Docker Compose deployment

See the current [README deployment entry](../README.md#docker-compose--lan-deployment). Same-origin browser requests, shared canonical exact POST allowlist, configurable public origin, non-root Web, fixture-only HTTP OAuth2 Proxy + Dex session and guarded production A routes are part of the V2.4 application boundary. Production auth requires HTTPS; OAuth2 Proxy is the only session path. There is no browser bearer input or bridge. Synthetic credentials and the private internal key are never bundled. Prompt Check API/Web/browser default timeouts are 300/360/390 seconds; runtime variables allow controlled adjustment. Image2CAD image/video segmentation and video propagation each get a 120-second provider processing budget (not queue or BUSY backoff), configurable for deployed Web by IMAGE_CAD_SEGMENT_TIMEOUT_SECONDS and IMAGE_CAD_PROPAGATE_TIMEOUT_SECONDS (VITE_ prefix for local development). Browser transport adds 45 seconds; only exact BUSY is retried. GLB compute deadline is 600 seconds after claim on the provider, not a browser polling deadline. Global and team read-only restrictions apply to ordinary members only; effective admin bypass is determined by access/context, not by the client. Admin still must explicitly select a foreign workspace to mutate it and cannot submit on behalf of a foreign team. The A-only browser key is intentionally public and cannot authorize any private service route. Browser SHA-256 streams large videos and uses a pinned implementation on insecure LAN HTTP; UUID still uses cryptographic randomness.

## 2026-12-27 AP 命名與部署（歷史，最新 DTO 見下節）

正式 Web 僅 SPA 靜態資源與 runtime-config，所有 /api/ 路徑均 404；公司既有 OAuth2 Proxy 直接分流公開 40 C 與 5 A API，精確 POST allowlist，拒絕 internal callback、system readiness、Text2CAD、Render 及 Image2CAD reconstruction。隔離 local Compose synthetic fixture 才可開啟 Web proxy（development、固定 api:8000 / image-fixture:8080、test-browser）。新 role 三支 API 由後端 local role0 驗權；左下頭像管理選單只顯示實際授權。

管理頁：`/manage/administrators` 僅 role=admin、priority=0（清單、新增普通管理員、帶 raw expectedCreatedAt 移除 priority=1；priority=0 無刪除）；`/manage/teams` role=admin、priority=0/1（服務端分頁搜尋、成員 NT 檢視、唯讀開關；不提供隊伍新增／名單編輯／刪除）。全域管理不帶 workspace scope；寫入確認後重新查詢 access/context；唯讀 CAS 參數為 id、expectedRevision、expectedReadOnly、readOnly，保留官網 roster_revision。衝突重新查詢，無自動寫入重試。


## 2026-12-28 PostgreSQL schema alignment

- 專案使用官網原始文字隊伍 ID，瀏覽器不再傳送 workspace UUID。管理 API 採 createdAt、updatedAt、updatedBy 及 expectedUpdatedAt / expectedCreatedAt；兩個管理角色由服務端判定。
- 任務 phase 仍是 UI 篩選的衍生狀態，executionState 是六個真實內部執行狀態，paused 由服務端衍生；不顯示推測百分比或儲存的進度。
- 普通成員可刪除同隊可變更已保存模型，不限定建立者。報名凍結、邏輯刪除的模型不開放編輯、改名、再刪除或新的引用。管理員可明確切換包含已刪除、檢視最後修改人／時間；預設不顯示。所有角色皆不顯示下載按鈕，含一般管理員與超級管理員。只有明確使用 asset/download 的管理員路徑可接收 bounded ZIP，其他路徑仍維持 PNG/JSON。API 重驗實際權限及 revision。
- 廠商與分類 config/upsert 的 value 是顯示名稱字串；不用額外 displayName 欄位。裁切預覽 token 改為不透明簽名 recipe，不能推測其內容；正式 apply 由後端重新計算並 CAS，關閉只清除前端預覽，不建立資料庫草稿，無 cancel HTTP 路徑。
- 以上為新 Workbench 內部契約；Image2CAD 和 Text2CAD 上游 schema 不變。真 PostgreSQL/MinIO/Render 整合由後端 release gate 驗證。

### 互動驗收（2026-12-28）

本次前端回歸以當前正式入口 React/Vite 及原生 Chromium 操作，實際 render fixture 使用獨立 PostgreSQL 16/Alembic 0014、API、VTK/EGL llvmpipe CPU 與 Moto HTTP S3（不是正式 MinIO 服務）；合成登入與幾何，不是正式 SSO、AI、選手資料。以保存結果與 API payload/receipt、實際 PNG 解碼、DOM 異動與畫面截圖驗證，不單靠靜態截圖。

| 項目 | 具體驗收 |
| --- | --- |
| 圖庫與編輯入口 | 七張實際 PNG、放大／滾輪切換、空白場景、選擇模型聚焦搜尋、分類／廠商層級、非阻塞預覽、加入 GLB、URDF 手臂及夾爪 |
| 3D 互動 | 選中藍輪廓、單體鏡頭 orbit、組裝右鍵平移／左鍵旋轉、縮放、復原／重做、側欄收合、實際關節滑桿與末端連桿裝配 |
| 量測與儲存 | 原生兩點命中及距離 mm、線與中央標籤保留、hover 不遮模型、GLB 尺寸 150 mm 覆寫、URDF 關節 preset 覆寫、三件模型組裝保存和重新開啟 |
| PNG 過渡及暫時不可用 | 移動時僅選中物件層作暫時 2D 平移，等待渲染回應仍保留暫時位移；新 DOM 位圖 decode 後一次性切換，舊 PNG 不再回跳。原生渲染請求受一個進行中與一個最新待處理的 queue 限制；過時 intent 不可被提升。旋轉／關節仍依服務端權威 PNG，無 WebGL 或瀏覽器 3D 模型 |
| 匯入重試 | 實際 Chromium 攔截 fixture 模擬 HTTP 503、連線遺失、409 仍在處理、409 已失敗、成功結果，普通匯入及管理員上傳均保留原 UUID 直到業務 409 明確 `This upload failed; start a new upload.`；接著使用者重新送出才產生新 UUID。無自動重複送出 |
| 權限、裁切與其他 | Chromium 合約 fixture 驗證同隊邏輯刪除、報名凍結、跨隊管理權限、已刪除 ZIP 管理員限定、角色撤銷、裁切形狀／深度／逾期及取消、容量忙碌、18 語言、手機與 RTL；其中尚非正式服務的使用者驗收 |

`tests/e2e/workshop-real-platform.test.mjs` 為明確啟用的本機 disposable fixture；`WORKSHOP_NATIVE_LIBRARY_FIXTURE=1` 時需先發佈 `Browser Arm` 與 `Browser Gripper` 兩筆隔離資產。可用 `WORKSHOP_EDITOR_EVIDENCE` 指定區域暫存資料夾保存實際 screenshot，不入庫或混入正式資料。其餘 deterministic browser fixtures 隨 CI 執行。

### 2026-12-28 編輯畫布尺寸同步

互動畫布由 layout 定義，ResizeObserver 回報 viewport；比例等比限至 700000 pixels、每軸64..1600，避免放大資源成本。PNG、selected layer 與 background 需與 request 尺寸一致；用 contain 而非 cover/stretch。面板、視窗、全螢幕切換會建立新 render intent，舊 response 不覆蓋新 frame；舊 frame 的點選、拖曳和量測失效，使用實際 raster rect/相機縱向 span 轉換座標。獨立七視角 preview/裁切固定輸出維持原規格。

## 2026-12-29 修正驗收
- 七視角採 ISO 優先（舊素材若明確未提供 ISO，則保留第一個已授權正視圖）；編輯器左下浮動選單可連續切換，按原按鈕才收合。空白組裝名按下儲存會焦點移至欄位並明示錯誤，不發送 API。
- 裁切入口顯示於 GLB 單一模型編輯器；可編輯 workspace AI/匯入 GLB 依後端 capability 驗證。組裝不直接變更來源模型，使用既有未儲存防護導航至來源編輯。
- Robot Library 未公開與刪除僅管理員顯示；所有角色均無下載按鈕；廠商選型連結直接使用 asset/list 回傳的 resourceLinks，無硬編清單。
- Video 步驟依次分割、傳播、檢視真正的遮罩 MP4；video/preview 只接受相同 propagationId 的受保護 HTTP POST 二進位 video/mp4（上限 32 MiB），檢查 ftyp 及瀏覽器可解碼首幀，Blob URL 生命週期與素材一致。canGenerate=false 可檢視但不可送出；可生成、已驗證完整 16 組實際影格/Mask 且已載入預覽才可確認送出。無 video/close、video/masks，不持有 Pod 本地會話，也不下載整段影片的所有逐幀遮罩。

**前端本機驗收（Chromium 158，合成 provider／API transport）**：
- Prettier、TypeScript、89 原有單元測試與新版 18 語系完整性測試均通過，Vite production build 成功。
- `workshop-editor`：持續展開選單、切換視角、狀態提示不重疊、空名欄位醒目紅色＋焦點、零儲存 POST，ISO-first、忙碌儲存重試、手機與 RTL 驗收。
- `v24-contract-hardening`、`imagecad-interactive-busy`：原始標記快照、真實原生 MP4 播放、無效 MP4 拒絕、結果不足仍可預覽且不可送出、過期與舊請求隔離、精確 BUSY 最多三次、不重送一般錯誤。
- `v24-preview-views`、`v24-library-visibility`、`workshop-library-maintenance`、`workshop-pg-schema`、`workshop-contract`、`workshop-surface-cut`：舊六視角相容、七視角 ISO 第一、管理員/一般成員隔離、配置連結與非法 URL 拒絕、所有角色無下載按鈕、GLB 單一模型裁切入口與形狀互動。
- 桌面 1440px / 手機 390px 實際畫面已檢視；這些是瀏覽器合成資料驗收，不代表公司的實際 Image2CAD 生成效果、公司專用 GLB/URDF 或真實 provider multi-Pod 聯調已驗證。

## 2026-12-29 多角度照片生成
- 只在 access/context 的 features.multiImageGeneration 為 true 且 multiImageMaxImages (2–16，預設 16)、multiImageMaxBytes = min(每張上限 × 張數, 100 MiB 安全上限)，均合法時啟用多選／拖曳；缺少或停用 capability 時保留原單張照片及影片流程。
- 同一物件不同角度的照片分別標註、分割、檢視原圖合成遮罩並逐張確認。可追加、替換、刪除；修改該張會撤銷其舊確認，其他張不受影響。正在分割可取消，過期回應不能套到新圖片。
- 每張及影片大小均以 access/context.mediaLimits（DB 預設 10 MB / 200 MB / 最長 180 秒，十進位）為準；多照片總大小及數量依服務配置；本地驗證原生尺寸並限制總像素，後端仍負責實際解碼、逐檔 SHA、總像素和名稱/權限的權威驗證。完全相同 SHA 拒絕重複照片。
- 僅在至少兩張且全部已確認時允許送出單筆 job/create。metadata 的 selection 為 {views:[{mediaSha256,width,height,maskBase64}]}，然後依畫面排序附上重複 file multipart 欄位，無頂層 mediaSha256；保留單張照片協議；影片正式生成依下文新 16 組影格／Mask 契約。同一份邏輯請求重試沿用 requestId。

### 三輪前端驗收（2026-12-29）

| 輪次 | 檢查項目及證據 |
| --- | --- |
| 1. 靜態與視覺 | `workshop-visual-parity` 真實 Chromium 15 頁面與桌面/390px 手機彈窗、間距、停用狀態對比、溢位驗收通過；多照片畫面沿用既有色彩、欄位和卡片，逐步截圖檢視。實際 hover 後主操作按鈕對比 ≥4.5:1。 |
| 2. 操作與異常 | `workshop-editor`、`workshop-scene-history`、`workshop-surface-cut`、`v24-preview-views`、`v24-library-visibility`、`imagecad-interactive-busy`、`workshop-multi-image` 實際 Chromium 驗證視角常駐、鍵盤與焦點、復原重做、肖像/橫向畫布、裁切、角色可見性、多照片標註/遮罩確認/取消/重排以及原生小機器人等待動畫。HTTP503 顯示一次本地化可重試的提醒，BUSY 只做三次退避，耗盡後單一提醒。 |
| 3. 功能與契約結果 | 93/93 單元測試、Prettier、TypeScript、Vite build；`v24-contract-hardening` 真實 Chromium 解碼播放測試 H264 MP4（合成 provider），過期與不足結果安全拒絕生成；`workshop-multi-image` 驗證排序後 multipart 精確欄位、原檔 SHA、遮罩對應、網路重試保留 ID、一次邏輯 job 與排隊頁面；`workshop-scene-history` 31 真實瀏覽器 frame requests，無意外 API 異動。 |

重現完整多照片畫面：`WORKSHOP_MULTI_CAPTURE_DIR=/tmp/workshop-multi-evidence node tests/e2e/workshop-multi-image.test.mjs`（需可執行 Chrome/Chromium；可設 `WORKSHOP_CHROMIUM`）。截圖 01 初始選擇、02 多照、03 標註、04 等待動畫、05 遮罩、06 下一張、07 完成、07b 可重試錯誤、08 排隊；另 05b BUSY 耗盡及 390px 搭配驗收。素材為合成工業手臂的不同視圖及逐張有效 PNG mask，真實 Chromium UI 及 multipart 檢查，不是實際公司 AI provider 生成結果。正式多照能力仍須 provider 聯調並由後端開啟。

### 素材入口與動態限制

- 以三個明確模式選擇單張照片、多角度照片、影片；拖曳依實際檔案辨識，多照片可先建立一張草稿再追加；切換已存在的草稿先明示確認，不直接丟棄。每張照片可重新標記、替換、移除，其餘已確認的遮罩保持不變。
- mediaLimits.imageMaxBytes、videoMaxBytes、videoMaxSeconds 由 access/context 即時提供（DB 的整數 MB 為十進位）。缺漏或越界時禁止素材請求；刷新後限制變小時當前超限素材無法再派送。影片在 HTMLVideoElement 本機 loadedmetadata/durationchange 完成後才允許準備影片；長度非有限正值或超出設定均於前端拒絕，不呼叫 video/upload。
- 影片暫存 UI 使用 Provider 回傳的固定 expiresAt，顯示剩餘分鐘並在 5 分鐘內告警（瀏覽器時鐘只供提示，服務端 410 才是權威）。上傳、分割、傳播未返回、遮罩影片預覽未載入、影格不足時皆未完成，倒數不重設；正在執行的請求不因本機倒數中斷。只有取得並驗證完整 16 組原始影格與對應 Mask 且實際載入可播放預覽才停止提示，之後同頁可提交正式生成而不依賴 Provider 暫存。未完成到期可明確重傳原影片，保留播放位置與既有本機標記，只有新暫存解析的尺寸、duration 及逐幀時間軸與舊值完全相符才重用標記；不同則提示重新標記，清除舊遮罩及傳播結果，不啟動背景生成。新 UI 18 語系；無新 API 或 PG 欄位。
- 影片正式生成與照片生成共用有序圖片檔案輸入策略，但 sourceType 仍為 video，固定 16 組且不受多圖 feature flag 或照片張數 DB 設定限制。Provider video/propagate 的 selected[] 逐項包含 frameIndex、ptsUs、maskBase64、imageBase64、imageContentType（JPEG/PNG），影格與 Mask 原尺寸匹配；每張 RGB 影格及 Mask 各 ≤2 MiB、RGB 合計 ≤32 MiB，分批逐張解碼驗證，不接受錯亂順序、缺幀、尺寸不符或過期回應；相同 bytes 的不同合法 PTS 可接受。HTTP JSON 回應以 96 MiB 為獨立安全上限，preview 仍為 ≤32 MiB MP4 Blob。正式 job/create 送 16 個重複 file 欄位（只送影格）及 selection={propagationId,width,height,frameCount,views:[{frameIndex,ptsUs,mediaSha256,maskBase64}]}，沒有 MP4、沒有 Provider 臨時 key。後端驗證與存入 source.zip + selection.json；同一份邏輯請求重送不遺失已驗證輸入，Worker 只收到 MinIO 位置。
- 使用者在提交前確認模式切換會清掉素材、標記及預覽；取消則保留。未提交的圖片、影格與 Mask 只存在當前瀏覽器記憶體中，不新增 PG/Workbench MinIO 草稿。前置原影片及追蹤預覽僅 Provider 私有暫存，固定 60 分鐘並按契約安全回收。正式成功資產源資料由後端原子保存最終 Image/Video 圖片＋配對 Mask 或最終 Text Prompt；不保留對話、原影片及中間預覽。邏輯刪除或修改模型不清除既有來源；廢棄生成結果走既有清理。
- 瀏覽器實際測試覆蓋 10,000,000 bytes 及 +1、設定縮小至 9 MB、單張素材草稿、多照片獨立重新標記、影片 1.8 秒在 1 秒上限拒絕且零 provider POST、調整至 2 秒後正常流程，另有政策缺漏、角色禁用及 RTL 情況。

### 素材選擇、相片輪播與編輯器視角交互精修

- 三種模式以明確小標題顯示，多角度照片置首並顯示推薦標籤（能力未開放時不可選）；預設單張照片。左側上傳框可點選或拖放，單張照片及影片原生檔案選擇器只允許一檔；多照片可選多檔，下一張由靠近尾端的虛線加號追加。受支援副檔名：照片 .jpg / .jpeg / .png；影片 .mp4 / .webm，並顯示 DB 提供的大小限制及影片秒數。瀏覽器校驗副檔名與有報告時的 MIME，後端再依檔案實際 bytes/decoder 驗證，不信任單純改副檔名。
- 縮圖列兩側箭頭只捲動輪播、不變更選中照片；點任一縮圖才切換其標記及遮罩。每張右上角可獨立刪除；已有標記／遮罩時清楚提示並確認，取消保持原狀，刪除非目前照片不改變當前選中。照片以原加入順序排列，移除後保留其他順序；無獨立重排按鈕。已確認照片點下方「清空標記」須確認，只清空該張，替換由縮圖右上角刪除及尾端大型加號追加，不再重複設置兩個工具按鈕。追加按鈕全卡片可點，32px 加號。
- 3D 編輯器浮動視角預設收合，圓形 52×52 控制顯示目前視角。展开後 ISO 在首列且預設選中；依序 ISO、正、背、左、右、頂、底，點畫布／切換視角不收合，僅再點控制才收合。簡化顯示提示不遮擋。組裝名稱為空或後端明確回 409 名稱重複時聚焦名稱欄位並本地化提示，保留未儲存草稿；改名建立新 requestId，busy/不確定回應同一邏輯儲存沿用 requestId。
- 編輯器不得向普通使用者傳送模型本體。StageAssemblyEditor 僅呼叫 editor/open、editor/frame 等受控 API，StudioFrameVisual 使用 CPU 後端回傳的 PNG composite/selected/background layer，DOM/CSS/SVG 做瞬時移動與輪廓；沒有 Three.js/WebGL/GLTF/URDF loader。普通使用者的真實 Chromium transport 回歸驗證沒有 .glb/.gltf/.urdf/.stl/.dae/.obj/.ply request、asset/download、模型 MIME、ZIP、二進位或 XML response。所有角色的資產卡均不提供下載 UI，原管理員 API 契約不變，後端重驗權限；實際服務隔離以 API 的真實 Compose gate 為準。
- 驗收證據：`workshop-multi-image`（真實 Chromium 模式選擇、filechooser 單／多選、drop、多照片標記/確認/re-mark/替換/保持加入順序、輪播捲動、刪除取消/確認、各尺寸/語系、BUSY/HTTP503、精確 payload）；`workshop-editor`（真實 Chromium 本地模擬 API，來源卡片、原生軸/關節控制、量測 hover 及兩點、7視角/縮放/全螢幕/面板/工具按鈕、空白與重複名字、忙碌/回應不確定重試、無模型本體傳輸）；`workshop-scene-history`（拖曳/滑桿釋放才請求、undo/redo、連桿裝配、31 frame requests）；`workshop-editor-capacity`（真實瀏覽器請求序列鎖）；`workshop-surface-cut`（矩形/圓/橢圓/多邊形、深度、源視角、前後預覽、取消/過期/應用）；`v24-preview-views`（ISO first、舊六視角、真正 PNG）。本地合成資料與公司實際模型/生成服務須分開驗收。


### 名稱欄與提交驗證

- 匯入單檔自動取原檔名（移除模型副檔名與系統前綴），可改名；生成、組裝、改名、生成結果儲存仍使用明確模型名稱。名稱欄標示「必填」，其他條件成立時不因名稱空白而單獨停用提交；使用者點送出會聚焦名稱欄、紅框和行內訊息，不呼叫無效 API。
- 工作區名稱 NFKC、去前後空白、1–128 Unicode 字元，不含保留前綴、不支援字元與不可列印字元；前端和後端一致。相同隊伍及完整名稱的重複性由後端以原子資料庫操作確認，不能以列表查詢或 UI 判斷替代。明確名稱衝突須保留未儲存場景、相片/影片遮罩及文字引導確認，提供改名並重試；不確定的 HTTP 錯誤沿用原 requestId，確認改名後才產生新的邏輯 ID。
- 文字生成最終規格已獲通過但正式建立任務時名稱衝突的情況，僅重新送出原已確認規格，不重啟引導對話。Robot Library 管理員名稱也標示必填；廠商/分類的獨立名稱唯一性規則維持原後端約定。


### 目前介面操作示範

- 唯一現行教學入口 `workshop-live-demo.html` 依比賽四階段串成 EFEM 晶圓上料案例：同一設備多視角照片（合成三張、逐張標記／Mask 確認）→ ISO 七視角驗收並儲存校正 → 文字兩輪需求引導及最終 URDF 確認 → GLB/URDF 同畫布組裝、位置、關節、法蘭安裝與整站七視角 → 命名儲存、選取參賽版本並本機報名預覽。
- 頂部播放／暫停、上一步／下一步及重播使用實際 React 操作與游標提示，不再使用截圖式章節側欄。裁切能力開放時展示選區／深度／前後預覽，不實際套用。多視角功能未啟用時明確標示僅模擬；實際環境限額由共用設定與 access/context 回傳決定。無資格及唯讀身份不進入；無報名權限者結束於組裝儲存，不顯示管理或報名權限。這是參賽者案例而非管理功能操作手冊。
- 入口只執行真實授權檢查，之後實際 WorkshopRouter 元件運行於隔離的 MemoryRouter，該文件的業務 API 與預覽全部由本機合成 fixture 提供，未知路由失敗，不回退正式 API。沒有正式生成、資料儲存、原始模型下載或參賽提交；遮罩及編輯畫面為合成示意，不代表模型品質。舊截圖式引導與概念實作不再隨產品提供；凍結 V2 prototype 仍為歷史視覺 regression fixture。
- `workshop-live-demo.test.mjs` 檢查四階段實際 DOM 點擊、三張不同圖片遮罩、多輪提示確認、同畫布組裝、儲存和報名預覽；`workshop-current-guide.test.mjs` 檢查手機畫面、按步回放、能力未啟用提示、普通／管理員／超級管理員、唯讀及未具資格入口。兩者同時監控業務 API/provider/model 資料傳輸不得離開 fixture。


## 2026-12-30 上午視覺微調

- Image/Video to CAD 三種模式的名稱欄填滿雙欄容器內寬、保留與下方左右卡片一致的內距。
- Text to CAD 問答與最終確認集中左欄，右欄保留既有範例圖及提示；完整歷史僅用於請求，不顯示歷史列表。
- 我的模型、組裝件、Robot Library 不再顯示下載入口（包括管理員）。後端既有下載授權契約維持；廠商外部連結仍從 resourceLinks 讀取，獨立整行呈現、有效連結直接可見，不擠占篩選器；無有效配置時隱藏。我的模型卡片的三個次要操作採等寬圖示按鈕，開始組裝／挑選參賽使用獨立整行主按鈕。

### 預覽與標記交互回歸

- 一般圖片、模型縮略圖、七視角預覽及影片標記面明確停用 HTML 原生 media drag；標記及分割畫布禁止文字選取，不全域攔截 pointer、drag/drop 或鍵盤事件。真正的作業系統 File 拖曳仍可進入單圖、多圖或影片上傳區，非 File 拖曳不觸發上傳；編輯器自有 Canvas2D 交互與影片播放／時間軸控制保持獨立。
- 七視角／六視角總覽選擇一張後，主圖右上角顯示全屏按鈕；點選後以原圖相同比例 contain 顯示至可用視窗，重用已授權預覽圖片，不請求 GLB／URDF 原件。關閉、Escape、點擊外部遮罩可退出全屏並保留原預覽對話框、所選視角和焦點。桌面與手機直／橫版均驗證。
- 影片暫存重新上傳在背景進行，測試等待新的 active draft 與實際 request ID，而非等待未被禁用的 fieldset（後者不能代表服務回應）。

### 編輯器相機與選中模型連續操作（2026-12-30）
- 單體檢視／無選中物件：左拖調整鏡頭 orbit（azimuth -= dx × 0.45°/CSS px、elevation += dy × 0.45°/CSS px，沿用既有角度範圍）；右拖以 renderer right/up 及實際 raster 高度、縱向 span 換算世界位移，移動的是相機中心的**反方向**。組裝選中物件：保持相機固定，物件以 right/up（附掛物件採 localRight/localUp）進行正向平移與旋轉，原生 Euler XYZ 及保存資料不變。
- 拖曳開始鎖定已顯示、已解碼的 frameSeq／scene／camera／viewport／selection；pointermove 透過 requestAnimationFrame 合併最新指標位置，由 Canvas2D 繪製暫時 PNG 變換。平移的 raster 位移與正交投影一致；旋轉用可見點陣的有界仿射近似提供同向即時回饋，不重建被遮擋的面、不宣稱真實3D。選中物件不移動 background；鏡頭移動使用 composite。普通拖曳期間不發 Render API；放開只發一次最新姿態的權威 frame 請求（現有精確 BUSY retry 不變）。暫時圖保留到對應 PNG 真正解碼可用，之後原子換幀；視窗、來源、取消、切換選取、晚回 response 不覆蓋新意圖。全流程不向瀏覽器傳送模型本體。
- 回歸：`node tests/e2e/workshop-editor-motion.test.mjs` 用 Chromium 逐步拖曳檢查畫布變化、右左上下、pan/orbit/選中組裝位移、取消與延遲 resize 過時 frame fence。無 native URL 時只驗證 UI 與 transport payload；正式本機 native fixture 方式見 Render 倉庫 tests/editor_motion_browser_bridge.py，設定 WORKSHOP_MOTION_RENDER_FIXTURE=http://127.0.0.1:18731 可用同一測試驗證真實 VTK GLB／URDF 圖像像素的移動方向。公司 SSO、PG、MinIO/provider 真實聯調另計，不把 fixture 當公司上線驗收。

### 影片定位與 PTS 競態（2026-12-31）
- 瀏覽器 compositor 的實際呈現幀與 HTMLMediaElement 的播放位置可能不同，尤其在 VFR 和倒退 seek。Chrome 159 CI 發現晚到的 seeking 事件清除已確認的 rVFC PTS，seeked 後不再有新 frame callback，造成暫停標記永遠等待。保留每次 seek 的實際 compositor 觀測、核對播放位置／呈現時間／seek 時序；同一已呈現樣本不要求第二次 callback，拒絕舊的無關 callback。以 provider 微秒時間解析 rounding，不用 requested currentTime 冒充顯示的幀。
- 測試保留 .25 秒倒退邊界：獨立觀察 rVFC 實際 sample 並比較 UI 和出站 frameIndex；對明確 .21/.71 秒仍要求精確 2/6、4/6。另覆蓋早回 rVFC、晚 seeking/seeked、同一幀與 stale callback。官方 Chrome Headless Shell 159.0.8154.112 五輪完整 contract-hardening browser suite 都通過，Chromium 158 一輪通過，10 項相關 unit、TypeScript 通過。相同版系的 CI Chrome 159.0.8154.58 尚須遠端真實 CI 通過；本機無法啟動該完整 Chrome 的 process-singleton socket，不將下載成功當作執行驗證。Provider API 無更改。

### 2026-12-31 Gesture regression fix

- Default left drag maps to orbit (single/no selection) or object rotation (selected assembly); right/Shift drag maps to camera pan/object translation; Move toolbar overrides left drag. Transient turn visibly foreshortens and shears the raster about a pivot with a shallow signed depth cue. It is not a translation nor actual reconstructed geometry. Pointer release still sends unchanged camera or instance pose fields according to the operation.
- Wheel up/down immediately scales the composite Canvas2D around the actual orthographic camera center; the ratio is old rendered span / newly requested span, and the same requested span goes to Render. Wheel events still work during a pending zoom and converge through the latest frame queue; unrelated changes/resize invalidate the anchor. No new user restrictions, no image/model transport change.
- Browser gesture regression includes in/out and a second wheel event while the prior response is held, checks the transient Canvas2D operation and exact span ratios, and with the native bridge checks actual rendered marker pixel areas.

### Task center deletion and queued cancellation

- Row actions strictly follow backend `canDelete` / `canCancel` and effective workspace write permission. Delete and cancel have distinct labeled icons, safe-default confirmation, and per-state consequences: unsaved products enter protected GC; saved model files remain retained under soft deletion. Registered saved models are not eligible. No Stop action is shown for executing tasks, since a physical provider cancellation guarantee is absent.
- POST `job/delete` or `job/cancel` with `{jobId,expectedAttemptNo,expectedPhase}`; phase fencing prevents a stale warning from deleting a newly saved asset; strict receipt matches the selected job, with `deleted:true` or `{cancelled:true,attemptNo}`. Lost response or conflict refreshes the list, leaving the modal error visible; no duplicate concurrent request, no unconfirmed optimistic row removal. Successful cancel changes queued job to failed/QUEUE_CANCELLED and cannot be retried. Delete removes from normal task list. No geometry or MinIO object transport changes.


### Environment components (Fab)
- Robot Library still manages the same published/unlisted assets, dynamic vendor/category UUIDs, previews and metadata. The purpose selector filters the library by server-provided `assetType`; standard robot is the default for old responses. Admin uploads send optional `assetType: fab_static` only for static GLB. The library original remains immutable.
- Assembly catalog uses the existing list API for both purposes with remote keyword paging. A Fab instance exposes XYZ only when server metadata explicitly grants `instanceResizeAllowed` for that static GLB; older metadata is locked. Save and reopen reuse existing `dimensionsMm` and pinned source contracts.
- Scene addition is tentative until the authoritative frame is decoded. A rejected addition restores the prior scene history and selection. Scene additions consume the effective instance limit from `access/context.editorLimits.maxSceneInstances` (24 in this release); no browser-owned default. Missing or invalid policy blocks additions without preventing existing scene reads, editing or removal. Ordinary UI shows object count and understandable limit guidance, and hides geometry counts. Render/frame response still validates type and relationships, without duplicating server face budgets.


Administrators may prepare interactive display for legacy library GLB assets when the backend explicitly returns `displayPreparationAvailable=true`. The new canonical `library/display-prepare` POST carries asset ID, expected revision and one request UUID (reused only for an uncertain network retry). Successful, unnecessary and temporarily unavailable preparation states are shown on the same card, with a fresh authoritative list. The original is never changed, and this action is absent from member/read-only pages.

- Editor fullscreen gallery requests one explicit 1600×1120 unselected detail frame only when the user opens a view. The existing 1000×700 preview stays visible while loading and on failure; the same snapshot/camera is replayed, cached per opened gallery, and aborted on close. No added drag or ordinary preview requests.
