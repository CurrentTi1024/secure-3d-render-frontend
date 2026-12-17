# Robotic Workshop · 3D Studio

## 目录与入口

src/main.tsx 启动应用，src/features/ 按生成和编辑功能组织，src/shared/ 共享类型、请求与组件，src/legacy/ 保留旧版入口。tests/unit/ 为单元测试，tests/e2e/ 为浏览器测试，prototypes/ 仅用于评审。

Node 24。默认启动 Render 8921 和 API 8920。可在 .env.development.local 中设置 WORKSHOP_API_PORT 以匹配本机 API 端口。本机 CPU 环境用 8924，API 的 RENDER_URL 指向 http://127.0.0.1:8923。执行 npm ci，然后 npm run dev -- --host 127.0.0.1 --port 5178。用 Google Chrome 打开 http://127.0.0.1:5178/ 。生产构建 npm run build，部署 dist 并同源代理 /api。开发服务器仅用于本机。

首次使用可载入合成演示。左键拖动旋转，右键拖动平移。未选中时操作视图，单击模型或场景树选中后只操作该实例。点击空白或按 Esc 取消选择。滚轮始终缩放整个画布，不改模型尺寸。量测模式下左键点选两个表面点。

正视沿 XY、俯视沿 XZ、等轴测沿相机平面移动。松手提交位姿，遮挡以最终画面为准。数值面板可以精确定位。尺寸保存覆盖资产，撤销只覆盖场景增删与位姿。上传自包含静态 GLB，资产右侧 + 添加实例。提交组合产生独立快照。生成模型需 API 端配置私有推理服务，视频由浏览器取一帧。

npm run test:smoke 针对独立空白本机演示环境，要求已安装 Chrome，测试会临时移动第二个实例并撤销，不可指向生产。
运行 npm test 验证拖动规则、平移方向和旋转计算。

## 离线交互原型

用 Chrome 打开 [prototype.html](prototypes/prototype.html)。这是用户流程和交互基线，React 运行入口仍为 src/main.tsx。开发前读取 [Render main 的 AGENTS.md](https://github.com/CurrentTi1024/secure-3d-render/blob/main/AGENTS.md) 与五份共享文档，按 [进度表](https://github.com/CurrentTi1024/secure-3d-render/blob/main/docs/progress.md) 划分任务。

1. 工作台进入 Image/Video to CAD 或 Text to CAD。提交后在任务中心推进模拟队列，查看、保存或废弃结果。三个列表均按每页 9 条分页，“我的模型”按单体与组装分开。
2. 选择单体尺寸校准，或打开组装模型。在编辑器搜索、预览、添加实例。V 选择、G 移动、R 旋转、M 量测、F 适应。左拖空白环视，左拖物件旋转。右拖移动已选物件，无选择时平移画布。浏览器截获手势时改用 Shift 加左拖。
3. 选中机器人后释放滑杆更新姿态。非标准件可独立校准。最终保存更新当前单体或当前组装。放弃修改不写档。

样例来自合成几何与预解析运动树。导入、分割、AI、排队、预览图和存储均为本地模拟，不能用于厂商保密模型或工程验收。文件内嵌图像，不代表网络下载量。不要将内嵌页面、全量几何或 localStorage 持久化直接迁至生产。

已安装 Chrome 后在本仓库执行 npm ci 和 npm run test:prototype。测试使用独立上下文与临时样例，覆盖导航、三类分页、弹窗、画布、实例、关节、量测和保存。

## 模块边界与提交前检查

业务组件与 Hook 就近放在 src/features/ 下。useWorkshopCatalog 加载工作台任务和资产，useModelCatalog 处理编辑器搜索。跨功能复用的请求和契约放 src/shared/。新功能不得依赖 legacy/，禁止将原型模型打包进生产页面。

安装依赖后执行 npm run check 和 npm run build。check 依次检查 Prettier、TypeScript 严格类型及未使用变量、Node 单测。npm run format 可修复排版。运行 npm run test:prototype 需要 Chrome。

## V2 定版与实际页面

[V2 离线原型](prototypes/prototype-v2.html)仅用于评审，[设计与验收说明](prototypes/prototype-v2-design-review.md)记录已批准的流程。生产页面不加载其中的演示数据或几何模型。

实际页面按现场模型、机器人与工具、场景组装三个步骤引导。每一步都是工具入口，支持重复加入模型。生成任务的六面预览只接收服务器渲染图；保存后可在我的模型中校准、删除和再次使用。已知厂商零件的分类来自服务端元数据。

UI 契约测试：`node tests/e2e/workbench.test.mjs`（Chrome 与隔离 API fixtures）。真实联调：设置 `LOCAL_DEMO=1` 及 `WORKSHOP_TEST_ORIGIN` 为独立回环网关后运行 `node tests/e2e/studio.test.mjs`；会新建测试资产，不可指向生产。
