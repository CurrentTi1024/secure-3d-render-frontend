# Robotic Workshop：3D 建模工作臺 V2.4

此儲存庫為 V2.4 正式 React 前端；同一套 API 契約與實作，沒有可切換的舊版正式流程。

## 文件索引

| 文件 | 內容 |
| --- | --- |
| [前端整合與功能規格](docs/workshop-v24-frontend.md) | 現行 V2.4 業務、路由、各模組及驗收 |
| [UI／UX 驗收清單](docs/ui-acceptance.md) | 操作狀態、版面、動畫及響應式檢查 |
| [UI／UX Lessons Learned](docs/lessons-learned.md) | 開發時必遵守的可讀性、對齊、間距規則 |
| [視覺對照與測量](docs/visual-parity/README.md) | 原型與現行 UI 的可重現驗收證據 |
| [瀏覽器 CI 工作流程](.github/workflows/frontend.yml) | 單元、建置、真實 Chromium 與部署測試 |
| [開發協作規範](AGENTS.md) | 分支、契約與交付要求 |

**跨倉來源（唯一權威）：** [API 契約、架構與 PostgreSQL ERD](https://github.com/CurrentTi1024/secure-3d-render-api/tree/main/docs/v2.4) · [Render 技術鏈路](https://github.com/CurrentTi1024/secure-3d-render/blob/main/docs/technical-pipeline.md) · [官網整合指南](https://github.com/CurrentTi1024/secure-3d-render/blob/main/docs/workshop-website-integration.md)。

## 啟動

需要 Node.js 24。先依 API 與 Render 的 README 啟動同版本的本機服務，再啟動 Vite。開發預設代理至 `WORKSHOP_API_ORIGIN (default dev port 8920)`；可設定 `WORKSHOP_API_PORT`。正式 Web 只提供 `dist/`，公司 OAuth2 Proxy 直接轉發同源 POST `/api/workbench/v1/…` 或 `/api/image2cad/v1/…`，不使用合成資料、瀏覽器原始模型下載或自行授權。

```powershell
npm ci
npm run dev -- --host 0.0.0.0 --port 5178
npm run check
npm run build
```

| 路由 | 功能 |
| --- | --- |
| `/` | 四步工作臺、待檢視任務數 |
| `/generate/image`、`/generate/text` | 影像／文字建模 |
| `/tasks`、`/tasks/{id}` | 任務搜尋、檢視、儲存或廢棄 |
| `/models`、`/models/assemblies` | 自有模型與組裝 |
| `/library`、`/library/upload` | Robot Library 與已授權管理 |
| `/editor/new`、`/editor/models/{id}`、`/editor/assemblies/{id}` | 3D 編輯 |
| `/manage/administrators`、`/manage/teams` | 由左下頭像開啟的全域管理（後端角色授權；不依賴選隊） |
| `/registration` | 報名導向預覽，不代送報名 |
| `/workshop-live-demo.html?demo=1` | 正式教學入口：現行 React UI 與隔離合成資料，競賽四階段 18 步動態操作 |

佈署在官網子路徑時，建置設定 `WORKSHOP_BASE_PATH=/robotic-workshop/`，靜態主機回傳對應 SPA 深連結的入口 HTML；遺失靜態資源及 API 錯誤不得被改寫成 HTML。可在 React 17 官網使用同源 iframe 嵌入獨立 React 18 前端或以入口連結導入。官網 OAuth2 Proxy 是唯一登入入口，由同源登入 Cookie 經代理驗證後注入 Bearer；Web 不自行取得、輸入或保存 Token。另需設定同源報名路徑；具體整合見前述指南及前端契約。

## 測試

`.github/workflows/frontend.yml` 是目前完整的瀏覽器回歸清單，所有新分支與 pull request 都執行檢查、建置及 canonical Chromium 測試。以本機 Chrome/Chromium 或設定 `WORKSHOP_CHROMIUM` 指定可執行檔重現；正式上游服務與真實官網仍需要各自驗收。

`prototypes/prototype-v2.html` 是已核准的凍結 UI 視覺基準，也是 `/workshop-demo.html` 獨立離線 fixture 的來源；僅用於視覺對照、教學回歸。**不是另一版有效設計或正式 API 實作**。使用者進入的主要教學為 live-demo，僅進行正式授權檢查，之後不呼叫任何真實業務服務。[視覺對照測量](docs/visual-parity/README.md) 屬於具明確日期／提交的驗收證據。

## 版本管理

只維護唯一有效設計，修改時更新既有 V2.4 文件及測試，不新增過時的平行規格。後續更新自最新 `main` 或經核對內容相同的當日 fix 分支進行（例如 `fix/workbench-20261230`），驗證並推送該分支，讓公司儲存庫自行合併。不直接修改或合併 `main`，除非使用者另行明確指定。

## Docker Compose / 公司部署

使用 API 儲存庫同一交付分支的 Compose。正式 Web 內部埠 8080、僅供 SPA 靜態資源及 runtime-config，不代理任何業務 API，不需要 API/provider upstream URL 或 gateway shared secret。公司既有 OAuth2 Proxy 是唯一登入入口，直接按以下精確 POST allowlist 分流（清單見 src/shared/public-api-routes.ts）：

| 公開路徑 | 轉發至 | 安全邊界 |
| --- | --- | --- |
| `/api/workbench/v1/` 下 37 支公開 C API | Workbench API | OAuth2 驗證 session 後注入 Bearer；保留 workspace scope，不帶公開 browser API key。role/list、create、delete 由後端驗證 local role0。 |
| `/api/image2cad/v1/image/segment` 及 `/api/image2cad/v1/video/{upload,segment,propagate,preview}` | Image2CAD | OAuth2 session/ACL + browser-visible browser API key；不得向 provider 轉送 Workbench Bearer、Cookie、workspace 或私有金鑰。 |
| 其他頁面及靜態資源 | Web | SPA 深層連結回退入口，缺檔與所有 /api/ 路徑均 404。 |

公司閘道需拒絕其他 API，包括 internal/job-callback、system/ready、Image2CAD reconstruction、所有 Text2CAD/Render 與 /health、/health/live、/health/ready，不得用無條件 AP 前綴轉發。拒絕非 POST 業務、query、trailing slash、跨站請求；現有 image 不修改，各項 SSO header/TLS/ACL/timeout 由公司環境驗收。若公司閘道不能滿足精確 allowlist 與 header 隔離，不應直接上線。瀏覽器不自行保存 token 或私密 key。

Runtime：WORKSHOP_ENV=production（預設）；IMAGE_CAD_BROWSER_API_KEY 為 32–512 URL-safe browser-visible A key，由 runtime-config 注入，不需重建。WORKSHOP_FIXTURE_MODE 預設 0。WORKSHOP_USER_NT_HEADER / WORKSHOP_USER_NAME_HEADER / WORKSHOP_USER_ID_HEADER / WORKSHOP_USER_DEPARTMENT_HEADER 為顯示身分用途，禁止映射敏感 header。Prompt Check timeout：WORKSHOP_PROMPT_CHECK_TIMEOUT_SECONDS=300、WORKSHOP_PROMPT_CHECK_GATEWAY_TIMEOUT_SECONDS 預設 API+60s、WORKSHOP_PROMPT_CHECK_FRONTEND_TIMEOUT_SECONDS 預設 Gateway+30s；正式 Gateway 必須另行套用。Image2CAD 分割（圖片／影片）及傳播處理期限預設 `IMAGE_CAD_SEGMENT_TIMEOUT_SECONDS=120`、`IMAGE_CAD_PROPAGATE_TIMEOUT_SECONDS=120`（開發 Vite 變數加 VITE_）；前端各加45秒傳輸裕量，正式 OAuth2 Gateway 至少加35秒。Provider 必須同步使用相同處理值；排隊／BUSY 退避不計入。互動 BUSY 退避由 IMAGE_CAD_INTERACTIVE_RETRY_BASE_SECONDS（開發加 VITE_）設定，預設 10 秒、允許 1–30 秒，最多三次（10/20/30 秒，各附 0–250ms jitter）；不使用 Worker 的正式生成退避設定。上傳及預覽預設不變。Docker build 支援 WORKSHOP_BASE_PATH（根或 /robotic-workshop/）、NODE_IMAGE 與 NGINX_IMAGE。正式入口必須 HTTPS。

**隔離本機 Compose**：只容許 WORKSHOP_FIXTURE_MODE=1、WORKSHOP_ENV=development、IMAGE_CAD_BROWSER_API_KEY=test-browser、WORKSHOP_API_ORIGIN=http://api:8000、WORKSHOP_IMAGE_ORIGIN=http://image-fixture:8080、WORKSHOP_PUBLIC_ORIGIN=實際 LAN origin。僅本機合成資料、隔離 OAuth2 Proxy＋Dex，勿使用公司憑證或資產。獨立 nginx fixture template 保留精確 POST A/C、Origin/query/跨站檢查、header 隔離與單一 Prompt Check 長 timeout；WORKSHOP_IMAGE_CA_FILE 為 fixture 內部 CA，預設系統 CA。生產 template 完全沒有 proxy_pass。Web 自身 liveness GET /__workshop_health 保留；瀏覽器主機 /health、/health/live、/health/ready 一律 404，不代理後端 readiness。Vite 的本機開發代理仍只接受相同精確 A/C 路徑，配置 WORKSHOP_API_ORIGIN、WORKSHOP_IMAGE_ORIGIN；Image A route 限 loopback fixture 或明確受信任測試閘道證明。

**驗收**：node --experimental-strip-types scripts/verify-public-contract.mjs ../secure-3d-render-api/docs/v2.4 比對 API 契約 37 C + 6 A；node tests/integration/gateway-vite.test.mjs 實測本機代理；docker build -t workshop-web:v24-test . 後 node tests/integration/gateway-compose.test.mjs 測試正式 Web 靜態及隔離 fixture 安全邊界；CI 同時驗證子路徑與 Chromium。公司正式 SSO/provider 仍須實地測試。

管理選單：role0 可維護普通管理員 NT（新增／移除，role0 不可刪除）；role0/1 可搜尋隊伍、檢視成員 NT 與切換唯讀狀態。隊伍資料由官網名單匯入，工作臺不新增、修改隊伍內容或刪除。唯讀寫入以伺服器原始 updateTime（expectedUpdateTime）及 expectedReadOnly 做 CAS，成功修改時更新時間與操作者 NT，不更動官網隊伍名單；衝突重新查詢，不重送寫入。沒有隊伍的管理員仍可使用管理入口；未獲資格一般使用者仍為隔離頁。
