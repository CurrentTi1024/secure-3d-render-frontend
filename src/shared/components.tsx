import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import type { Asset, Task } from "./types";
import { assetPath, orthographicViews } from "./workshop-flow";
export function Pager({
  page,
  total,
  turn,
}: {
  page: number;
  total: number;
  turn: (p: number) => void;
}) {
  const last = Math.max(1, Math.ceil(total / 9));
  return (
    <div className="paging">
      <span>共 {total} 项</span>
      <button disabled={page <= 1} onClick={() => turn(page - 1)}>
        上一页
      </button>
      <span aria-live="polite">
        {page} / {last}
      </span>
      <button disabled={page >= last} onClick={() => turn(page + 1)}>
        下一页
      </button>
    </div>
  );
}

export function Modal({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: React.ReactNode;
}) {
  const element = useRef<HTMLDialogElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const previous = document.activeElement;
    const dialog = element.current;
    dialog?.showModal();
    closeButton.current?.focus();
    return () => {
      dialog?.close();
      if (previous instanceof HTMLElement && previous.isConnected)
        previous.focus();
    };
  }, []);
  return (
    <dialog
      ref={element}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === element.current) close();
      }}
    >
      <div className="detail">
        <div className="line">
          <h2>{title}</h2>
          <button ref={closeButton} aria-label="关闭预览" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

export function Preview({
  item,
  close,
  children,
}: {
  item: Asset | Task;
  close: () => void;
  children?: React.ReactNode;
}) {
  const task = "status" in item;
  const [view, select] = useState<string>(task ? "front" : "iso");
  const [failed, setFailed] = useState(false);
  const src = task
    ? "/api/jobs/" + assetPath(item.id) + "/preview/" + view
    : "/api/preview/" + assetPath(item.id) + "/iso";
  return (
    <Modal title={item.name} close={close}>
      {task && (
        <div className="preview-views" role="group" aria-label="六向预览">
          {orthographicViews.map(([id, label]) => (
            <button
              type="button"
              key={id}
              aria-pressed={id === view}
              onClick={() => {
                if (id !== view) {
                  setFailed(false);
                  select(id);
                }
              }}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      <div className="preview-surface">
        {failed ? (
          <p role="status">
            此视角的图片暂不可用。
            {task ? "请选择其他视角，或关闭后重试。" : "关闭后可重试。"}
          </p>
        ) : (
          <img
            key={src}
            alt={
              item.name +
              (task
                ? " · " + orthographicViews.find(([id]) => id === view)?.[1]
                : "")
            }
            src={src}
            onError={() => setFailed(true)}
          />
        )}
      </div>
      {!task && (
        <p>
          {item.dimensions.join(" × ")} mm ·{" "}
          {item.locked ? "尺寸锁定" : "可校准"}
        </p>
      )}
      <div className="dialog-actions">{children}</div>
    </Modal>
  );
}
