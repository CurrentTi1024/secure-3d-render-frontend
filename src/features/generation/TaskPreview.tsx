import { Maximize2 } from "lucide-react";
import { useState } from "react";
import { Modal } from "../../shared/components";
import { assetPath, orthographicViews } from "../../shared/workshop-flow";
import type { Task } from "../../shared/types";

export function TaskPreview({ task }: { task: Task }) {
  const [progress, advance] = useState(0);
  const [failed, setFailed] = useState<string[]>([]);
  const [zoom, setZoom] = useState<(typeof orthographicViews)[number]>();
  const src = (view: string) =>
    "/api/jobs/" + assetPath(task.id) + "/preview/" + view;
  function settle(index: number, failure?: string) {
    if (failure)
      setFailed((list) => (list.includes(failure) ? list : [...list, failure]));
    advance((current) => Math.max(current, index + 1));
  }
  return (
    <section className="workspace-panel task-preview" aria-label="六向预览">
      <div className="task-preview-head">
        <h2>六向预览</h2>
        <small>点击图片放大</small>
      </div>
      <div className="task-preview-grid">
        {orthographicViews.map((view, index) => {
          const [id, label] = view;
          return (
            <button
              key={id}
              type="button"
              disabled={index >= progress || failed.includes(id)}
              aria-label={"放大" + label}
              onClick={() => setZoom(view)}
            >
              <div className="task-preview-media">
                {failed.includes(id) ? (
                  <small role="status">此视角的图片暂不可用</small>
                ) : index <= progress ? (
                  <img
                    src={src(id)}
                    alt=""
                    onLoad={() => settle(index)}
                    onError={() => settle(index, id)}
                  />
                ) : (
                  <small>等待预览</small>
                )}
              </div>
              <span>
                {label}
                <Maximize2 aria-hidden="true" />
              </span>
            </button>
          );
        })}
      </div>
      {zoom && (
        <Modal title={zoom[1] + "预览"} close={() => setZoom(undefined)}>
          <img
            className="task-preview-large"
            alt={task.name + " · " + zoom[1]}
            src={src(zoom[0])}
          />
          <div className="dialog-actions">
            <button className="primary" onClick={() => setZoom(undefined)}>
              返回六向预览
            </button>
          </div>
        </Modal>
      )}
    </section>
  );
}
