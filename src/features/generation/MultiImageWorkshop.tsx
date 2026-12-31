import { useCallback, useEffect, useRef, useState } from "react";
import {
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
  multiImageBoundsIssue,
  acceptMediaTypes,
  mediaTypesLabel,
  multiPixelLimit,
  type MultiImageLimits,
} from "./multi-image";
import { MediaModeChooser, type MediaMode } from "./MediaModeChooser";
import { mediaModeCopy as modeCopy } from "../../i18n/media-modes";
import { MediaEnlarge } from "../../shared/MediaEnlarge";
import { mediaFormatIssue } from "../../i18n/media-formats";
import { MaskPreview } from "./MaskPreview";
import { annotationCopy } from "../../i18n/annotation";
import { normalizeSupportedMedia } from "./media-file";
import { PointToolbar, type PointTool } from "./PointToolbar";
import {
  pointHistory,
  editPoints,
  undoPoints,
  redoPoints,
  erasePoint,
  type PointHistory,
} from "./point-history";
import { MAX_VIDEO_POINTS } from "./video-prompts";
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
  history: PointHistory;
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
  history: pointHistory(previous?.points),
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
function invalidMessage(
  result: ReturnType<typeof multiImageIssue>,
  limits: MultiImageLimits,
) {
  return result === "type"
    ? mediaFormatIssue(mediaTypesLabel(limits.imageFileTypes))
    : copy("limit");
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
  const [adding, setAdding] = useState(false);
  const addActive = useRef(false);
  const limitsRef = useRef(limits);
  limitsRef.current = limits;
  const [selected, select] = useState("");
  const rail = useRef<HTMLUListElement>(null);
  const [scrollEdges, setScrollEdges] = useState({ left: false, right: false });
  const [pendingRemove, setPendingRemove] = useState<string>();
  const [pendingClear, setPendingClear] = useState<string>();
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
  const [tool, setTool] = useState<PointTool>("keep");
  const [busy, setBusy] = useState<"segment" | "submit">();
  const upload = useRef<HTMLInputElement>(null),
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
    if (!busy && !photos.length) return;
    const guard = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [busy, photos.length]);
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
  async function add(files: File[]) {
    if (!files.length || currentRequest.current || addActive.current) return;
    const current = photos.map((photo) => photo.file);
    if (multiImageBoundsIssue([...current, ...files], limits, true)) {
      setIssue(copy("limit"));
      return;
    }
    addActive.current = true;
    setAdding(true);
    try {
      const canonical = await Promise.all(
        files.map((file) =>
          normalizeSupportedMedia(file, false).catch(() => undefined),
        ),
      );
      if (!live.current || currentRequest.current) return;
      if (!canonical.every((file): file is File => !!file)) {
        setIssue(
          mediaFormatIssue(mediaTypesLabel(limitsRef.current.imageFileTypes)),
        );
        return;
      }
      const error = multiImageIssue(
        [...current, ...canonical],
        limitsRef.current,
        true,
      );
      if (error) {
        setIssue(invalidMessage(error, limitsRef.current));
        return;
      }
      const additions = canonical.map(register);
      setPhotos((previous) => [...previous, ...additions]);
      if (!active) select(additions[0].id);
      setIssue("");
    } finally {
      addActive.current = false;
      if (live.current) setAdding(false);
    }
  }
  function removePhoto(id: string) {
    if (currentRequest.current || addActive.current) return;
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
    if (currentRequest.current || addActive.current) return;
    if (photo.points.length || photo.mask || photo.confirmed)
      setPendingRemove(photo.id);
    else removePhoto(photo.id);
  }
  function changeMarks(
    id: string,
    change: (history: PointHistory) => PointHistory,
  ) {
    if (busy || currentRequest.current) return;
    update(id, (photo) => {
      const history = change(photo.history);
      if (history === photo.history) return photo;
      return {
        ...photo,
        history,
        points: history.points,
        version: photo.version + 1,
        requestId: undefined,
        mask: undefined,
        confirmed: false,
        decoded: false,
        issue: undefined,
      };
    });
    setIssue("");
  }
  function mark(x: number, y: number, width: number, height: number) {
    if (!active || busy || !active.dimensions) return;
    changeMarks(active.id, (history) =>
      editPoints(
        history,
        tool === "erase"
          ? erasePoint(history.points, x, y, width, height)
          : [
              ...history.points,
              {
                x: Math.max(0, Math.min(1, x)),
                y: Math.max(0, Math.min(1, y)),
                positive: tool === "keep",
              },
            ],
      ),
    );
  }
  function clearMarks(id: string) {
    setPendingClear(undefined);
    changeMarks(id, (history) => editPoints(history, []));
  }
  async function run(
    kind: "segment" | "submit",
    action: (signal: AbortSignal) => Promise<void>,
  ) {
    if (currentRequest.current || addActive.current) return;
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
          setNameIssue(t("此名稱已存在，請輸入其他名稱。"));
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
      !active.points.some((point) => point.positive) ||
      active.points.length > MAX_VIDEO_POINTS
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
    if (!ready || currentRequest.current || addActive.current) return;
    let normalized: string;
    try {
      normalized = nameSuffix(name);
    } catch (error) {
      setNameIssue(
        error instanceof QueueRequestError
          ? issueCopy(error)
          : t("請填寫模型名稱。"),
      );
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
        disabled={!!busy || adding}
        onSelect={onModeSelect}
      />
      <div className="multi-image-toolbar">
        <div>
          <strong aria-live="polite" data-testid="multi-photo-progress">
            {copy("count", [complete, photos.length])}
          </strong>
          <span>
            {mediaTypesLabel(limits.imageFileTypes)} ·{" "}
            {copy("bounds", [
              Math.floor(limits.maxBytes / 100_000) / 10,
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
        accept={acceptMediaTypes(limits.imageFileTypes)}
        ref={upload}
        data-testid="multi-photo-add"
        aria-label={copy("add")}
        onChange={(event) => {
          void add(Array.from(event.currentTarget.files ?? []));
          event.currentTarget.value = "";
        }}
      />
      {photos.length > 0 && (
        <div className="multi-photo-carousel">
          <button
            type="button"
            className="multi-photo-scroll left"
            data-testid="multi-photo-scroll-left"
            disabled={!scrollEdges.left || !!busy || adding}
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
              event.dataTransfer.dropEffect =
                !busy && !adding && event.dataTransfer.types.includes("Files")
                  ? "copy"
                  : "none";
            }}
            onDrop={(event) => {
              event.preventDefault();
              if (event.dataTransfer.files.length)
                void add(Array.from(event.dataTransfer.files));
            }}
          >
            {photos.map((photo, i) => (
              <li key={photo.id}>
                <button
                  disabled={!!busy || adding}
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
                  disabled={!!busy || adding}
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
                disabled={!!busy || adding || photos.length >= limits.maxImages}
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
            disabled={!scrollEdges.right || !!busy || adding}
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
      {pendingClear && photos.some((photo) => photo.id === pendingClear) && (
        <div
          className="media-mode-confirm multi-photo-delete-confirm"
          role="alert"
        >
          <span>
            {t("清空標記")} ·{" "}
            {photos.find((photo) => photo.id === pendingClear)?.file.name}?
          </span>
          <div>
            <button type="button" onClick={() => setPendingClear(undefined)}>
              {t("取消")}
            </button>
            <button
              className="primary"
              type="button"
              data-testid="multi-photo-clear-confirm"
              onClick={() => clearMarks(pendingClear)}
            >
              {t("清空標記")}
            </button>
          </div>
        </div>
      )}
      {active && (
        <div
          className="generation-controls multi-photo-order"
          aria-label={active.file.name}
        >
          <strong title={active.file.name}>{active.file.name}</strong>
        </div>
      )}
      <fieldset
        className="generation-grid generation-media generation-comparison"
        disabled={!!busy || adding}
      >
        <div className="generation-name-bar">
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
        </div>
        <div className="generation-panel">
          <div className="generation-head">
            <h2>{t("1. 上傳素材，選取設備")}</h2>
          </div>
          <div
            className="generation-stage photo-stage"
            onDragOver={(event) => {
              event.preventDefault();
              event.dataTransfer.dropEffect =
                !busy && !adding && event.dataTransfer.types.includes("Files")
                  ? "copy"
                  : "none";
            }}
            onDrop={(event) => {
              event.preventDefault();
              if (event.dataTransfer.files.length)
                void add(Array.from(event.dataTransfer.files));
            }}
          >
            {active?.dimensions ? (
              <div
                className="generation-photo"
                onDragStart={(event) => event.preventDefault()}
                data-tool={tool}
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
                    r.width,
                    r.height,
                  );
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    const r = event.currentTarget.getBoundingClientRect();
                    mark(0.5, 0.5, r.width, r.height);
                  }
                }}
              >
                <img
                  draggable={false}
                  src={active.url}
                  alt={t("待建模的取景畫面")}
                />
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
                  {mediaTypesLabel(limits.imageFileTypes)} ·{" "}
                  {copy("bounds", [
                    Math.floor(limits.maxBytes / 100_000) / 10,
                    limits.maxImages,
                    limits.maxImageBytes / 1_000_000,
                  ])}
                </p>
              </div>
            )}
            {active?.dimensions && (
              <MediaEnlarge
                src={active.url}
                label={active.file.name}
                points={active.points}
              />
            )}
          </div>
          <p>{annotationCopy(7)}</p>
          <div className="generation-controls">
            <PointToolbar
              tool={tool}
              onTool={setTool}
              history={active?.history ?? pointHistory()}
              disabled={!active?.dimensions || !!busy}
              onUndo={() => active && changeMarks(active.id, undoPoints)}
              onRedo={() => active && changeMarks(active.id, redoPoints)}
            />
            <button
              type="button"
              disabled={!active?.points.length}
              data-testid="multi-photo-clear"
              onClick={() => {
                if (active?.confirmed) setPendingClear(active.id);
                else if (active) clearMarks(active.id);
              }}
            >
              {t("清空標記")}
            </button>
            <button
              type="button"
              className="primary generation-segment"
              disabled={
                !active?.dimensions ||
                !!multiImageIssue([active.file], limits, true) ||
                !active.points.some((point) => point.positive) ||
                active.points.length > MAX_VIDEO_POINTS
              }
              onClick={segment}
            >
              {t("分割預覽")}
            </button>
          </div>
          {active && active.points.length > MAX_VIDEO_POINTS && (
            <p role="alert">{annotationCopy(5, MAX_VIDEO_POINTS)}</p>
          )}
        </div>
        <div className="generation-panel">
          <div className="generation-head generation-review-head">
            <h2>{t("2. 核對醒目標示區域")}</h2>
          </div>
          <div
            className="generation-stage mask-stage"
            data-has-frame={!!active?.dimensions}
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
            <p role="alert">{invalidMessage(mediaProblem, limits)}</p>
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
