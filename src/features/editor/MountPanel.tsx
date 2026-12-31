import { useState } from "react";
import { Link2, Unlink2 } from "lucide-react";
import { t } from "../../i18n/locale";
import { AxisInputs } from "./AxisInputs";
import {
  chooseTarget,
  recommended,
  validDraft,
  zeroPose,
  type MountDraft,
  type MountPoint,
  type MountTarget,
} from "./mount-model";
import "./mount-panel.css";
const pointLabel = (p: MountPoint) =>
  t(
    p.kind === "left_flange"
      ? "左側末端法蘭"
      : p.kind === "right_flange"
        ? "右側末端法蘭"
        : "末端法蘭",
  );
export function MountPanel({
  targets,
  current,
  draft,
  start,
  update,
  cancel,
  confirm,
  detach,
  blocked,
  ready,
  loading,
  failed,
  retry,
  canDetach,
  detachReason,
  occupied,
}: {
  targets: MountTarget[];
  current?: { parentId: string; linkId: string; name: string };
  draft?: MountDraft;
  start: () => void;
  update: (next: MountDraft) => void;
  cancel: () => void;
  confirm: () => void;
  detach: () => void;
  blocked: boolean;
  ready: boolean;
  loading: boolean;
  failed: boolean;
  retry: () => void;
  canDetach: boolean;
  detachReason?: string;
  occupied?: boolean;
}) {
  const target = targets.find((v) => v.id === draft?.parentId);
  const points = recommended(target);
  const [other, setOther] = useState(false);
  const custom =
    !!draft?.linkId && !points.some((v) => v.linkId === draft.linkId);
  const chosen = points.find((v) => v.linkId === draft?.linkId);
  const mountedPoint = recommended(
    targets.find((v) => v.id === current?.parentId),
  ).find((v) => v.linkId === current?.linkId);
  const blockedReason = blocked ? t("請等待模型預覽完成") : undefined;
  const confirmReason =
    blockedReason ??
    (!draft?.parentId
      ? t("請先選擇模型")
      : !validDraft(draft, targets)
        ? t("請選擇安裝位置")
        : failed
          ? t("預覽失敗，請重試。")
          : !ready
            ? t("正在預覽安裝效果…")
            : undefined);
  if (!targets.length && !current) return null;
  return (
    <section
      className="mount-panel"
      aria-label={t("安裝")}
      data-preview={!!draft}
    >
      <div className="mount-heading">
        <h4>{t("安裝")}</h4>
        <span
          data-testid="mount-status"
          className={current && !draft ? "mounted" : ""}
        >
          {t(draft ? "安裝預覽" : current ? "已安裝" : "未安裝")}
        </span>
      </div>
      {!draft &&
        (current ? (
          <>
            <div className="mount-summary">
              <Link2 aria-hidden="true" size={16} />
              <strong>
                {current.name} ·{" "}
                {mountedPoint ? pointLabel(mountedPoint) : current.linkId}
              </strong>
            </div>
            <div className="mount-actions">
              <button
                type="button"
                data-testid="mount-change"
                disabled={blocked || !targets.length}
                title={
                  blockedReason ??
                  (!targets.length ? t("沒有可用的安裝目標") : undefined)
                }
                onClick={() => {
                  setOther(false);
                  start();
                }}
              >
                {t("變更安裝")}
              </button>
              <button
                type="button"
                data-testid="mount-detach"
                disabled={blocked || !canDetach}
                title={
                  blockedReason ??
                  (!canDetach
                    ? detachReason || t("請等待模型預覽完成")
                    : undefined)
                }
                onClick={detach}
              >
                <Unlink2 size={15} />
                {t("解除安裝")}
              </button>
            </div>
            {(blockedReason || !canDetach) && (
              <small role="status">
                {blockedReason ?? detachReason ?? t("請等待模型預覽完成")}
              </small>
            )}
          </>
        ) : (
          <button
            className="mount-start"
            type="button"
            data-testid="mount-start"
            disabled={blocked}
            title={blockedReason}
            onClick={() => {
              setOther(false);
              start();
            }}
          >
            <Link2 size={16} />
            {t("安裝到模型")}
          </button>
        ))}
      {!draft && !current && blockedReason && (
        <small role="status">{blockedReason}</small>
      )}
      {draft && (
        <>
          <label className="mount-field">
            <span>{t("安裝到")}</span>
            {targets.length === 1 ? (
              <strong data-testid="mount-target">{targets[0].name}</strong>
            ) : (
              <select
                data-testid="mount-target"
                value={draft.parentId}
                onChange={(e) => {
                  setOther(false);
                  update(
                    chooseTarget(
                      draft,
                      targets.find((v) => v.id === e.target.value),
                    ),
                  );
                }}
              >
                <option value="">{t("選擇模型")}</option>
                {targets.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
              </select>
            )}
          </label>
          {target && (
            <>
              <label className="mount-field">
                <span>{t("安裝位置")}</span>
                {points.length === 1 && !!chosen ? (
                  <strong data-testid="mount-point">
                    {pointLabel(points[0])}
                  </strong>
                ) : points.length ? (
                  <select
                    data-testid="mount-point"
                    value={chosen?.linkId ?? ""}
                    onChange={(e) => {
                      setOther(false);
                      update({
                        ...draft,
                        ...zeroPose(),
                        linkId: e.target.value,
                      });
                    }}
                  >
                    <option value="">{t("選擇安裝位置")}</option>
                    {points.map((p) => (
                      <option key={p.linkId} value={p.linkId}>
                        {pointLabel(p)}
                      </option>
                    ))}
                  </select>
                ) : (
                  <small data-testid="mount-point">{t("請選擇安裝位置")}</small>
                )}
              </label>
              <details
                open={other || custom || !points.length}
                onToggle={(e) => setOther(e.currentTarget.open)}
                data-testid="mount-other"
              >
                <summary>{t("其他安裝位置")}</summary>
                <select
                  aria-label={t("其他安裝位置")}
                  data-testid="mount-custom-point"
                  value={draft.linkId}
                  onChange={(e) =>
                    update({ ...draft, ...zeroPose(), linkId: e.target.value })
                  }
                >
                  <option value="">{t("選擇連桿")}</option>
                  {target.locations.map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
              </details>
            </>
          )}
          {validDraft(draft, targets) && (
            <>
              <details>
                <summary>{t("位置與角度微調")}</summary>
                <AxisInputs
                  title={t("位置 · mm")}
                  values={draft.positionMm}
                  change={(v) =>
                    update({
                      ...draft,
                      positionMm: v as MountDraft["positionMm"],
                    })
                  }
                />
                <AxisInputs
                  title={t("旋轉 · °")}
                  values={draft.rotationDeg}
                  change={(v) =>
                    update({
                      ...draft,
                      rotationDeg: v as MountDraft["rotationDeg"],
                    })
                  }
                />
              </details>
              {occupied && (
                <small role="status">
                  {t("此位置已有其他物件，請確認安裝效果。")}
                </small>
              )}
              <small role="status">
                {t(
                  failed
                    ? "預覽失敗，請重試。"
                    : loading || !ready
                      ? "正在預覽安裝效果…"
                      : "確認畫布中的安裝效果。",
                )}
              </small>
              {failed && (
                <button type="button" onClick={retry}>
                  {t("重試")}
                </button>
              )}
            </>
          )}
          {(!draft.parentId || !draft.linkId) && (
            <small role="status">{confirmReason}</small>
          )}
          <div className="mount-actions">
            <button type="button" data-testid="mount-cancel" onClick={cancel}>
              {t("取消")}
            </button>
            <button
              type="button"
              className="primary"
              title={confirmReason}
              data-testid="mount-confirm"
              disabled={!ready || !validDraft(draft, targets) || blocked}
              onClick={confirm}
            >
              {t("確認安裝")}
            </button>
          </div>
        </>
      )}
    </section>
  );
}
