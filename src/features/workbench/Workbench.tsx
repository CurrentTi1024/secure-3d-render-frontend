import {
  Box,
  CirclePlay,
  ArrowUpRight,
  Images,
  Bot,
  Move3d,
  Layers3,
  Trash2,
  TextCursorInput,
  Upload,
} from "lucide-react";
import type { ReactNode } from "react";
import type { Asset } from "../../shared/types";

export type ToolIntent = "arm" | "tool";
export type PreparedModel = { key: string; asset: Asset };
type Props = {
  entries: PreparedModel[];
  waiting: number;
  recent?: string;
  busy: boolean;
  onImage: () => void;
  onText: (intent: ToolIntent) => void;
  onLibrary: (intent: ToolIntent) => void;
  onImport: () => void;
  onAssembly: () => void;
  onHistory: () => void;
  onTasks: () => void;
  onRemove: (key: string) => void;
};
function Step({
  index,
  title,
  summary,
  children,
}: {
  index: string;
  title: string;
  summary: string;
  children: ReactNode;
}) {
  return (
    <li className="workbench-step">
      <span className="step-index" aria-hidden="true">
        {index}
      </span>
      <div className="step-copy">
        <h2>{title}</h2>
        <p>{summary}</p>
      </div>
      <div className="step-actions">{children}</div>
    </li>
  );
}

export function Workbench(p: Props) {
  return (
    <>
      <div className="workbench-title">
        <h1>搭建你的 3D 工作站</h1>
        <a
          className="workbench-demo-link"
          href="./workshop-demo.html?demo=1"
          target="_blank"
          rel="noopener"
          aria-describedby="workbench-demo-example"
        >
          <CirclePlay aria-hidden="true" />
          播放操作演示
          <ArrowUpRight aria-hidden="true" />
        </a>
        <span id="workbench-demo-example" hidden>
          12 吋晶圆上料工位示例，在新标签页打开。打开后不会自动播放。
        </span>
      </div>
      {p.recent && (
        <div className="workbench-status">
          <div>
            <small>最近保存的组装</small>
            <h2>{p.recent}</h2>
          </div>
          <button onClick={p.onHistory}>查看组装历史</button>
        </div>
      )}
      {p.waiting > 0 && (
        <div className="workbench-status">
          <div>
            <strong>{p.waiting} 个生成结果等你确认</strong>
            <small>先核对图片，再决定是否入库。</small>
          </div>
          <button onClick={p.onTasks}>查看结果</button>
        </div>
      )}
      <ol className="workbench-steps" aria-label="推荐流程">
        <Step
          index="01"
          title="先建立现场"
          summary="从照片或视频还原现场，也可直接导入已有模型。"
        >
          <button className="primary" onClick={p.onImage}>
            <Images />
            Image/Video to CAD
          </button>
          <button disabled={p.busy} onClick={p.onImport}>
            <Upload />
            导入现场模型
          </button>
        </Step>
        <Step
          index="02"
          title="再配机器人和工具"
          summary="标准件和自制件可以一起用，同类模型可重复添加。"
        >
          <div
            className="workbench-tool-group"
            role="group"
            aria-label="机械臂工具"
          >
            <small aria-hidden="true">机械臂</small>
            <div>
              <button onClick={() => p.onLibrary("arm")}>
                <Bot />
                Robot Library
              </button>
              <button onClick={() => p.onText("arm")}>
                <TextCursorInput />
                Text to CAD
              </button>
            </div>
          </div>
          <div
            className="workbench-tool-group"
            role="group"
            aria-label="夹爪／治具工具"
          >
            <small aria-hidden="true">夹爪／治具</small>
            <div>
              <button onClick={() => p.onLibrary("tool")}>
                <Bot />
                Robot Library
              </button>
              <button onClick={() => p.onText("tool")}>
                <TextCursorInput />
                Text to CAD
              </button>
            </div>
          </div>
        </Step>
        <Step
          index="03"
          title="放进同一个场景"
          summary="摆放模型，调整关节与安装关系，保存组装。"
        >
          <button disabled={p.busy} onClick={p.onAssembly}>
            <Move3d />
            3D 编辑器
            {p.entries.length > 0 && (
              <span className="tool-count">{p.entries.length}</span>
            )}
          </button>
          <button onClick={p.onHistory}>
            <Box />
            我的模型
          </button>
        </Step>
      </ol>
      {p.entries.length > 0 && (
        <details className="prepared-summary">
          <summary>
            <Layers3 />
            本次组装清单 · {p.entries.length} 项
          </summary>
          <ul>
            {p.entries.map(({ key, asset }) => (
              <li key={key}>
                <Box />
                {asset.name}
                <button
                  title="移出清单"
                  aria-label={"移出清单 " + asset.name}
                  onClick={() => p.onRemove(key)}
                >
                  <Trash2 />
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}
