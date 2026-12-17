import {
  Box,
  Camera,
  CircuitBoard,
  FolderOpen,
  Layers3,
  Plus,
  ScanLine,
  Trash2,
  Type,
  Upload,
} from "lucide-react";
import type { ReactNode } from "react";
import type { Asset } from "../../shared/types";

export type ToolIntent = "arm" | "tool";
export type PreparedModel = { key: string; asset: Asset };
type Props = {
  entries: PreparedModel[];
  waiting: number;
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
      <h1>搭建你的 3D 工作站</h1>
      <ol className="workbench-steps" aria-label="推荐流程">
        <Step
          index="01"
          title="先建立现场"
          summary="从照片或视频还原现场，也可直接导入已有模型。"
        >
          <button className="primary" onClick={p.onImage}>
            <Camera />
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
            <button onClick={() => p.onLibrary("arm")}>
              <CircuitBoard />
              Robot Library
            </button>
            <button onClick={() => p.onText("arm")}>
              <Type />
              Text to CAD
            </button>
          </div>
          <div
            className="workbench-tool-group"
            role="group"
            aria-label="夹爪／治具工具"
          >
            <small aria-hidden="true">夹爪／治具</small>
            <button onClick={() => p.onLibrary("tool")}>
              <CircuitBoard />
              Robot Library
            </button>
            <button onClick={() => p.onText("tool")}>
              <Type />
              Text to CAD
            </button>
          </div>
        </Step>
        <Step
          index="03"
          title="放进同一个场景"
          summary="摆放模型，调整关节与安装关系，保存组装。"
        >
          <button disabled={p.busy} onClick={p.onAssembly}>
            <ScanLine />
            3D 编辑器
            {p.entries.length > 0 && (
              <span className="tool-count">{p.entries.length}</span>
            )}
          </button>
          <button onClick={p.onHistory}>
            <FolderOpen />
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
      {p.waiting > 0 && (
        <button className="waiting-review" onClick={p.onTasks}>
          <Plus />
          查看待确认任务
        </button>
      )}
    </>
  );
}
