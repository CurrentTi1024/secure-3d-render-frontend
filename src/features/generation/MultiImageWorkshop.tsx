import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowUp,
  ArrowDown,
  ChevronLeft,
  ChevronRight,
  Upload,
  X,
  Check,
  CirclePlus,
  Send,
} from "lucide-react";
import { t } from "../../i18n/locale";
import { multiPhotoCopy as copy } from "../../i18n/multi-image";
import { randomRequestId } from "../../shared/browser-crypto";
import {
  QueueRequestError,
  isTerminalUploadFailure,
} from "../../shared/stage-http";
import { issueCopy } from "../../shared/issue-copy";
import { RobotLoading } from "../../shared/RobotRunner";
import { ModelNameField } from "../../shared/ModelNameField";
import {
  imageSegment,
  createMultiImageJob,
  nameSuffix,
  type ImageSelection,
  type Point,
} from "./media";
import {
  multiImageIssue,
  multiPixelLimit,
  type MultiImageLimits,
} from "./multi-image";
import { MediaModeChooser, type MediaMode } from "./MediaModeChooser";
import { mediaModeCopy as modeCopy } from "../../i18n/media-modes";
import { MaskPreview } from "./MaskPreview";
import "./multi-image.css";

type Dimensions = { width: number; height: number };
export type InitialPhoto = {
  file: File;
  dimensions?: Dimensions;
  points: Point[];
  mask?: ImageSelection;
};
type Photo = InitialPhoto & {
  id: string;
  url: string;
  version: number;
  decoded: boolean;
  confirmed: boolean;
  requestId?: string;
  issue?: string;
};
type Props = {
  initial: readonly File[];
  previous?: InitialPhoto;
  initialName: string;
  limits: MultiImageLimits;
  teamId?: string;
  expectedTeamId?: string;
  onSubmitted: () => void;
  onModeSelect: (mode: MediaMode) => void;
  onBusy?: (busy: boolean) => void;
};
const makePhoto = (file: File, previous?: InitialPhoto): Photo => ({
  file,
  id: randomRequestId(),
  url: URL.createObjectURL(file),
  version: 0,
  dimensions: previous?.dimensions,
  points: previous?.points ?? [],
  mask: previous?.mask,
  decoded: false,
  confirmed: false,
});
function messageFor(error: unknown) {
  if (
    error instanceof QueueRequestError &&
    error.message === "Duplicate photo content."
  )
    return copy("duplicate");
  return error instanceof QueueRequestError
    ? issueCopy(error)
    : error instanceof Error
      ? error.message
      : t("操作失敗，請重試。");
}
function invalidMessage(result: ReturnType<typeof multiImageIssue>) {
  return result === "type" ? copy("type") : copy("limit");
}

export function MultiImageWorkshop({
  initial,
  previous,
  initialName,
  limits,
  teamId,
  expectedTeamId,
  onSubmitted,
  onModeSelect,
  onBusy,
}: Props) {
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [selected, select] = useState("");
  const rail = useRef<HTMLUListElement>(null);
  const [scrollEdges, setScrollEdges] = useState({ left: false, right: false });
  const [pendingRemove, setPendingRemove] = useState<string>();
  const updateScrollEdges = useCallback(() => {
    const el = rail.current;
    if (!el) return;
    const bounds = el.getBoundingClientRect();
    const children = [...el.children];
    setScrollEdges({
      left: children.some(
        (child) => child.getBoundingClientRect().left < bounds.left + 3,
      ),
      right: children.some(
        (child) => child.getBoundingClientRect().right > bounds.right - 3,
      ),
    });
  }, []);
  useEffect(() => {
    const el = rail.current;
    if (!el) return;
    const observer = new ResizeObserver(updateScrollEdges);
    observer.observe(el);
    updateScrollEdges();
    return () => observer.disconnect();
  }, [photos.length, updateScrollEdges]);
  useEffect(() => {
    const el = rail.current;
    const child = el?.querySelector('[aria-pressed="true"]');
    if (!el || !child) return;
    const bounds = el.getBoundingClientRect(),
      selectedBounds = child.getBoundingClientRect();
    if (selectedBounds.left < bounds.left)
      el.scrollBy({
        left: selectedBounds.left - bounds.left - 8,
        behavior: "smooth",
      });
    else if (selectedBounds.right > bounds.right)
      el.scrollBy({
        left: selectedBounds.right - bounds.right + 8,
        behavior: "smooth",
      });
  }, [selected]);
  function scrollPhotos(direction: number) {
    const el = rail.current;
    if (el)
      el.scrollBy({
        left: direction * Math.max(100, el.clientWidth * 0.75),
        behavior: "smooth",
      });
  }
  const [name, setName] = useState(initialName);
  const [nameIssue, setNameIssue] = useState("");
  const [issue, setIssue] = useState("");
  const [positive, setPositive] = useState(true);
  const [busy, setBusy] = useState<"segment" | "submit">();
  const upload = useRef<HTMLInputElement>(null),
    replace = useRef<HTMLInputElement>(null),
    nameInput = useRef<HTMLInputElement>(null);
  const currentRequest = useRef<AbortController>();
  const live = useRef(true);
  const urls = useRef(new Set<string>());
  const busyCallback = useRef(onBusy);
  busyCallback.current = onBusy;
  const submitAttempt = useRef<{ signature: string; id: string }>();
  useEffect(() => {
    live.current = true;
    const starting = initial.map((file) =>
      makePhoto(file, previous?.file === file ? previous : undefined),
    );
    starting.forEach((photo) => urls.current.add(photo.url));
    setPhotos(starting);
    select(starting[0]?.id ?? "");
    return () => {
      live.current = false;
      currentRequest.current?.abort();
      urls.current.forEach((url) => URL.revokeObjectURL(url));
      urls.current.clear();
      busyCallback.current?.(false);
    };
  }, []);
  useEffect(() => {
    if (!busy) return;
    const guard = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [busy]);
  useEffect(() => {
    if (nameIssue && !busy) nameInput.current?.focus();
  }, [busy, nameIssue]);

  const active = photos.find((photo) => photo.id === selected);
  const index = photos.findIndex((photo) => photo.id === selected);
  const complete = photos.filter(
    (photo) => photo.confirmed && photo.mask,
  ).length;
  const mediaProblem = multiImageIssue(
    photos.map((photo) => photo.file),
    limits,
  );
  const boundsOk =
    !mediaProblem &&
    multiPixelLimit(
      photos.map((photo) => photo.dimensions ?? { width: 0, height: 0 }),
    );
  const ready = photos.length >= 2 && complete === photos.length && boundsOk;
  function update(id: string, fn: (photo: Photo) => Photo) {
    setPhotos((current) =>
      current.map((photo) => (photo.id === id ? fn(photo) : photo)),
    );
  }
  const onMaskReady = useCallback(
    (decoded: boolean) => {
      setPhotos((current) =>
        current.map((photo) =>
          photo.id === selected && photo.decoded !== decoded
            ? { ...photo, decoded }
            : photo,
        ),
      );
    },
    [selected],
  );
  function revoke(photo: Photo) {
    URL.revokeObjectURL(photo.url);
    urls.current.delete(photo.url);
  }
  function register(file: File) {
    const photo = makePhoto(file);
    urls.current.add(photo.url);
    return photo;
  }
  function add(files: File[]) {
    if (!files.length || currentRequest.current) return;
    const error = multiImageIssue(
      [...photos.map((photo) => photo.file), ...files],
      limits,
      true,
    );
    if (error) {
      setIssue(invalidMessage(error));
      return;
    }
    const additions = files.map(register);
    setPhotos((current) => [...current, ...additions]);
    if (!active) select(additions[0].id);
    setIssue("");
  }
  function replaceActive(file: File) {
    if (!active || currentRequest.current) return;
    const error = multiImageIssue(
      photos.map((photo) => (photo.id === active.id ? file : photo.file)),
      limits,
      true,
    );
    if (error) {
      setIssue(invalidMessage(error));
      return;
    }
    const replacement = register(file);
    revoke(active);
    setPhotos((current) =>
      current.map((photo) => (photo.id === active.id ? replacement : photo)),
    );
    select(replacement.id);
    setIssue("");
  }
  function removePhoto(id: string) {
    if (currentRequest.current) return;
    const photo = photos.find((p) => p.id === id);
    if (!photo) return;
    const idx = photos.indexOf(photo);
    const next = photos.filter((p) => p.id !== id);
    revoke(photo);
    setPhotos(next);
    if (selected === id) select(next[Math.min(idx, next.length - 1)]?.id ?? "");
    setPendingRemove(undefined);
    setIssue("");
  }
  function requestRemove(photo: Photo) {
    if (currentRequest.current) return;
    if (photo.points.length || photo.mask || photo.confirmed)
      setPendingRemove(photo.id);
    else removePhoto(photo.id);
  }
  function move(offset: number) {
    if (!active || currentRequest.current) return;
    const next = [...photos],
      target = index + offset;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    setPhotos(next);
    setIssue("");
  }
  function mark(x: number, y: number) {
    if (!active || busy || !active.dimensions || active.points.length >= 64)
      return;
    update(active.id, (photo) => ({
      ...photo,
      points: [
        ...photo.points,
        {
          x: Math.max(0, Math.min(1, x)),
          y: Math.max(0, Math.min(1, y)),
          positive,
        },
      ],
      version: photo.version + 1,
      requestId: undefined,
      mask: undefined,
      confirmed: false,
      decoded: false,
      issue: undefined,
    }));
    setIssue("");
  }
  function clearMarks() {
    if (!active || busy) return;
    update(active.id, (photo) => ({
      ...photo,
      points: [],
      version: photo.version + 1,
      requestId: undefined,
      mask: undefined,
      confirmed: false,
      decoded: false,
      issue: undefined,
    }));
  }
  async function run(
    kind: "segment" | "submit",
    action: (signal: AbortSignal) => Promise<void>,
  ) {
    if (currentRequest.current) return;
    const controller = new AbortController();
    currentRequest.current = controller;
    setBusy(kind);
    setIssue("");
    onBusy?.(true);
    try {
      await action(controller.signal);
    } catch (error) {
      if (!controller.signal.aborted && live.current) {
        if (kind === "submit" && isTerminalUploadFailure(error))
          submitAttempt.current = undefined;
        if (
          error instanceof QueueRequestError &&
          error.code === 409 &&
          error.message ===
            "This model name is already in use in the workspace."
        )
          setNameIssue(error.message);
        else if (
          error instanceof QueueRequestError &&
          error.origin === "http" &&
          error.code !== 401 &&
          error.code !== 403
        )
          setIssue(
            kind === "submit" ? copy("retrySubmit") : t("操作失敗，請重試。"),
          );
        else setIssue(messageFor(error));
      }
    } finally {
      if (currentRequest.current === controller) {
        currentRequest.current = undefined;
        if (live.current) {
          setBusy(undefined);
          onBusy?.(false);
        }
      }
    }
  }
  function segment() {
    if (
      !active?.dimensions ||
      !!multiImageIssue([active.file], limits, true) ||
      !multiPixelLimit([active.dimensions]) ||
      !active.points.some((point) => point.positive)
    )
      return;
    const target = active;
    const requestId = target.requestId ?? randomRequestId();
    update(target.id, (photo) => ({
      ...photo,
      requestId,
      mask: undefined,
      decoded: false,
      confirmed: false,
      issue: undefined,
    }));
    void run("segment", async (signal) => {
      const mask = await imageSegment(
        target.file,
        target.points,
        requestId,
        signal,
        true,
      );
      if (signal.aborted || !live.current) return;
      if (
        mask.width !== target.dimensions!.width ||
        mask.height !== target.dimensions!.height
      )
        throw Error(t("圖片方向或尺寸不符，請重新選擇素材。"));
      update(target.id, (photo) =>
        photo.version === target.version && photo.file === target.file
          ? {
              ...photo,
              mask,
              version: photo.version + 1,
              decoded: false,
              confirmed: false,
            }
          : photo,
      );
    });
  }
  function confirm() {
    if (!active?.mask || !active.decoded || busy) return;
    update(active.id, (photo) => ({ ...photo, confirmed: true }));
    const next =
      photos.slice(index + 1).find((photo) => !photo.confirmed) ??
      photos.slice(0, index).find((photo) => !photo.confirmed);
    if (next) select(next.id);
  }
  function submit() {
    if (!ready || currentRequest.current) return;
    let normalized: string;
    try {
      normalized = nameSuffix(name);
    } catch {
      setNameIssue(t("請填寫模型名稱。"));
      nameInput.current?.focus();
      return;
    }
    setNameIssue("");
    // Each membership/order/annotation mutation changes a photo ID or version.
    const signature = JSON.stringify([
      normalized,
      photos.map((photo) => [photo.id, photo.version]),
    ]);
    if (submitAttempt.current?.signature !== signature)
      submitAttempt.current = { signature, id: randomRequestId() };
    const requestId = submitAttempt.current.id;
    const frozen = photos.map((photo) => ({
      file: photo.file,
      mask: photo.mask!,
    }));
    void run("submit", async (signal) => {
      const result = await createMultiImageJob(
        frozen,
        normalized,
        requestId,
        limits,
        teamId,
        signal,
        expectedTeamId,
      );
      if (result.phase === "upload_failed" || result.phase === "uploading")
        throw Error(t("尚未確認上傳，請重試同一筆送出。"));
      if (!signal.aborted && live.current) onSubmitted();
    });
  }
  return (
    <div className="generation-page multi-image-page">
      <div className="workshop-page-head multi-image-heading">
        <div>
          <h1>{copy("title")}</h1>
          <p>{copy("description")}</p>
        </div>
      </div>
      <MediaModeChooser
        mode="multi"
        multiEnabled
        hasDraft={photos.length > 0 || !!name.trim()}
        disabled={!!busy}
        onSelect={onModeSelect}
      />
      <div className="multi-image-toolbar">
        <div>
          <strong aria-live="polite" data-testid="multi-photo-progress">
            {copy("count", [complete, photos.length])}
          </strong>
          <span>
            {copy("bounds", [
              limits.maxBytes / 1_000_000,
              limits.maxImages,
              limits.maxImageBytes / 1_000_000,
            ])}
          </span>
        </div>
        <div className="generation-controls">
          {busy === "segment" && (
            <button
              type="button"
              onClick={() => currentRequest.current?.abort()}
            >
              {t("取消")}
            </button>
          )}
        </div>
      </div>
      <input
        hidden
        type="file"
        multiple
        accept="image/png,image/jpeg,.png,.jpg,.jpeg"
        ref={upload}
        data-testid="multi-photo-add"
        aria-label={copy("add")}
        onChange={(event) => {
          add(Array.from(event.currentTarget.files ?? []));
          event.currentTarget.value = "";
        }}
      />
      <input
        hidden
        type="file"
        accept="image/png,image/jpeg,.png,.jpg,.jpeg"
        ref={replace}
        data-testid="multi-photo-replace"
        aria-label={copy("replace")}
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (file) replaceActive(file);
        }}
      />
      {photos.length > 0 && (
        <div className="multi-photo-carousel">
          <button
            type="button"
            className="multi-photo-scroll left"
            data-testid="multi-photo-scroll-left"
            disabled={!scrollEdges.left || !!busy}
            aria-label={modeCopy("scrollLeft")}
            title={modeCopy("scrollLeft")}
            onClick={() => scrollPhotos(-1)}
          >
            <ChevronLeft aria-hidden="true" />
          </button>
          <ul
            ref={rail}
            data-testid="multi-photo-rail"
            onScroll={updateScrollEdges}
            className="multi-photo-rail"
            aria-label={copy("title")}
            onDragOver={(event) => {
              event.preventDefault();
              event.dataTransfer.dropEffect = "copy";
            }}
            onDrop={(event) => {
              event.preventDefault();
              add(Array.from(event.dataTransfer.files));
            }}
          >
            {photos.map((photo, i) => (
              <li key={photo.id}>
                <button
                  disabled={!!busy}
                  type="button"
                  aria-pressed={selected === photo.id}
                  data-testid="multi-photo-select"
                  aria-label={String(i + 1) + ". " + photo.file.name}
                  onClick={() => {
                    select(photo.id);
                    setIssue("");
                  }}
                >
                  <img
                    src={photo.url}
                    alt=""
                    draggable={false}
                    onLoad={(event) => {
                      const { naturalWidth: width, naturalHeight: height } =
                        event.currentTarget;
                      if (
                        width &&
                        height &&
                        (!photo.dimensions ||
                          photo.dimensions.width !== width ||
                          photo.dimensions.height !== height)
                      )
                        update(photo.id, (current) => ({
                          ...current,
                          dimensions: { width, height },
                        }));
                    }}
                    onError={() =>
                      update(photo.id, (current) => ({
                        ...current,
                        issue: t("圖片無法讀取。"),
                        dimensions: undefined,
                        confirmed: false,
                      }))
                    }
                  />
                  <div>
                    <span className="multi-photo-name" title={photo.file.name}>
                      {i + 1}. {photo.file.name}
                    </span>
                    <span
                      className={
                        photo.confirmed
                          ? "multi-photo-status complete"
                          : "multi-photo-status"
                      }
                    >
                      {photo.confirmed ? (
                        <Check size={13} aria-hidden="true" />
                      ) : null}
                      {photo.confirmed
                        ? copy("checked")
                        : modeCopy(
                            photo.mask
                              ? "reviewMask"
                              : photo.points.length
                                ? "marked"
                                : "unmarked",
                          )}
                    </span>
                  </div>
                </button>
                <button
                  type="button"
                  className="multi-photo-delete"
                  data-testid="multi-photo-delete"
                  disabled={!!busy}
                  aria-label={copy("remove") + ": " + photo.file.name}
                  title={copy("remove")}
                  onClick={(event) => {
                    event.stopPropagation();
                    requestRemove(photo);
                  }}
                >
                  <X size={15} aria-hidden="true" />
                </button>
              </li>
            ))}
            <li className="multi-photo-add-card">
              <button
                type="button"
                disabled={!!busy || photos.length >= limits.maxImages}
                onClick={() => upload.current?.click()}
                aria-label={copy("add")}
              >
                <CirclePlus aria-hidden="true" />
                {copy("add")}
              </button>
            </li>
          </ul>
          <button
            type="button"
            className="multi-photo-scroll right"
            data-testid="multi-photo-scroll-right"
            disabled={!scrollEdges.right || !!busy}
            aria-label={modeCopy("scrollRight")}
            title={modeCopy("scrollRight")}
            onClick={() => scrollPhotos(1)}
          >
            <ChevronRight aria-hidden="true" />
          </button>
        </div>
      )}
      {pendingRemove && photos.some((photo) => photo.id === pendingRemove) && (
        <div
          className="media-mode-confirm multi-photo-delete-confirm"
          role="alert"
        >
          <span>{modeCopy("removeMarked")}</span>
          <div>
            <button type="button" onClick={() => setPendingRemove(undefined)}>
              {t("取消")}
            </button>
            <button
              className="primary"
              type="button"
              data-testid="multi-photo-delete-confirm"
              onClick={() => removePhoto(pendingRemove)}
            >
              {copy("remove")}
            </button>
          </div>
        </div>
      )}
      {active && (
        <div
          className="generation-controls multi-photo-order"
          aria-label={active.file.name}
        >
          <button
            type="button"
            disabled={!!busy || index <= 0}
            onClick={() => move(-1)}
            aria-label={copy("earlier")}
            title={copy("earlier")}
          >
            <ArrowUp aria-hidden="true" />
          </button>
          <button
            type="button"
            disabled={!!busy || index === photos.length - 1}
            onClick={() => move(1)}
            aria-label={copy("later")}
            title={copy("later")}
          >
            <ArrowDown aria-hidden="true" />
          </button>
          <strong title={active.file.name}>{active.file.name}</strong>
          <button
            disabled={!!busy || !active.points.length}
            type="button"
            data-testid="multi-photo-remark"
            onClick={clearMarks}
          >
            {modeCopy("remark")}
          </button>
          <button
            disabled={!!busy}
            type="button"
            onClick={() => replace.current?.click()}
          >
            {copy("replace")}
          </button>
        </div>
      )}
      <fieldset className="generation-grid generation-media" disabled={!!busy}>
        <div className="generation-panel">
          <div className="generation-head">
            <h2>{t("1. 上傳素材，選取設備")}</h2>
          </div>
          <div
            className="generation-stage photo-stage"
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              event.preventDefault();
              add(Array.from(event.dataTransfer.files));
            }}
          >
            {active?.dimensions ? (
              <div
                className="generation-photo"
                data-testid="multi-photo-annotate"
                role="button"
                tabIndex={busy ? -1 : 0}
                aria-label={t("標註取景畫面（按 Enter 標記中心）")}
                style={
                  {
                    "--frame-aspect": String(
                      active.dimensions.width / active.dimensions.height,
                    ),
                  } as React.CSSProperties
                }
                onClick={(event) => {
                  const r = event.currentTarget.getBoundingClientRect();
                  mark(
                    (event.clientX - r.left) / r.width,
                    (event.clientY - r.top) / r.height,
                  );
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    mark(0.5, 0.5);
                  }
                }}
              >
                <img src={active.url} alt={t("待建模的取景畫面")} />
                {active.points.map((point, i) => (
                  <i
                    key={i}
                    className={point.positive ? "keep" : "exclude"}
                    style={{
                      left: point.x * 100 + "%",
                      top: point.y * 100 + "%",
                    }}
                  />
                ))}
              </div>
            ) : active ? (
              <small>{active.issue ?? t("載入中…")}</small>
            ) : (
              <div className="generation-empty">
                <button
                  className="media-drop-choose"
                  type="button"
                  data-testid="multi-photo-upload-area"
                  onClick={() => upload.current?.click()}
                >
                  <Upload aria-hidden="true" />
                  {modeCopy("uploadMulti")}
                </button>
                <strong>{modeCopy("dropPhotos")}</strong>
                <p>
                  .jpg / .jpeg / .png ·{" "}
                  {copy("bounds", [
                    limits.maxBytes / 1_000_000,
                    limits.maxImages,
                    limits.maxImageBytes / 1_000_000,
                  ])}
                </p>
              </div>
            )}
          </div>
          <p>
            {t(
              "在圖上點一下要建模的設備，醒目標示是保留范圍。選錯可以清空重來。",
            )}
          </p>
          <div className="generation-controls">
            <button
              type="button"
              aria-pressed={positive}
              onClick={() => setPositive(true)}
            >
              {t("＋ 保留")}
            </button>
            <button
              type="button"
              aria-pressed={!positive}
              onClick={() => setPositive(false)}
            >
              {t("− 排除")}
            </button>
            <button
              type="button"
              disabled={!active?.points.length}
              onClick={clearMarks}
            >
              {t("清空標記")}
            </button>
            <button
              type="button"
              className="primary generation-segment"
              disabled={
                !active?.dimensions ||
                !!multiImageIssue([active.file], limits, true) ||
                !active.points.some((point) => point.positive)
              }
              onClick={segment}
            >
              {t("分割預覽")}
            </button>
          </div>
        </div>
        <div className="generation-panel">
          <div className="generation-head generation-review-head">
            <h2>{t("2. 核對醒目標示區域")}</h2>
          </div>
          <ModelNameField
            fieldClass="generation-field"
            prefix="SINGLE-"
            suffixLimit={128}
            value={name}
            onChange={(value) => {
              setName(value);
              setNameIssue("");
            }}
            inputRef={nameInput}
            aria-invalid={!!nameIssue}
            aria-describedby={nameIssue ? "multi-name-issue" : undefined}
            placeholder={t("例如：晶圓機臺")}
          />
          {nameIssue && (
            <p role="alert" id="multi-name-issue">
              {nameIssue}
            </p>
          )}
          <h3>{t("分割預覽")}</h3>
          <div
            className="generation-stage mask-stage"
            data-has-frame={!!active?.dimensions}
            style={
              {
                "--mask-aspect": active?.dimensions
                  ? active.dimensions.width / active.dimensions.height
                  : 1,
              } as React.CSSProperties
            }
          >
            {active?.mask ? (
              <MaskPreview
                key={active.id + ":" + active.version}
                frame={active.url}
                mask={active.mask}
                onReady={onMaskReady}
              />
            ) : busy === "segment" ? (
              <RobotLoading label={t("處理中")} />
            ) : (
              <small>{t("至少加入一個保留點")}</small>
            )}
          </div>
          <button
            type="button"
            className="multi-confirm-mask"
            data-testid="multi-confirm-mask"
            disabled={!active?.mask || !active.decoded || active.confirmed}
            onClick={confirm}
          >
            <Check aria-hidden="true" />
            {copy(active?.confirmed ? "checked" : "confirm")}
          </button>
          {photos.length < 2 ? (
            <p role="status">{copy("needTwo")}</p>
          ) : mediaProblem ? (
            <p role="alert">{invalidMessage(mediaProblem)}</p>
          ) : photos.every((photo) => !!photo.dimensions) && !boundsOk ? (
            <p role="alert">{copy("pixels")}</p>
          ) : null}
          {issue && <p role="alert">{issue}</p>}
          <button
            type="button"
            className="primary generation-submit"
            disabled={!ready}
            onClick={submit}
          >
            <Send aria-hidden="true" />
            {t("確認目標並送出")}
          </button>
          {busy === "submit" && <RobotLoading compact label={t("處理中")} />}
        </div>
      </fieldset>
    </div>
  );
}
