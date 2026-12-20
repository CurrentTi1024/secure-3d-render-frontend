# Robotic Workshop · 3D Studio

## 入口和目录

- `/`：React V2 工作台。同源调用 `/api`；受保护的场景从服务端接收渲染图片与必要的编辑属性，浏览器不拿 GLB、URDF、ZIP／7z 原件或存储签名。
- `/workshop-demo.html?demo=1`：点工作台标题右边的「播放操作演示」打开。构建时从批准的 [V2 离线原型](prototypes/prototype-v2.html)原样输出。仅使用合成内容，不调用工作台 API；演示状态不写入真实目录或草稿。默认不播放，可以前后查看对应的页面状态。
- `src/features/`：生成与结果、工作台、目录、3D 编辑器；`src/shared/`：契约、网络请求与共用控件；`src/legacy/`：保留的兼容入口；`tests/`：单测及浏览器验收。

工作台前三步是建模引導，不限制各類模型數量；第四步返回官網複賽報名，不提交作品。同类模型和标准件可以重复加入。导入支持自包含 GLB、无外部依赖 URDF 或含一个已展开 URDF 与所需依赖的 ZIP／7z。生成结果先看六向图片，再决定保存、校准或废弃。标准件尺寸锁定；带关节资产支持等比例尺寸校准和按原生轴调姿。保存草稿与提交固定快照是两个动作。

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

工作站只负责建模和保存，不代提交报名。官网可在现有复赛报名页添加「打开 3D 建模工作台」链接，指向官网团队实际挂载的工作站路径；挂载 Workshop，传入 request 与 registrationHref（报名页同源绝对路径）。独立运行时也可在 index.html 或原型 head 设置 meta[name=workshop-registration-url]。未配置时使用明确标记的本机试走页，可双向跳转，不会写入报名记录。正式官网仓库和路由不包含在此检出中。

生成默认名称为 single-…，保存新组装默认为 assembly-新组装，均可编辑。上传必须填写模型名称；文件扩展名不作为模型名称保存。单次上传上限为 32 MiB。包含外部网格或贴图的 URDF 必须保留原目录结构，将一个 URDF 与所有依赖打包成未加密的 ZIP 或 7z。我的模型的六向预览仅返回 PNG，不返回原始三维资产。

「挑選參賽」先在「我的模型」頂部顯示行內確認列，不開預覽彈窗。點「確認」才將組裝的 assemblyId 與 assemblyVersion 帶到同源報名地址，不上传几何文件，也不提交作品。集成方须使用当前账号重新解析并校验该组装与版本、展示确认后才允许正式报名；旧版本或非所属项目拒绝。在独立版，本机报名预览会针对当前账号用同一 API 核对版本，且不写入记录。

## Robot Library 分類與廠商篩選
所有類型與「全部」共用同一個分段控制項。舊版預覽可能用同一份前端建置檔，但仍執行舊 API；遇到不認識新版分類時，請開與本次建置配對的新版預覽，不需刪除模型或改分類。
廠商多選位於名稱搜尋左側。同時勾選多家會列出任一家庫存；名稱和模型類型則必須同時符合。結果由 API 篩選後再分頁，切換名稱或類型不會清掉已選廠商。未附廠商資料的庫內模型歸到「未指定廠商」，不從檔名猜廠牌。

標準庫依類別分為機械手臂、夾爪、末端工具、靈巧手、四足機器人、零件，以及未有有效分類的「未分類」。在 3D 編輯器中，展開分類才載入該類第一頁，可逐類載入更多；搜尋只重新載入當前展開的分類。管理員上傳必須指定一個實際類別，「未分類」僅用於查看既有資料。

## Robot Library 標準模型上傳（官網整合）

一般正式建置及官網未接入時沒有管理員入口。若要在本機預覽管理頁，使用 `npm run build:local-preview`；此模式只在本機位址顯示管理員表單，不接上傳服務，不能送出。官網掛載 `Workshop` 時，可選擇傳入穩定的 `libraryAdmin: LibraryAdminAdapter`（型別位於 `src/features/catalog/library-admin-contract.ts`）。整合方應在帳號／專案切換時更新 adapter，並把它綁到同一個已驗證的官網工作階段：

- `checkAccess(signal)` 呼叫官網既有管理權限 API；只接受明確的布林 `true`。不從工作臺角色、網址或本機設定推導權限。未設定或檢查失敗時不顯示入口。
- 選配 `upload({ name, manufacturer, category, file }, signal)`：把標準模型交給官網既有上傳 API，由官網解析廠商、儲存模型與資料。表單只接受 32 MiB 以內的 GLB、URDF、ZIP 或 7z；官網端必須再次檢查管理權限、租戶、輸入、檔案內容與限制，並防重複寫入。確認授權但尚未接入 upload 時，頁面明確標示未連線，不允許送出。

官網實際端點、管理查詢及維護頁不在本前端配置，不新增本機管理 API，不把上傳送到一般使用者的「我的模型」。

## 任務中心更新
任務中心可見且有排隊或產生中的任務時，每 60 秒自動同步；有篩選的情況也會同步其他頁面的未完成任務。切到背景會暫停，回來再更新；全部任務結束即停止。使用現有任務狀態 API，並在背景同步後更新清單，不會把目前的篩選重置。關閉工作台不會取消已送往產生服務的任務。

## 工作台語系

新版工作台預設 zh-TW（臺灣繁體中文），可用右上角地球切換。語系選擇存於本機；測試或整合可用 lang 查詢參數指定 BCP 47 語系，例如 en-US、ja-JP、ar-SA。ar-SA 使用由右至左的版面。使用者命名、檔名與伺服器識別碼不翻譯。

zh-TW 與 en-US 涵蓋新版工作台各操作頁；另有 16 個地區語系，進階地區字典按需載入。未知的伺服器診斷保留原文。舊式 ?legacy 入口不納入。新增介面詞條統一用 i18n/locale 的 t()，保留插值序號，並在英文檔增加對應；不要翻譯資料識別欄位或在 JSX 手拼英文空格。

Web 的固定名稱前綴為 SINGLE- 與 ASSEMBLY-。匯入時可選類型；匯入為組裝時，GLB／URDF／ZIP／7z 來源做為新組裝的一個物件，保留來源版本與 URDF 關節，但不猜測原檔的獨立裝配關係。既有歷史檔不會批次改名。
