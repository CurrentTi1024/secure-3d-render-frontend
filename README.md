# Robotic Workshop：3D 建模工作臺 V2.4

此儲存庫為 V2.4 正式 React 前端；同一套 API 契約與實作，沒有可切換的舊版正式流程。

- [前端整合、功能與驗收](docs/workshop-v24-frontend.md)：前端唯一有效設計說明與重現方式。
- [UI／UX 交付檢查](docs/ui-acceptance.md)：每次畫面改動的驗收準則。
- [API 契約與 PG 架構](https://github.com/CurrentTi1024/secure-3d-render-api/tree/main/docs/v2.4)：平台、Image2CAD、Text2CAD、Render 的唯一有效跨倉契約。
- [服務端關鍵技術鏈路](https://github.com/CurrentTi1024/secure-3d-render/blob/main/docs/technical-pipeline.md)、[URDF XML／Mesh 範例](https://github.com/CurrentTi1024/secure-3d-render/blob/main/docs/urdf-worked-example.md)、[官網整合指南](https://github.com/CurrentTi1024/secure-3d-render/blob/main/docs/workshop-website-integration.md)。

## 啟動

需要 Node.js 24。先依 API 與 Render 的 README 啟動同版本的本機服務，再啟動 Vite。開發預設代理至 `127.0.0.1:8920`；可設定 `WORKSHOP_API_PORT`。正式環境提供 `dist/` 並以同源閘道代理業務 POST `/api/v1/…`，不使用合成資料、瀏覽器原始模型下載或自行授權。

```powershell
npm ci
npm run dev -- --host 127.0.0.1 --port 5178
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
| `/registration` | 報名導向預覽，不代送報名 |
| `/workshop-live-demo.html?demo=1` | 正式教學入口：同一 React UI 元件與隔離合成資料，18 步操作 |

佈署在官網子路徑時，建置設定 `WORKSHOP_BASE_PATH=/robotic-workshop/`，靜態主機回傳對應 SPA 深連結的入口 HTML；遺失靜態資源及 API 錯誤不得被改寫成 HTML。可在 React 17 官網使用同源 iframe 嵌入獨立 React 18 前端或以入口連結導入。官網需注入記憶體內的 `window.workshopIdentity.getToken()`（或 `configureWorkshopIdentity` callback），以及同源報名路徑；具體整合見前述指南及前端契約。

## 測試

`.github/workflows/frontend.yml` 是目前完整的瀏覽器回歸清單，所有新分支與 pull request 都執行檢查、建置及 canonical Chromium 測試。以本機 Chrome/Chromium 或設定 `WORKSHOP_CHROMIUM` 指定可執行檔重現；正式上游服務與真實官網仍需要各自驗收。

`prototypes/prototype-v2.html` 是已核准的凍結 UI 視覺基準，也是 `/workshop-demo.html` 獨立離線 fixture 的來源；僅用於視覺對照、教學回歸。**不是另一版有效設計或正式 API 實作**。使用者進入的主要教學為 live-demo，不依賴本機或公司後端。[視覺對照測量](docs/visual-parity/README.md) 屬於具明確日期／提交的驗收證據。

## 版本管理

只維護唯一有效設計，修改時更新既有 V2.4 文件及測試，不新增過時的平行規格。未來更新自最新 `main` 建立獨立分支（例如 `chore/workshop-v24-cleanup`），驗證並推送該分支，讓公司儲存庫自行合併。不直接修改或合併 `main`，除非使用者另行明確指定。
