import { MediaEnlarge } from "../../shared/MediaEnlarge";
import { RobotLoading } from "../../shared/RobotRunner";
import { useWorkshopMedia } from "../../shared/workshop-media";
import { useLayoutEffect, useRef, useState } from "react";
import { Plus, X } from "lucide-react";
import { t } from "../../i18n/locale";
import type { Asset } from "../../shared/types";
import { assetPath, orthographicViews } from "../../shared/workshop-flow";
import "../../styles/studio-catalog-preview.css";

const views = [["iso", "等角視圖"], ...orthographicViews] as const;
type View = (typeof views)[number][0];
export type PreviewState = {
  id: string;
  name: string;
  asset?: Asset;
  error?: string;
};

export function StudioCatalogPreview({
  state,
  anchor,
  close,
  disabled,
  add,
  retry,
}: {
  state: PreviewState;
  anchor?: HTMLElement;
  close: () => void;
  disabled: boolean;
  add: (asset: Asset) => void;
  retry: () => void;
}) {
  const card = useRef<HTMLElement>(null);
  const [view, select] = useState<View>("iso");
  useLayoutEffect(() => {
    const panel = card.current;
    const canvas = panel?.parentElement;
    if (!panel || !canvas) return;
    const tree = anchor?.closest(".tree");
    let queued = 0;
    function refresh() {
      queued = 0;
      if (!panel || !canvas) return;
      const gap = 8;
      const maxTop = canvas.clientHeight - panel.offsetHeight - gap;
      const rowTop = anchor?.isConnected
        ? anchor.getBoundingClientRect().top -
          canvas.getBoundingClientRect().top
        : gap;
      panel.style.setProperty(
        "--studio-preview-top",
        Math.max(gap, Math.min(maxTop, rowTop)) + "px",
      );
    }
    function schedule() {
      if (!queued) queued = requestAnimationFrame(refresh);
    }
    const observer = new ResizeObserver(schedule);
    observer.observe(panel);
    observer.observe(canvas);
    if (tree) {
      observer.observe(tree);
      tree
        .querySelectorAll("details")
        .forEach((group) => observer.observe(group));
      tree.addEventListener("scroll", schedule, { passive: true });
      tree.addEventListener("toggle", schedule, true);
    }
    if (anchor) observer.observe(anchor);
    refresh();
    return () => {
      observer.disconnect();
      if (queued) cancelAnimationFrame(queued);
      tree?.removeEventListener("scroll", schedule);
      tree?.removeEventListener("toggle", schedule, true);
    };
  }, [anchor]);
  const [failed, fail] = useState(false);
  const [attempt, retryImage] = useState(0);
  const asset = state.asset;
  const label = views.find(([id]) => id === view)?.[1] ?? "預覽";
  const media = useWorkshopMedia();
  const src = asset
    ? media(
        "/api/preview/" +
          assetPath(asset.id) +
          "/" +
          view +
          "?v=" +
          asset.version +
          (attempt ? "&retry=" + attempt : ""),
      )
    : undefined;
  return (
    <section
      ref={card}
      id="studio-catalog-preview"
      className="studio-catalog-preview"
      aria-label={t("預覽")}
      aria-busy={!asset && !state.error}
    >
      <div className="studio-catalog-preview-heading">
        <h4 className="studio-catalog-preview-title">{state.name}</h4>
        <button
          type="button"
          className="studio-catalog-close"
          aria-label={t("關閉預覽")}
          onClick={close}
        >
          <X aria-hidden="true" />
        </button>
      </div>
      {state.error ? (
        <>
          <p role="alert">{state.error}</p>
          <button type="button" onClick={retry}>
            {t("重試")}
          </button>
        </>
      ) : !asset ? (
        <RobotLoading label={t("正在讀取模型…")} />
      ) : (
        <>
          <p className="studio-catalog-preview-size">
            {asset.dimensions.map((d) => +d.toFixed(2)).join(" × ")} mm
            {asset.locked && " " + t("· 尺寸鎖定")}
          </p>
          <div className="studio-catalog-preview-image media-inspectable">
            {failed ? (
              <button
                type="button"
                onClick={() => {
                  fail(false);
                  retryImage((n) => n + 1);
                }}
              >
                {t("此視角暫不可用 · 重試")}
              </button>
            ) : (
              <>
                <img
                  key={src}
                  src={src}
                  draggable={false}
                  alt={state.name + " · " + t(label)}
                  onError={() => fail(true)}
                />
                {src && (
                  <MediaEnlarge
                    src={src}
                    label={state.name + " · " + t(label)}
                  />
                )}
              </>
            )}
          </div>
          <div
            className="studio-catalog-preview-views"
            role="group"
            aria-label={t("切換視角")}
          >
            {views.map(([id, name]) => (
              <button
                type="button"
                key={id}
                aria-pressed={id === view}
                onClick={() => {
                  if (id === view) return;
                  fail(false);
                  select(id);
                }}
              >
                {t(name)}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="primary studio-catalog-add"
            disabled={disabled}
            onClick={() => add(asset)}
          >
            <Plus aria-hidden="true" />
            {t("加入組裝")}
          </button>
        </>
      )}
    </section>
  );
}
