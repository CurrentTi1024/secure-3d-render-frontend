import { X } from "lucide-react";
import { useEffect, useRef } from "react";
import type { Asset, Task } from "./types";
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
      {page} / {last}
      <button disabled={page >= last} onClick={() => turn(page + 1)}>
        下一页
      </button>
    </div>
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
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="detail">
        <div className="line">
          <h2>{item.name}</h2>
          <button aria-label="关闭预览" onClick={close}>
            <X />
          </button>
        </div>
        <img
          alt={item.name}
          src={
            "status" in item
              ? "/api/jobs/" + item.id + "/preview"
              : "/api/preview/" + item.id + "/iso"
          }
        />
        {"dimensions" in item && (
          <p>
            {item.dimensions.join(" × ")} mm ·{" "}
            {item.locked ? "尺寸锁定" : "可校准"}
          </p>
        )}
        <div className="line">
          <button onClick={close}>关闭</button>
          {children}
        </div>
      </div>
    </dialog>
  );
}
