# Robotic Workshop：3D 建模工作臺 V2.4

此儲存庫為 V2.4 正式 React 前端；同一套 API 契約與實作，沒有可切換的舊版正式流程。

- [前端整合、功能與驗收](docs/workshop-v24-frontend.md)：前端唯一有效設計說明與重現方式。
- [UI／UX 交付檢查](docs/ui-acceptance.md)：每次畫面改動的驗收準則。
- [API 契約與 PG 架構](https://github.com/CurrentTi1024/secure-3d-render-api/tree/main/docs/v2.4)：平台、Image2CAD、Text2CAD、Render 的唯一有效跨倉契約。
- [服務端關鍵技術鏈路](https://github.com/CurrentTi1024/secure-3d-render/blob/main/docs/technical-pipeline.md)、[URDF XML／Mesh 範例](https://github.com/CurrentTi1024/secure-3d-render/blob/main/docs/urdf-worked-example.md)、[官網整合指南](https://github.com/CurrentTi1024/secure-3d-render/blob/main/docs/workshop-website-integration.md)。

## 啟動

需要 Node.js 24。先依 API 與 Render 的 README 啟動同版本的本機服務，再啟動 Vite。開發預設代理至 `WORKSHOP_API_ORIGIN (default dev port 8920)`；可設定 `WORKSHOP_API_PORT`。正式環境提供 `dist/` 並以同源閘道代理業務 POST `/api/v1/…`，不使用合成資料、瀏覽器原始模型下載或自行授權。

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
| `/registration` | 報名導向預覽，不代送報名 |
| `/workshop-live-demo.html?demo=1` | 正式教學入口：同一 React UI 元件與隔離合成資料，18 步操作 |

佈署在官網子路徑時，建置設定 `WORKSHOP_BASE_PATH=/robotic-workshop/`，靜態主機回傳對應 SPA 深連結的入口 HTML；遺失靜態資源及 API 錯誤不得被改寫成 HTML。可在 React 17 官網使用同源 iframe 嵌入獨立 React 18 前端或以入口連結導入。官網 OAuth2 Proxy 是唯一登入入口，由同源登入 Cookie 經代理驗證後注入 Bearer；Web 不自行取得、輸入或保存 Token。另需設定同源報名路徑；具體整合見前述指南及前端契約。

## 測試

`.github/workflows/frontend.yml` 是目前完整的瀏覽器回歸清單，所有新分支與 pull request 都執行檢查、建置及 canonical Chromium 測試。以本機 Chrome/Chromium 或設定 `WORKSHOP_CHROMIUM` 指定可執行檔重現；正式上游服務與真實官網仍需要各自驗收。

`prototypes/prototype-v2.html` 是已核准的凍結 UI 視覺基準，也是 `/workshop-demo.html` 獨立離線 fixture 的來源；僅用於視覺對照、教學回歸。**不是另一版有效設計或正式 API 實作**。使用者進入的主要教學為 live-demo，不依賴本機或公司後端。[視覺對照測量](docs/visual-parity/README.md) 屬於具明確日期／提交的驗收證據。

## 版本管理

只維護唯一有效設計，修改時更新既有 V2.4 文件及測試，不新增過時的平行規格。未來更新自最新 `main` 建立獨立分支（例如 `feat/workshop-v24-compose`），驗證並推送該分支，讓公司儲存庫自行合併。不直接修改或合併 `main`，除非使用者另行明確指定。

## Docker Compose / LAN deployment

Use the single Compose project maintained in the API repository on the same delivery branch. It starts Web + API + Image/Video Worker + Text Worker + Render, and selects local or existing PostgreSQL/MinIO through environment configuration.

Web's internal port is 8080. Only the Web gateway port is published. Set WORKSHOP_ORIGIN in the Compose environment to the actual browser origin (scheme, host/IP, and non-default port). The browser always uses relative `/api/v1/…` URLs; the static build contains no machine IP, token, or private service address.

The Dockerfile accepts `WORKSHOP_BASE_PATH` (default `/`; rebuild for a host subdirectory such as `/robotic-workshop/`), `NODE_IMAGE` (default Node 24) and `NGINX_IMAGE`. Runtime settings:

| Variable | Purpose |
| --- | --- |
| WORKSHOP_API_ORIGIN | Internal API origin, e.g. http://api:8000 |
| WORKSHOP_IMAGE_ORIGIN | Explicit Image2CAD upstream origin, without URL paths |
| WORKSHOP_ENV | development or production; defaults to production |
| IMAGE_CAD_BROWSER_API_KEY | Public A-route-only capability key; development accepts `test-browser`, production 32–512 URL-safe ASCII characters. Injected into runtime browser config by standalone Web. Never use a private Image/Worker/Callback/Render key here. |
| WORKSHOP_PUBLIC_ORIGIN | Exact browser origin as configured by Compose (no trailing slash) |
| WORKSHOP_IMAGE_CA_FILE | Readable CA bundle for verified TLS to an Image2CAD provider, default system CA |
| WORKSHOP_FIXTURE_MODE | Default 0. Only 1 for the isolated synthetic Compose services protected by the test OAuth2 Proxy and Dex |
| WORKSHOP_GATEWAY_SHARED_SECRET | Optional nonfixture gateway credential (32–128 random base64url characters, configured separately at the trusted gateway) |
| WORKSHOP_USER_NT_HEADER / WORKSHOP_USER_NAME_HEADER / WORKSHOP_USER_ID_HEADER / WORKSHOP_USER_DEPARTMENT_HEADER | Configurable display-only OAuth response header mappings; defaults X-User-NT, X-User-Name, X-User-ID, X-User-Department. Backend access/context remains authoritative; never map Authorization or another secret. |
| WORKSHOP_PROMPT_CHECK_TIMEOUT_SECONDS | API Prompt Check default 300 seconds |
| WORKSHOP_PROMPT_CHECK_GATEWAY_TIMEOUT_SECONDS | Defaults to API timeout + 60 seconds |
| WORKSHOP_PROMPT_CHECK_FRONTEND_TIMEOUT_SECONDS | Defaults to gateway timeout + 30 seconds |

**Trusted LAN fixture only:** use fixture mode with the explicit synthetic provider and backend, the isolated OAuth2 Proxy + Dex fixture, WORKSHOP_ENV=development, and IMAGE_CAD_BROWSER_API_KEY=test-browser. Login through the test identity provider; no manually supplied browser bearer, token bridge, or production credentials. Never use sensitive assets because HTTP does not encrypt traffic. Browser UUID uses cryptographic getRandomValues fallback on insecure HTTP, and SHA-256 uses pinned incremental @noble/hashes for insecure origins or large video blobs. The backend revalidates the hash and permissions. Official access is rejected on insecure nonfixture origins.

**Company:** use actual SSO identity injected by the official site and HTTPS. Use the existing official OAuth2 Proxy as the only supported authentication flow. The browser sends same-origin cookies naturally, not a browser-provided Authorization header; that proxy must validate the session and inject the verified Bearer before forwarding platform C routes. Do not expose the Backend directly; it still requires official authentication. No browser token input or token bridge is supported. Image/video A routes are disabled by default outside fixture mode unless the operator configures a shared secret. The official authenticated gateway must strip any incoming `X-Workshop-Gateway-Key` header, then inject its configured secret **after** validating the official session and access policy for each A route. Nginx matches it exactly, never forwards that header, Workshop bearer, cookie, scope or forwarding credentials to the Image2CAD provider, but forwards the public A-route X-API-Key supplied by the browser. Its production value comes from IMAGE_CAD_BROWSER_API_KEY in runtime-config.js; only Vite development uses optional VITE_IMAGE_CAD_BROWSER_API_KEY and defaults to test-browser. This is intentionally browser-visible and cannot authenticate a user; production access still requires official OAuth2 login and gateway policy. The company OAuth2 proxy may route those same six A paths directly to Image2CAD; the provider must accept the distinct browser key only on A media paths, never execute/callback. Platform C routes keep the official bearer/scope only and strip the gateway/API keys. The shared private WORKSHOP_INTERNAL_API_KEY is never passed to Web, bundled or exposed. Do not publish upstream API, Render, storage, execution or callback endpoints through this Web gateway. Corporate CAs, SSO, gateway access control and firewall approvals remain operator-owned qualification. Do not put production secrets in the repository.

The generated Nginx allowlist and Axios/Vite route boundaries use `src/shared/public-api-routes.ts`. Private routes and GET business requests are rejected, public upload is limited to 250 MiB (upstream enforces individual format limits), proxy read/send idle timeout is 180 seconds, and Image/video A requests have per-peer connection/rate limits. Corporate gateway timeouts must satisfy V2.4 contract, including the configured Prompt Check timeout chain (defaults API 300s, Web gateway 360s, browser 390s) and 165s+ video operation. Nginx preserves SPA deep routes and does not treat missing static files or private API responses as HTML. Internal Web liveness is `GET /__workshop_health` and does not reveal backend state.

For Vite development only, change `WORKSHOP_API_ORIGIN` and `WORKSHOP_IMAGE_ORIGIN` instead of hardcoding a browser endpoint; `VITE_IMAGE_CAD_BROWSER_API_KEY` defaults to `test-browser` in the dev server only. For company static production deployments supply the public A-route value in the same-base runtime-config.js before the bundle loads (e.g. `window.workshopDeployment = Object.freeze({fixtureMode:false, imageCadBrowserApiKey:"<public-A-key>"})`); do not require production rebuilds to rotate it. `WORKSHOP_DEV_HOST` defaults to 0.0.0.0. Use Compose for real LAN sharing, not an unauthenticated production development server.


**Cross-repository contract regression:** from the frontend checkout, run `node --experimental-strip-types scripts/verify-public-contract.mjs ../secure-3d-render-api/docs/v2.4` using the actual API checkout path. All current documented browser routes must agree (6 A + 32 C). Build and test the Web gateway with `docker build -t workshop-web:v24-test .` and `node tests/integration/gateway-compose.test.mjs` (isolated synthetic echo upstream; requires the local Python base image). Run `node tests/integration/gateway-vite.test.mjs` for the same A/C key boundary through Vite. CI also builds and checks `/robotic-workshop/`. Local 2026-12-24 acceptance: 58/58 unit tests, 13 canonical browser suites, actual non-root Nginx root/subpath gate and static routes using cached Node 22 build override. CI is configured to build the default Node 24 Docker image. Actual external SSO and provider qualification remains separate.
