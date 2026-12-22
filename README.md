# Robotic Workshop · 3D Studio

## 入口和目录

- `/`：React V2 工作台。同源调用 `/api`；受保护的场景从服务端接收渲染图片与必要的编辑属性，浏览器不拿 GLB、URDF、ZIP／7z 原件或存储签名。
- `/workshop-live-demo.html?demo=1`：從工作台點「播放操作示範」。直接使用現行 React 頁面與元件；18 步示範使用獨立合成資料、在記憶體內操作，不會上傳或下載模型、寫入工作台專案，或送出報名。預設不播放；可暫停或前後切換步驟。
- `/workshop-demo.html?demo=1`：保留舊版離線 HTML 作為驗收基準，不再是工作台的主要示範入口。
- `src/features/`：生成与结果、工作台、目录、3D 编辑器；`src/shared/`：契约、网络请求与共用控件；`src/legacy/`：保留的兼容入口；`tests/`：单测及浏览器验收。

工作台前三步是建模引導，不限制各類模型數量；第四步返回官網複賽報名，不提交作品。同类模型和标准件可以重复加入。导入支持自包含 GLB、无外部依赖 URDF 或含一个已展开 URDF 与所需依赖的 ZIP／7z。生成结果先看六向图片，再决定保存、校准或废弃。标准件尺寸锁定；带关节资产支持等比例尺寸校准和按原生轴调姿。保存草稿与提交固定快照是两个动作。

## 網址與部署

工作臺採同一份 React 應用程式與瀏覽器路由。切換頁面會更新網址，上一頁／下一頁、重新整理與直接貼上連結都可使用。進入受保護的模型、任務或管理頁時仍由 API 驗證。編輯器有未儲存變更時，離開頁面（包括瀏覽器返回）會要求確認；新場景不會自動存草稿，儲存後網址會切換為已儲存組裝。

| 入口 | 網址 |
| --- | --- |
| 工作臺 | `/` |
| 照片／影片、文字建模 | `/generate/image`、`/generate/text` |
| 任務中心、任務結果 | `/tasks`、`/tasks/{id}` |
| 我的模型、組裝模型 | `/models`、`/models/assemblies` |
| Robot Library、管理員上傳 | `/library`、`/library/upload` |
| 3D 編輯器 | `/editor/new`、`/editor/models/{id}`、`/editor/assemblies/{id}` |
| 報名整合預覽、舊版入口 | `/registration`、`/legacy` |

若官網站掛在子路徑，建置前設定 `WORKSHOP_BASE_PATH=/robotic-workshop/`；不設定時使用根目錄。部署端應在同一前綴提供靜態檔案，並對有效的前端文件路徑回傳入口 HTML；未知文件路徑由入口顯示 404，部署端同時回應 404。不要把遺失的 JS、圖片或 `/api` 請求改寫成 HTML。API 仍使用同源 `/api`，不套用前端前綴。舊的工作臺和報名書籤進入時會用新網址替換，不增加瀏覽紀錄。

`npm run test:routing` 使用本機 Chrome 與隔離 API fixtures，同時檢查根路徑、子路徑、前進後退、重整、直接連結、無權管理頁與未儲存防護。PR 也會執行 `npm run check`、`npm run build` 和這組瀏覽器測試。正式部署驗收需另外使用實際 Scene/API 入口測 HTTP 狀態與權限。

## 启动

需要 Node 24。先按 API 和 Render 仓库 README 启动本地服务。Vite 默认代理到 `127.0.0.1:8920`，也可在 `.env.development.local` 中设置 `WORKSHOP_API_PORT`。正式部署使用构建产物 `dist/`，由受信入口同源代理 `/api`，不使用开发服务器或本机演示身份。

```powershell
npm ci
npm run dev -- --host 127.0.0.1 --port 5178
npm run build
```

本機有三種互斥預覽方式。請在 Scene、API、Frontend 使用同一交付版本，並確認執行的是對應的預覽埠，不要混用上一輪仍在執行的 API：

| 模式 | 如何開啟 | 寫入行為 |
| --- | --- | --- |
| 離線操作動畫 | 從 Scene 執行 `./benchmarks/start_workshop_preview.ps1 -OfflineDemo` | 無後端，只有合成資料；不會上傳或儲存 |
| 完整本機聯調 | Frontend 先執行 `npm run build`；Scene 執行 `./benchmarks/start_workshop_preview.ps1 -Port 52946 -NoOpen` | 由啟動腳本綁定 loopback 的隔離測試環境；只匯入合成資產 |
| 本機管理頁外觀 | Frontend 先執行 `npm run build:local-preview`；使用新的隔離本機預覽埠 | 只在 loopback 顯示管理表單，不會接通官網 API，不可提交；正式發佈必須重新執行 `npm run build` |

本機服務到期後需重啟；瀏覽器報 `ERR_CONNECTION_REFUSED` 時先查該埠是否有 listener，不要把離線動畫當作正式 Web 狀態。跨倉部署、私有 PNG、正式 Web 的 CSS 過渡與離線原型的 Canvas 2D 算圖差異，見 Scene 的[關鍵技術鏈路](https://github.com/CurrentTi1024/secure-3d-render/blob/main/docs/technical-pipeline.md)。URDF 語法、mesh 相依及匯入範例見 [URDF XML／Mesh 範例](https://github.com/CurrentTi1024/secure-3d-render/blob/main/docs/urdf-worked-example.md)。

## 验收

改動頁面或操作示範前，先依 [工作台介面交付檢查](docs/ui-acceptance.md) 對照既有畫面，並驗證空態、操作回饋與桌面／窄螢幕。

```powershell
npm run check
npm run build
node tests/e2e/prototype-v2-polish-100.cjs
npm run test:visual -- http://127.0.0.1:5178
npm run test:screens -- http://127.0.0.1:5178
node tests/e2e/workshop-demo-build.test.cjs http://127.0.0.1:5178
```

浏览器用本机 Chrome。视觉检查以定版原型作对照：`test:visual` 测量同为空态时的工作台和导航，`test:screens` 逐个实际打开主要页面并把成对截图与清单写入临时目录。截图是复核输入，不把不同数据或渲染像素的页面当作自动等同。以页面控件、状态与联调结果验收功能。无需将录制文件提交到仓库。

回歸測試分成兩層，不以 mock 回應當成渲染或正式官網整合通過證據：

- 隔離的 Chrome fixture：`node tests/e2e/workbench.test.mjs`、`studio-catalog.test.mjs`、`catalog-segments.test.mjs`、`catalog-vendors.test.mjs`、`library-admin.test.mjs`、`archive-import.test.mjs`、`generation-v2.test.mjs`、`task-center.test.mjs`（皆位於 `tests/e2e/`）。未指定真實原點時，`registration-selection.test.mjs` 也用隔離 fixture。
- 真實 API＋Render：設定 `WORKSHOP_TEST_ORIGIN` 為本機隔離環境的實際 loopback URL 後，執行 `robot-vendor-preview.test.mjs`、`editor-translation.test.mjs`、`registration-selection.test.mjs`；`urdf-7z-preview.test.mjs` 另外需要 `WORKSHOP_7Z_FIXTURE`，`urdf-glb-preview.test.mjs` 另外需要 `WORKSHOP_URDF_GLB_ZIP`、`WORKSHOP_URDF_GLB_7Z`（再指定 `WORKSHOP_GLB_FIXTURE` 可一併驗證獨立 GLB 匯入及六向 PNG）。後兩項會上傳資料，只能指向隔離本機測試環境；素材準備與重跑方式見 Scene [V2 驗收指南](https://github.com/CurrentTi1024/secure-3d-render/blob/main/docs/v2-production.md)。
- `library-admin-local-preview.test.mjs` 可用 `EXPECT_LOCAL_ADMIN=1` 驗證專用本機建置的表單可見、不可提交；一般正式建置不設該變數，確認入口隱藏。官網實際驗權與上傳由整合方驗收，這些 Chrome 測試不會呼叫正式服務。

## 复赛官网集成

若要在官網保留 React 17 的外框，可把獨立部署的工作台放進同源 iframe；若不需要官網頁首和側欄，直接連到工作台子路徑較簡單。閘道、下載邊界、深連結與測試站驗收見 [官網整合指南](https://github.com/CurrentTi1024/secure-3d-render/blob/main/docs/workshop-website-integration.md)。

工作站只负责建模和保存，不代提交报名。官网可在现有复赛报名页添加「打开 3D 建模工作台」链接，指向官网团队实际挂载的工作站路径；挂载 Workshop，传入 request 与 registrationHref（报名页同源绝对路径）。独立运行时也可在 index.html 或原型 head 设置 meta[name=workshop-registration-url]。未配置时使用明确标记的本机试走页，可双向跳转，不会写入报名记录。正式官网仓库和路由不包含在此检出中。

生成默认名称为 single-…，保存新组装默认为 assembly-新组装，均可编辑。上传必须填写模型名称；文件扩展名不作为模型名称保存。单次上传上限为 32 MiB。包含外部网格或贴图的 URDF 必须保留原目录结构，将一个 URDF 与所有依赖打包成未加密的 ZIP 或 7z。我的模型的六向预览仅返回 PNG，不返回原始三维资产。

「挑選參賽」先在「我的模型」頂部顯示行內確認列，不開預覽彈窗。點「確認」才將組裝的 assemblyId 與 assemblyVersion 帶到同源報名地址，不上传几何文件，也不提交作品。集成方须使用当前账号重新解析并校验该组装与版本、展示确认后才允许正式报名；旧版本或非所属项目拒绝。在独立版，本机报名预览会针对当前账号用同一 API 核对版本，且不写入记录。

## Robot Library 分類與廠商篩選
所有類型與「全部」共用同一個分段控制項。舊版預覽可能用同一份前端建置檔，但仍執行舊 API；遇到不認識新版分類時，請開與本次建置配對的新版預覽，不需刪除模型或改分類。
分類預設「全部」，廠商預設「所有廠商」。搜尋與篩選集中在同一區；廠商可複選（任一家皆可），並與分類、名稱取交集。換分類會清除已選廠商、回到第一頁，保留搜尋文字和每頁筆數；只修改搜尋文字時則保留已選廠商。未附廠商資料的庫內模型歸到「未指定廠商」，不從檔名猜廠牌。標準模型的「檢視」使用與我的模型相同的六視角 PNG 視窗，放大後滑動滾輪可切換視角；不下載模型檔。卡片與視窗只在模型有有效的參考連結時顯示該連結；「廠商選型參考」另列官網產品系列，不表示庫存或檔案下載。

Robot Library、我的模型（單體／組裝）與任務中心預設每頁 9 筆，也可選 18 或 36 筆。變更大小會回第一頁，保留目前的搜尋和篩選，資料仍由 API 分頁。

標準庫依類別分為機械手臂、夾爪、末端工具、靈巧手、四足機器人、零件，以及未有有效分類的「未分類」。在 3D 編輯器中，展開分類才載入該類第一頁，可逐類載入更多；搜尋只重新載入當前展開的分類。管理員上傳必須指定一個實際類別，「未分類」僅用於查看既有資料。

## Robot Library 標準模型上傳

只對由部署端驗證的 Robot Library 管理員顯示「上傳標準模型」。官網同源整合必須由受信入口注入管理員聲明，瀏覽器不送信任標頭、不憑網址參數或本機角色給權限。前端先向 `/api/access` 確認 `libraryAdmin === true`；新增廠商、分類、模型之前會再次確認，API 也會逐項驗證。

- 廠商與模型類型都是單選，從 `GET /api/library-admin/taxonomy` 搜尋。找不到可新增，成功後自動選取；新分類會出現在 Robot Library 與 3D 編輯器。已有分類顯示原名或內建翻譯，目錄與檔案儲存使用穩定 ASCII ID。編輯器用 `GET /api/library/taxonomy` 讀分類，不因新分類而預載模型。
- 標準模型傳到同源 `POST /api/library-admin/assets`，欄位包含名稱、廠商 ID、分類 ID、檔案、目錄版本、請求 ID，以及可選的 `referenceUrl`。保留相同檔案與欄位重試時沿用請求 ID，避免重複入庫。支援 32 MiB 以內的 GLB、URDF、ZIP、7z；API 審核檔案並存入 MinIO，不寫入參賽者「我的模型」。原件不提供公開下載。
- 管理員也可從模型的六視角預覽編輯或清除參考連結，不必重傳。連結以 `POST /api/library-admin/assets/{id}/reference` 儲存，僅允許 HTTP 或 HTTPS，瀏覽器不會在點擊前載入網址。
- 如官網宿主需自訂接法，可注入 `libraryAdmin: LibraryAdminAdapter`（見 `src/features/catalog/library-admin-contract.ts`）。同一使用者與專案內用穩定 adapter，會話變更則替換；宿主仍要讓 API 獨立驗權。沒有寫入回呼時禁止對應操作。
- `npm run build:local-preview` 僅於 loopback 顯示可試搜尋的表單，明確標示未接上傳服務，不可新增、不可送出。一般建置不啟用本地展示權限。

本機測試：`node tests/e2e/library-admin-first-party.test.mjs` 驗證同源 multipart、穩定請求 ID、驗權撤銷後不送出、分類可見及失敗重試；`library-admin.test.mjs` 驗證宿主 adapter 契約。正式官網的管理查詢與維護頁不由此頁取代。

## 任務中心更新
任務中心可見且有排隊或產生中的任務時，每 60 秒自動同步；有篩選的情況也會同步其他頁面的未完成任務。切到背景會暫停，回來再更新；全部任務結束即停止。使用現有任務狀態 API，並在背景同步後更新清單，不會把目前的篩選重置。關閉工作台不會取消已送往產生服務的任務。

## 工作台語系

新版工作台預設 zh-TW（臺灣繁體中文），可用右上角地球切換。語系選擇存於本機；測試或整合可用 lang 查詢參數指定 BCP 47 語系，例如 en-US、ja-JP、ar-SA。ar-SA 使用由右至左的版面。使用者命名、檔名與伺服器識別碼不翻譯。

zh-TW 與 en-US 涵蓋新版工作台各操作頁；另有 16 個地區語系，進階地區字典按需載入。未知的伺服器診斷保留原文。舊式 ?legacy 入口不納入。新增介面詞條統一用 i18n/locale 的 t()，保留插值序號，並在英文檔增加對應；不要翻譯資料識別欄位或在 JSX 手拼英文空格。

正式 Web 的匯入視窗（「我的模型」與 3D 編輯器共用）以 18 語系字典顯示所有靜態說明，檔名與固定模型前綴保留原樣。窄畫面會換行顯示完整格式及上限，不需滑鼠停留才看得到。獨立離線操作示範仍為繁體中文。

Web 的固定名稱前綴為 SINGLE- 與 ASSEMBLY-。匯入時可選類型；匯入為組裝時，GLB／URDF／ZIP／7z 來源做為新組裝的一個物件，保留來源版本與 URDF 關節，但不猜測原檔的獨立裝配關係。既有歷史檔不會批次改名。

### Generation queue development preview

Run `npm run dev -- --mode queue-stage` and open `/tasks`. This dev-server-only switch exercises the staged PostgreSQL queue reads, not the legacy customer task view. Chrome end-to-end mock: `node tests/e2e/queue-stage.test.mjs` after `npx playwright-core install chromium` (or supply `WORKSHOP_CHROMIUM`).

The workbench reads the unfiltered pending-review total and the task page reads filtered cursor pages. Reads refresh once per minute when visible and on returning to the tab; there is no browser-triggered worker sync. `?teamId=...` is forwarded as a scope request, not authorization. Normal builds do not enable this preview, or switch upstream/official identity integration. The staged review renders six authenticated PNG/JPEG views through the existing gallery. After all six responses complete, only the default-team context displays stage save/discard controls; the backend still authorizes each decision and checks the attempt number. The dev-only task page also offers Text to CAD submission and retries for eligible failed/canceled jobs in the default-team scope. Image/video submission remains unavailable in this preview pending the approved media contract. Calibration remains in the existing legacy workflow until the stage API exposes verified model format and dimensions.

The same dev mode routes `/models` and `/models/assemblies` to the staged normalized saved-model read contract. It provides cursor paging, search, and confirmed soft delete on the default team. It does not expose file download, geometry editing, assembly editing, or show mock previews.

The same stage mode routes `/library` through the normalized catalog and linked category/vendor facets. To test administration, start it with `VITE_WORKSHOP_STAGE_LIBRARY_ADMIN_UI=1 npm run dev -- --mode queue-stage`. The flag shows the entry only and grants no authority. The browser verifies admin access on the server, and all writes are authorized there again. Supported client file choices are GLB, URDF, ZIP and 7z (32 MiB); upload creates a draft and publishing requires a separate button. Published catalog items open an 80%-wide six-view dialog with protected PNG responses. Browser fixture: `node tests/e2e/robot-library-stage.test.mjs`.

From the default-team staged models list, the shared import dialog accepts a single GLB, URDF, ZIP or 7z and sends a user-chosen suffix; the staged API appends the immutable prefix. The chosen classification determines the destination list. A retry with unchanged file/kind/name retains the request UUID while that dialog session is open. Uploaded and AI-generated models with available previews use their corresponding protected six-view routes, including authorized read-only team scopes; imported assemblies are opaque model files, not editable assembly scenes.

In `queue-stage`, `/editor/new` opens a restricted normalized editor for the verified default-team route. It uses the server source profile and includes native position/rotation inputs, supported-frame pointer drag (left rotates; right or Shift+left moves), server-bounded joint adjustment, parent/link attachment, six-view preview, two-point measurement, and a create-only save with a retry-stable UUID. Only private asset references and pose information cross the write API; the browser receives rendered images and bounded metadata, not geometry. This is not the production editor: general catalog pagination, reopen/overwrite, orbit/pan, crop, and legacy scene import are not switched to normalized APIs. An attached model requires the matching frame’s local basis; if it is absent, numeric fields remain available but drag is rejected.
