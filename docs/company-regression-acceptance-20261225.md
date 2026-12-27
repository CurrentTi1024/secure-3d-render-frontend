# 公司聯調九項回歸：驗收覆蓋矩陣（2026-12-25）

## 證據分級

- **A**：真實 Chromium → Web gateway → API → PG/MinIO/Render（及需要時兩個 Worker）；本機隔離的合成身分、合成 Image/Text 生成服務。這不是公司服務驗收。
- **B**：真實 API/PG/MinIO/Render 或原生 URDF 渲染，未由瀏覽器完成整條操作。
- **C**：真實 Chromium 但 API 回應為 fixture，或單元/結構測試。能驗證 UI 與規約，不能替代 A/B。
- **D**：僅公司實際整合才可證實的外部依賴，未測。

本輪本機 Compose 已通過 13 個 checkpoint、129 個 canonical POST。這是實際五個應用服務與儲存/渲染整合，不是每個 UI 操作與公司 AI 的全量驗收。CI 分開跑 API、Render、Frontend：FE CI 多數是 C，API CI 是帶隔離 PG/MinIO/Render 的 B（固定 Render commit、所選 release suite 不允許 skip），不是同一個流程中的三倉真實整合。正式交付以三個修復分支的固定 SHA 與公司聯調結果為準。

| 功能／情境 | 證據與檢查入口（相對該倉根目錄） | 等級／缺口 |
|---|---|---|
| Image / Video 標記、分割、Mask 預覽、提交 | API `tests/compose/acceptance.mjs`：真實瀏覽器 multipart、image segment、worker callback；MP4 解碼時間戳、16 遮罩、舊 revision 拒絕。`tests/compose/producer.py` 嚴格要求 image points 為 JSON 字串欄位；video JSON points 陣列遵循既有規約。 | A 通過合成 upstream；D 公司真實分割端點的欄位與影像/影片尺寸仍待確認。 |
| 模型名稱、查重、並發提交 | FE `tests/e2e/workshop-contract.test.mjs` UI 與 canonical POST；API `tests/test_v23_generation_pg.py::test_workspace_model_name_atomic_admission` 真實 PG 跨請求 admission。 | B/C；單一工作區的同名、同一時間提交、失敗/廢棄/刪除名稱生命週期；真正公司 workspace 授權 D。 |
| Text2CAD Prompt Check | API Compose acceptance：拒絕 prompt 不建立 job、回饋修改再提交 URDF、七視角、callback；`tests/test_v24_prompt_check.py` 逾時、取消、並發；FE `tests/e2e/v24-prompt-real.test.mjs` 真實隔離 API。 | A/B；實際公司 prompt quality 模型、長時間耗時、公司 proxy timeout D。 |
| Queue、狀態流轉、worker callback、重試 | API `tests/compose/acceptance.mjs` 成功/拒絕/廢棄/失敗重試同一 job/attempt、receipt replay；`tests/test_v23_generation_pg.py` 四 replicas/75 team、quota shrink；`tests/test_v24_worker_real_io.py`/`test_v24_text_real_io.py` 及 callback fence、不同來源拒絕；FE `tests/e2e/workshop-contract.test.mjs` UI。 | A/B/C；真實 AI pod busy/斷線、回調和網路故障 D，合成容量測試不等於公司實際吞吐。 |
| 七視角檢視／放大、縮圖、廢棄與保存 | API Compose acceptance 七 PNG、no-store、各 job preview、save/discard；FE `tests/e2e/v24-preview-views.test.mjs` 圖庫切換；`tests/e2e/workshop-visual-parity.test.mjs` 成對截圖。 | A/C；實際 upstream 七視角的模型品質 D。 |
| GLB / URDF / ZIP / 7z 匯入，單體/組裝 | FE `tests/e2e/workshop-real-platform.test.mjs` GLB 及原生 URDF，實際 browser/import；API `tests/test_v23_native_archives_e2e.py` 真實 PG/MinIO/Render：原始檔、GLB visual 依賴、壓縮格式、無效/加密/截斷、保存重開及 pin；`tests/test_v24_upload_boundary.py` 邊界；新增 `tests/e2e/workshop-vendor-archive-real.test.mjs` 真實廠商 archive 瀏覽器驗收入口。 | A/B；實際 Techman TM12S ZIP 瀏覽器匯入七視角與關節 assembly 重開通過，詳細見下；7z 真實 API 原生隔離驗證，但未用真實廠商 7z 在瀏覽器重測；其他公司私有模型 D。 |
| Robot Library 管理者上傳、廠商/類別、上架/下架、七向 HQ PNG | API `tests/test_v24_platform_stage4_e2e.py` 真實 PG/MinIO/Render、權限/配置/上架 CAS、修復後 768×540 HQ；FE `tests/e2e/v24-library-visibility.test.mjs` mock provider browser，draft 版面 898px 縮為約 147px、手機不溢出；`tests/e2e/v24-library-real.test.mjs` 實際服務的可重現入口，更新 HQ 尺寸斷言；Render `docs/verification/catalog-seven-view-quality-20261225.md` 24 個本地真實廠商/fixture ZIP、168 HQ PNG、原始面數等於渲染面數。 | B/C；公司真實 admin SSO D。HQ 只影響新上傳；修復前已儲存的低解析 PNG **不會自動重製**，需另行規劃有權限的 backfill。 |
| 工作區隔離、管理者與成員 | FE `tests/e2e/workshop-admin-scope-real.test.mjs` real fixture，API `tests/test_v24_role_watermark_pg.py`、`test_v23_admin_policy.py`、`test_v24_platform_stage4_e2e.py`；會員真實 Compose 登入，匿名及私有路由拒絕。 | A/B/C；公司 SSO、正式 roster、proxy 與 TLS D。 |
| 編輯器選取、orbit、平移、量測、兩側折疊、貼邊預覽 | FE `tests/e2e/workshop-editor.test.mjs` mock browser 視覺與 hover/interactions；`tests/e2e/workshop-real-platform.test.mjs` actual browser orbit；API `tests/test_v24_render_stage3_e2e.py` 真實 render/pick/measure；另有本輪生成 GLB 實際操作回歸驗收：貼邊七視角、量測 hover 不遮擋、60.076mm、平移 [29.772,-7.656,0] 且 raster 只由舊切至新一次、39 POST 無資料洩露，且 surface edit 啟用時無自我競用 503。 | A/B/C；維持區分合成生成結果與公司真實模型。 |
| 尺寸、關節、混合組裝保存/覆蓋/重開 | API Compose acceptance 生成 GLB 150 mm 修改、Text URDF hinge、混合 assembly；FE `tests/e2e/workshop-real-platform.test.mjs` 實際單體及 URDF joint overwrite、assembly；API `tests/test_v23_native_archives_e2e.py` 原始檔 pin/刪除後保持、巢狀組裝；FE `tests/e2e/workshop-scene-history.test.mjs` undo/redo、`workshop-nested-assembly.test.mjs` mock。 | A/B/C；真實 TM12S joint_1 完成端點與內部值復測，保存/重開保留關節值；未逐一測試所有廠商所有軸。實際公司生成 GLB 性質 D。 |
| 場景降面、效能邊界、裁切 | FE `tests/e2e/workshop-dense-real.test.mjs` >150 萬面場景 proxy、禁精確量測、原始 pin save/open；`workshop-surface-prism-v2-real.test.mjs` 實際經 PG/MinIO/Render 四類裁切與保存；Render 1 CPU/2 GiB 效能報告。 | A/B（既有基準）；本輪不提高面數預算；公司硬體、真實模型、並發尾延遲 D。挖空研究未上線。 |
| 參賽挑選與外部跳轉 | FE `tests/e2e/workshop-admin-scope-real.test.mjs` 真實 scope、跨隊禁止；API `tests/test_normalized_assembly_create_pg.py` registration 重查/衝突；FE 既有路由及 visual 截圖。 | A/B/C；正式官網報名交接與最終結果 D。 |
| 操作範例、i18n、各頁視覺 | FE `tests/e2e/workshop-live-demo.test.mjs` 實際 React 18 checkpoints，以合成資料示範；`workshop-demo-build.test.cjs`、`workshop-locales.test.mjs`、`workshop-visual-parity.test.mjs`；凍結參考原型 `prototypes/prototype-v2.html`。 | C；視覺截圖必須人工查看，不能用測試成功直接判定 1:1。各語完整文字品質、實際裝置尺寸仍需驗收。 |

## 真實廠商瀏覽器補測與新缺陷

- 本機測試使用已核准的 Techman TM12S ZIP（3,098,987 bytes）原始廠商網格，非合成 URDF。普通成員經真實 Web/API/PG/MinIO/VTK 匯入，七個 512×360 `My models` 預覽均解碼成功、具可見像素及抗鋸齒半透明邊緣；人工檢查機械臂完整。這不是 Robot Library Admin 的 768×540 HQ 路徑；後者由原生 24 組與 API stage4 測試獨立證明。公司發現的斷裂原檔仍未取得，不能保證該檔已修復。
- 進入 3D 編輯器，貼邊預覽七個切換控制，實際渲染 76,862 面，非 proxy。原始 Chrome `input[type=range]` 的 End 序列化結果 `6.28318530717959` 大於 URDF 上限 `6.283185307179586`，舊程式嚴格檢查拒絕，真實廠商關節操作無回應。修正範圍只有瀏覽器輸入邊界：不超過八倍縮放 binary64 epsilon 的數值漂移收斂到原始上下限；正常、真正越界與非有限值均保留嚴格語意。兩個單元測試通過。
- 修正後 Web build `2827da0c204ed60904b21cf303af3dd55fc2d652`，直接透過原隔離 fixture 重開既有匯入檔：Home/End 真實 native frame 分別收到精確的 `-6.283185307179586`、`+6.283185307179586`；接著內部值 `6.157521601036` 產生不同真實 raster。組裝保存、重開後 pin 與此關節值正確保留；此輪 34 authenticated POST、沒有模型下載或瀏覽器錯誤。等價 2π 端點不以圖案必須不同來判斷，獨立用真實請求值證明。
- 重現：`WORKSHOP_COMPOSE_FIXTURE=1`、合成 gateway `WORKSHOP_E2E_ORIGIN`、使用官方 OAuth2/Dex 合成身分、本機已核准廠商 ZIP/7z 的 `WORKSHOP_VENDOR_ARCHIVE`，執行 `node tests/e2e/workshop-vendor-archive-real.test.mjs`。可選 `WORKSHOP_VENDOR_EXISTING_NAME` 在同一 disposable fixture 重用已匯入檔，以及 `WORKSHOP_VENDOR_SCREENSHOT`。不要使用公司憑證或在正式服務執行。本報告不包含任何實際憑證或模型二進位。


## 最終三倉實際執行與 Render 競用回歸

- 固定執行版本：API `7d485a8`、Render `9d6e4e5`、Frontend `4e66fe1`，隔離 Compose 真實 Chromium 全流程 **13/13** checkpoint、129 次 canonical POST，無瀏覽器錯誤、無模型資料下載。耗時 26.324 秒（本機隔離合成服務，非公司 AI 推理效能）。
- 實際聯調曾復現 Render 單一 native slot 下，背景 GLB 裁切 capability 與下一個 frame／儲存產生的 preview-six 競用，回傳 503；取消 HTTP 不等於取消正在執行的原生 CPU 工作。
- 修正：capability 與 frame 共用一個限量序列 lane；已派發的工作自然結束，待處理 frame 僅保留最新；前景儲存與七視角預覽等待 lane 真正閒置並確認 draft 未異動，不自動重送 mutation。保留既有 HTTP timeout；儲存中禁止修改尺寸，其他使用者的資源耗盡仍依正常 503 處理。
- FE `tests/e2e/workshop-editor-capacity.test.mjs` 三種確定性競用情境通過（立即儲存、七視角預覽、連續尺寸 145→150），無原生請求重疊。最新 FE 全部 64 項 unit checks、TypeScript、production build、editor/history/cut browser regression 皆通過。
- 在同一固定執行版本、surface edit 啟用下，`tests/e2e/workshop-generated-glb-editor-real.test.mjs` **6/6** checkpoint、39 次 canonical POST：真實 capability 1 次、editor 503 為 0；相機旋轉及 150 mm 校準、七視角重新儲存、貼邊七圖、量測 60.076 mm、平移 [29.772, -7.656, 0] mm（固定同一原生 camera/span、raster 舊→新僅切換一次）與組裝儲存均通過。此輪為合成生成服務產出的實際 GLB，並非公司模型。
- 重現：上述測試限定 `WORKSHOP_COMPOSE_FIXTURE=1`、隔離 `WORKSHOP_E2E_ORIGIN`、官方 OAuth2/Dex 合成身分、既有生成 GLB 的 `WORKSHOP_EDITOR_ASSET_ID`，另設 `WORKSHOP_REQUIRE_SURFACE_CUT=1` 啟用本次競用斷言。可選 `WORKSHOP_EDITOR_EVIDENCE` 寫入 PNG 與 JSON；不可在公司正式服務上執行或寫入憑證。


## 下一步公司驗收閘門

1. 實際 Image2CAD / Text2CAD staging 依序跑 mask、prompt、callback、Busy/timeout/retry、七視角；不要求同事重新部署未變更契約。保留真實 request/response（去除憑證），確認 schema，而非只測 mock。
2. 用公司批准的真實生成 GLB 和各廠商模型，分開跑保存、量測、關節、七視角和連續拖移；不將公司模型外傳。UI 截圖逐頁對照 V2 原型及目前修復版。
3. 公司實際 SSO、workspace、Admin 權限、官網重定向、Nginx/K8s/外部 PG/MinIO、資源配置與性能另行驗收。不可將本機隔離結果標為已發版或公司 PROD 完成。

建議持續把三倉固定 SHA 的隔離 Compose 實際瀏覽器流程納入共同 release gate，FE 已新增 V2 視覺布局 CI 檢查，並對量測 hover、貼邊預覽、頁籤同列、按鈕間距等新增具體 DOM/截圖斷言，避免僅驗證 HTTP 200 或元素存在。
## 2026-12-26：前端獨立發布複核（程式基線 `626d289`）

範圍是現行 fix/workshop-company-regressions；不是舊原型或公司正式環境。本機 Chromium 使用實際 React 路由、Axios 與受控合成 HTTP 回應（上面 C 級），不將 fixture 當成正式 AI 服務或實體模型驗證。

| 公司聯調問題／新增需求 | 現行修正及驗收證據 |
|---|---|
| 1. Image segmentation points 型別 | multipart `points` 為 JSON 字串，非檔案／陣列欄位；`workshop-contract` 驗證原始檔、SHA 與 A-only key；`workshop-visual-parity` 驗證遮罩操作、模型名稱空白聚焦與重名後重新送出。 |
| 2. 恢復 V2 3D editor 操作 | `workshop-editor` 使用正式模型庫、空畫布、加入模型、關節角及 revisioned save/reopen；`workshop-editor-capacity` 驗證 render/capability/save 序列化與快速操作，非假畫面。 |
| 3. 點選模型側邊貼邊預覽 | `workshop-editor` 以實際非阻塞 preview panel 驗證先覽後加、分類及分頁、hover 對比與選中；七向 API 與模型／庫檢視共用保護 PNG。 |
| 4. 量測 hover 模型消失、兩點藍線不穩 | `workshop-editor` 檢查 hover 不清除畫布、同一攝影機 span/center、藍線距離與舊回應不可覆蓋新攝影機。 |
| 5. GLB 尺寸保存類型／Busy | 前端保存使用 canonical editor/save、依模型類型及 revision，忙碌時保留草稿與同一 requestId、後續 frame 不抹掉警告；`workshop-editor` 驗證三次 retry 內容一致。實際 GLB／URDF 幾何完整性和 Busy recover 另由整合測試驗證。 |
| 6. 任務中心搜尋、來源、決策 modal | 全部狀態／搜尋／來源不互相擠壓，mobile task row 同時可見狀態和操作；七向結果大 modal、無圖狀態 480px compact modal、retry 有明確樣式、底部決策留白。`workshop-visual-parity` 有 desktop/mobile bounding box assertion。 |
| 7. Robot Library 預覽馬賽克／斷臂 | FE 圖片 object-fit 保持比例，受保護七向／舊六向、放大切換、滾輪及 retry 由 `v24-preview-views`、`v24-library-visibility` 驗證；原生 URDF/GLB mesh 是否正確渲染、色彩和邊緣品質由 Render 真實廠商資產測試判定，不能用 fixture PNG 證明。 |
| 8. 分割預覽常駐、Name 必填及重複 | 未選資料／點時停用，提交時聚焦必填及顯示後端重名英文警告；`workshop-visual-parity` 實測第一次重名、修正同一 workflow 後送出。實際資料庫 atomic admission 由 API 測試驗證。 |
| 9. Text2CAD submit 黏住輸入框 | 描述、快捷範例、提交保留間距；多輪 PromptCheck 內嵌左側、右側僅真實原始內容／對話歷史；single/multi 選項＋自由輸入、Markdown 安全、N/Y、回覆取消與逾時同 requestId 重試，只有 passed 才進任務中心。 `v24-text-contract` 驗證完整會話、Unicode、錯誤與 queue polling。 |
| OAuth2 Proxy、隊伍、唯讀、Admin | `workshop-proxy-auth`／`workshop-session-identity` 驗證同源 cookie、無 browser bearer、HTTP 401 與 header identity invalidation；`workshop-workspace`／`workshop-admin-scope`／`workshop-readonly` 驗證預設可用隊伍、75 隊切換、普通隊員唯讀、admin 依有效權限略過全域/隊伍唯讀、禁止代替其他隊伍報名、無資格不可深連、scope 轉換安全。 |
| Robot Library 新增與編輯、分類搜尋／計數 | 上傳全寬可點擊/拖曳/鍵盤，錯誤保留表單；遙測搜尋競態防護和 canonical duplicate，vendor/category 可新增回傳 ID；管理員 edit metadata-only、軟刪除與 revision、requestId 重試；filter count 取完整後端 facet，非分頁估算；分類優先／廠商選擇／關鍵字分列及 row overflow、不同實體 Tag、非所有選項均可見的可捲動布局。 `workshop-library-maintenance`、`workshop-library-taxonomy`、`v24-library-visibility`。禁止替換已發布模型檔；正式 URDF/GLB 類型由服務端回傳，不依 ZIP/7z 副檔名臆測。 |
| UIUX/語系及通知 | normal/read-only 共用四步驟元件，受限的按鈕顯示 lock、hover/focus 提示和 click/Enter/Space toast，不發 API 或導航；可瀏覽的工具仍可用，4.5:1 對比、同高度 badges 由 read-only fixture 驗證。Task list 60s polling，活動資料才續訂、背景頁暫停、回到頁面 refresh；工作臺 pending-review count 取同一 canonical summary。18 語系含 RTL 與長字串，用實際 locale fixture 和 responsive 錨點檢查。 |

已獨立核對同一分支 API v2.4 OpenAPI 聯集：`verify-public-contract.mjs` 通過 **6 A + 32 C**；Chrome fixture 僅觸發 canonical POST，無私網 execute/callback/render 或 Browser Bearer。Vite gateway 受控 A key、C stripping、私網路徑拒絕測試通過。README 現已移除淘汰的 token mode 及舊 route 數；現行 Prompt Check API/Web/browser timeout 為 300/360/390 秒，均配置化。
**本機複核結果：** `626d289` 已通過 Prettier、TypeScript、72/72 單元測試、正式 Vite build，以及 CI 同列 20/20 Chromium fixture suites（routing、workshop-contract、proxy-auth、session-identity、text-contract、contract-hardening、preview-views、library-visibility、library-maintenance、library-taxonomy、editor、editor-capacity、workspace、admin-scope、readonly、locales、nested-assembly、scene-history、surface-cut、visual-parity）。Visual opt-in 18 locale × 9 route 共 162 個 layout assertions 通過；執行中新增與排版獨立的廢棄結果 modal，因此最終持續 gate 必須以整合提交重新執行。新增 modal（共用元件，預設焦點取消、無 native confirm）亦通過追加的 workshop-contract 實測：取消 0 次請求、兩次失敗/重試使用同一 requestId、成功刷新為 discarded；保留 busy/防重送。前端這一級測試均不等同公司實際生成服務、正式 SSO、真實資料或 PROD 容量評估。真正 OAuth2 Proxy + Dex、PG/MinIO/Render、合成 provider 整合結果由 API release gate 紀錄；公司實際 Image2CAD/Text2CAD、SSO header 對應、ACL、企業 CA、正式資料畫質及資源配額尚須公司環境完成。
