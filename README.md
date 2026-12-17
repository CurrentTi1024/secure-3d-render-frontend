# Robotic Workshop · 3D Studio

## 入口和目录

- `/`：React V2 工作台。同源调用 `/api`；受保护的场景从服务端接收渲染图片与必要的编辑属性，浏览器不拿 GLB、URDF、ZIP 原件或存储签名。
- `/workshop-demo.html?demo=1`：点工作台标题右边的「播放操作演示」打开。构建时从批准的 [V2 离线原型](prototypes/prototype-v2.html)原样输出。仅使用合成内容，不调用工作台 API；演示状态不写入真实目录或草稿。默认不播放，可以前后查看对应的页面状态。
- `src/features/`：生成与结果、工作台、目录、3D 编辑器；`src/shared/`：契约、网络请求与共用控件；`src/legacy/`：保留的兼容入口；`tests/`：单测及浏览器验收。

工作台的三行是建议操作，不锁定模型数量。同类模型和标准件可以重复加入。导入支持自包含 GLB、无外部依赖 URDF 或含一个 URDF 与所需依赖的 ZIP。生成结果先看六向图片，再决定保存、校准或废弃。标准件尺寸锁定；带关节资产支持等比例尺寸校准和按原生轴调姿。保存草稿与提交固定快照是两个动作。

## 启动

需要 Node 24。先按 API 和 Render 仓库 README 启动本地服务。Vite 默认代理到 `127.0.0.1:8920`，也可在 `.env.development.local` 中设置 `WORKSHOP_API_PORT`。正式部署使用构建产物 `dist/`，由受信入口同源代理 `/api`，不使用开发服务器或本机演示身份。

```powershell
npm ci
npm run dev -- --host 127.0.0.1 --port 5178
npm run build
```

本机预览到期后，从 Scene 仓库运行 `./benchmarks/start_workshop_preview.ps1` 恢复固定地址；只看动画，传 `-OfflineDemo`，不需启动服务。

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

`node tests/e2e/workbench.test.mjs` 使用隔离 API fixtures。跨仓真实联调从 Scene 使用 [V2 生产契约与复跑文档](https://github.com/CurrentTi1024/secure-3d-render/blob/main/docs/v2-production.md)，使用合成资产；不要指向正式库或正式项目。
