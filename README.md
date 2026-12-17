# Robotic Workshop · 3D Studio

Node 24。默认启动 Render 8921 和 API 8920。可在 .env.development.local 中设置 WORKSHOP_API_PORT 以匹配本机 API 端口。本机 CPU 环境用 8924，API 的 RENDER_URL 指向 http://127.0.0.1:8923。执行 npm ci，然后 npm run dev -- --host 127.0.0.1 --port 5178。用 Google Chrome 打开 http://127.0.0.1:5178/ 。生产构建 npm run build，部署 dist 并同源代理 /api。开发服务器仅用于本机。

首次使用可载入合成演示。左键拖动旋转，右键拖动平移。未选中时操作视图，单击模型或场景树选中后只操作该实例。点击空白或按 Esc 取消选择。滚轮始终缩放整个画布，不改模型尺寸。量测模式下左键点选两个表面点。

正视沿 XY、俯视沿 XZ、等轴测沿相机平面移动。松手提交位姿，遮挡以最终画面为准。数值面板可以精确定位。尺寸保存覆盖资产，撤销只覆盖场景增删与位姿。上传自包含静态 GLB，资产右侧 + 添加实例。提交组合产生独立快照。生成模型需 API 端配置私有推理服务，视频由浏览器取一帧。

npm test 针对独立空白本机演示环境，要求已安装 Chrome，测试会临时移动第二个实例并撤销，不可指向生产。
运行 node --test handles.test.mjs 验证拖动规则、平移方向和旋转计算。

## 离线交互原型

双击 [prototype.html](prototype.html) 即可试用，无需安装依赖或启动服务。提供四种合成模型。单击卡片添加实例，V 选择，G 移动，R 旋转，M 两点量测，F 适应画布。选中后拖动彩色轴可沿单轴移动。机械臂的标准尺寸锁定。修改其他模型尺寸会同步更新其所有实例。

草稿和最近一次可见实例快照只保存在当前浏览器，受本地文件存储设置影响。顶部历史按钮可恢复快照或重载示例。此页面使用内置合成几何和本地 Canvas 计算，不加载真实 GLB，不请求远程 API，不适用于保护企业模型。正式编辑器仍走服务端渲染。

装好开发依赖和 Chrome 后，运行 node prototype.test.cjs 复测交互。测试使用独立临时浏览器上下文。

## V2 定版基线

打开 [prototype-v2.html](prototype-v2.html) 查看 V2 离线原型；[设计与验收说明](prototype-v2-design-review.md)。V2 不替换上面的 V1 原型或正式前端。

安装项目开发依赖及 Chrome、Edge 后，运行 node prototype-v2-polish-100.cjs 复跑 100 个独立模拟会话。
