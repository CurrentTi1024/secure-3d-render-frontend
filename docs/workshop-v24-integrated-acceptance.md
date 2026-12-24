# Workshop V2.4 Frontend 整合驗收紀錄（2026-12-24）

## 實作與驗收版本

- 2026-12-24 獨立前端契約審查、Text2CAD Prompt Check（固定 URDF）及 GLB 表面裁切已整合，保留既有 18 語系和受保護的伺服器渲染，不向瀏覽器傳送模型原始檔。
- 原生整合驗收邏輯基準：a1023801e22aa1e3cf194c9c43510fac64f73e32。其實際瀏覽器測試對接同一組可拋棄的 API／PostgreSQL／MinIO／Render 測試服務。Prompt Check 6 次實際平台 POST，檢查約 10 秒，拒絕原因保留、修改後通過，刻意丟失成功回應後使用同一 requestId 重試取得同一個 jobId；驗證隱式工作區確認標頭、固定 URDF 請求、無原始模型傳輸或直接呼叫生成服務。上游真實模型生成能力不在此瀏覽器測試中宣稱；生成後七視角由獨立 Worker 整合驗收覆蓋。
- 同一組整合服務的 GLB 瀏覽器驗收：28 次 POST、revision 1 → 2、12 → 20 個三角面、七張原生 PNG、無瀏覽器錯誤或模型下載。裁切功能仍須伺服器啟用且符合來源、角色及版本限制；不宣稱支援實體挖空。

## 最終視覺修正

- 最終前端正式建置基準：c4553445cdc82c93fbed66d274640fe299e1d9de。避免沿用舊全域 section 高度造成 Prompt Check 狀態面板被拉長；狀態容器改為具即時朗讀語意的緊湊 div，機器人跑步追逐方塊、支援 prefers-reduced-motion。此修正未變更資料、API 路徑、請求欄位、錯誤處理或狀態流轉。
- 1440×900 與 390×844 的實際 Chromium 正式建置畫面已檢視：桌機面板約 62 px、手機約 64 px。測試在桌機及手機分別強制高度低於 130／150 px，動畫、提示與提交按鈕均在視窗內且無被遮蔽或水平溢位；手機以收起選單的正常狀態驗收。
- 最終建置：Prettier、TypeScript、54/54 單元測試、12/12 Chromium 契約與功能測試、額外正式建置 Prompt Check 視覺測試及 18 個示範檢查點均通過。示範隔離，不呼叫外部生成服務或下載模型。

截圖僅保留於本機忽略目錄 .local/prompt-checking-desktop.png、.local/prompt-checking-mobile.png；整合服務驗收截圖 .local/prompt-real-*.png 與 .local/surface-cut-real-*.png 為合成測試資料、非正式環境。部署真實 SSO、上游正式服務與環境壓測仍須各自驗收。
