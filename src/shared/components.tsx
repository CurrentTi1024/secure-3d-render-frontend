import { useWorkshopMedia } from "./workshop-media";
import { locale, t } from "../i18n/locale";
import { useEffect, useRef } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { pageSizes, type Asset, type Task, type PageSize } from "./types";
import { pageSizeLabel } from "./pager-labels";
import { assetPath } from "./workshop-flow";
import { SixViewGallery } from "./SixViewGallery";
import { GuidedButton } from "./GuidedButton";
export function Pager({
  page,
  total,
  turn,
  pageSize = 9,
  onPageSize,
}: {
  page: number;
  total: number;
  turn: (p: number) => void;
  pageSize?: PageSize;
  onPageSize?: (size: PageSize) => void;
}) {
  const last = Math.max(1, Math.ceil(total / pageSize));
  return (
    <div className="paging">
      <span>
        {total
          ? t("第 {0}–{1} 項，共 {2} 項", [
              (page - 1) * pageSize + 1,
              Math.min(total, page * pageSize),
              total,
            ])
          : t("共 0 項")}
      </span>
      <nav className="paging-controls" aria-label={t("分頁")}>
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => turn(page - 1)}
        >
          <ChevronLeft aria-hidden="true" />
          {t("上一頁")}
        </button>
        <span aria-live="polite">
          {page} / {last}
        </span>
        <button
          type="button"
          disabled={page >= last}
          onClick={() => turn(page + 1)}
        >
          {t("下一頁")}
          <ChevronRight aria-hidden="true" />
        </button>
        {onPageSize && (
          <label className="paging-size">
            <span>{pageSizeLabel()}</span>
            <select
              value={pageSize}
              onChange={(event) => {
                const size = pageSizes.find(
                  (option) => String(option) === event.currentTarget.value,
                );
                if (size) onPageSize(size);
              }}
            >
              {pageSizes.map((size) => (
                <option key={size} value={size}>
                  {new Intl.NumberFormat(locale).format(size)}
                </option>
              ))}
            </select>
          </label>
        )}
      </nav>
    </div>
  );
}

export function Modal({
  title,
  close,
  children,
  className,
  closeDisabled = false,
  closeDisabledReason,
  initialFocus,
}: {
  title: string;
  close: () => void;
  children: React.ReactNode;
  className?: string;
  closeDisabled?: boolean;
  closeDisabledReason?: string;
  initialFocus?: "cancel";
}) {
  const element = useRef<HTMLDialogElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const previous = document.activeElement;
    const dialog = element.current;
    dialog?.showModal();
    if (initialFocus === "cancel")
      dialog?.querySelector<HTMLButtonElement>("[data-modal-cancel]")?.focus();
    else closeButton.current?.focus();
    return () => {
      dialog?.close();
      if (previous instanceof HTMLElement && previous.isConnected)
        previous.focus();
    };
  }, []);
  return (
    <dialog
      ref={element}
      className={className}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        if (!closeDisabled) close();
      }}
      onClick={(e) => {
        if (!closeDisabled && e.target === element.current) close();
      }}
    >
      <div className="detail">
        <div className="line modal-heading">
          <h2>{title}</h2>
          <GuidedButton
            type="button"
            className="modal-close"
            disabled={closeDisabled}
            reason={closeDisabledReason}
            ref={closeButton}
            aria-label={t(
              className?.includes("asset-six-modal") ? "關閉預覽" : "關閉",
            )}
            onClick={close}
          >
            <X />
          </GuidedButton>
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
  const id = assetPath(item.id);
  const media = useWorkshopMedia();
  const image = (view: string) =>
    media(
      task
        ? "/api/jobs/" + id + "/preview/" + view
        : "/api/preview/" + id + "/" + view + "?v=" + item.version,
    );

  return (
    <Modal title={item.name} close={close} className="asset-six-modal">
      <SixViewGallery
        name={item.name}
        source={image}
        availableViews={item.availableViews}
      />
      {(!task || children) && (
        <footer className="asset-preview-footer">
          {!task && (
            <p>
              {item.dimensions.map((v) => +v.toFixed(2)).join(" × ")} mm
              {!item.editable &&
                (item.locked ? " " + t("· 尺寸鎖定") : " " + t("· 可校正"))}
            </p>
          )}
          {children && <div className="dialog-actions">{children}</div>}
        </footer>
      )}
    </Modal>
  );
}
