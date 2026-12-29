import { RobotLoading } from "../../shared/RobotRunner";
import { randomRequestId } from "../../shared/browser-crypto";
import { useEffect, useRef, useState } from "react";
import { Send, Upload } from "lucide-react";
import { locale, t } from "../../i18n/locale";
import { mediaModeCopy as modeCopy } from "../../i18n/media-modes";
import { multiPhotoCopy } from "../../i18n/multi-image";
import type { AccessContext } from "../../shared/request";
import {
  videoDurationValid,
  mediaLimits,
  multiImageLimits,
  multiImageIssue,
} from "./multi-image";
import { MediaModeChooser, type MediaMode } from "./MediaModeChooser";
import { MultiImageWorkshop, type InitialPhoto } from "./MultiImageWorkshop";
import { videoPromptUi } from "../../i18n/video-tracking";
import { ModelNameField } from "../../shared/ModelNameField";
import { workshopPath } from "../../shared/workshop-path";
import { issueCopy } from "../../shared/issue-copy";
import { QueueRequestError } from "../../shared/stage-http";
import { TextInterviewPage } from "./TextInterviewPage";
import {
  imageSegment,
  videoUpload,
  videoSegment,
  videoPropagate,
  videoPreview,
  createMediaJob,
  createVideoJob,
  frameForTime,
  mediaIssue,
  nameSuffix,
  type Point,
  type ImageSelection,
  type VideoSession,
  type PropagationResult,
  type VideoPrompt,
} from "./media";
import { MaskPreview } from "./MaskPreview";
import { VideoDraftExpiry } from "./VideoDraftExpiry";
import { MAX_VIDEO_KEYFRAMES, replaceFramePrompt } from "./video-prompts";
import "./generation.css";

function useRequestKey() {
  const state = useRef<{ key: string; id: string }>();
  return (key: string) => {
    if (state.current?.key !== key)
      state.current = { key, id: randomRequestId() };
    return state.current.id;
  };
}
const isDuplicateName = (error: unknown) =>
  error instanceof QueueRequestError &&
  error.code === 409 &&
  error.message === "This model name is already in use in the workspace.";
const imageAccept = "image/png,image/jpeg,.png,.jpg,.jpeg";
const videoAccept = "video/mp4,video/webm,.mp4,.webm";
type GenerateWorkshopProps = {
  mode: "image" | "text";
  teamId?: string;
  expectedTeamId?: string;
  onSubmitted: () => void;
  intent?: "arm" | "tool";
  onBusy?: (busy: boolean) => void;
  features?: AccessContext["features"];
  mediaPolicy?: AccessContext["mediaLimits"];
};
export function GenerateWorkshop(props: GenerateWorkshopProps) {
  return props.mode === "text" ? (
    <TextInterviewPage {...props} />
  ) : (
    <MediaWorkshop {...props} />
  );
}
function MediaWorkshop({
  teamId,
  expectedTeamId,
  onSubmitted,
  onBusy,
  features,
  mediaPolicy,
}: GenerateWorkshopProps) {
  const [mediaMode, setMediaMode] = useState<MediaMode>("single");
  const [name, setName] = useState("");
  const policy = mediaLimits(mediaPolicy);
  const multiLimits = multiImageLimits(features, policy);
  const [multi, setMulti] = useState<{
    files: File[];
    previous?: InitialPhoto;
  }>();
  const appendImages = useRef(false);

  const [nameIssue, setNameIssue] = useState("");
  const nameInput = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File>();
  const [source, setSource] = useState("");
  const [video, setVideo] = useState(false);
  const [videoMetadata, setVideoMetadata] = useState<{
    source: string;
    duration: number;
  }>();
  const duration =
    videoMetadata?.source === source ? videoMetadata.duration : undefined;
  const validVideo =
    duration !== undefined && videoDurationValid(duration, policy);
  const [frame, setFrame] = useState("");
  const [aspect, setAspect] = useState(1);
  const [frameIndex, setFrameIndex] = useState<number>();
  const [positive, setPositive] = useState(true);
  const [points, setPoints] = useState<Point[]>([]);
  const [mask, setMask] = useState<ImageSelection>();
  const [session, setSession] = useState<VideoSession>();
  const [prompts, setPrompts] = useState<VideoPrompt[]>([]);
  const editGeneration = useRef(0);
  const [propagation, setPropagation] = useState<PropagationResult>();
  const selection = propagation?.selection;
  const [segmentationReviewed, setSegmentationReviewed] = useState(false);
  const [previewBlob, setPreviewBlob] = useState<Blob>();
  const [previewEntry, setPreviewEntry] = useState<{
    blob: Blob;
    url: string;
  }>();
  const [previewLoaded, setPreviewLoaded] = useState<Blob>();
  const [previewIssue, setPreviewIssue] = useState("");
  useEffect(() => {
    setPreviewLoaded(undefined);
    if (!previewBlob) {
      setPreviewEntry(undefined);
      return;
    }
    const url = URL.createObjectURL(previewBlob);
    setPreviewEntry({ blob: previewBlob, url });
    return () => URL.revokeObjectURL(url);
  }, [previewBlob]);
  const readyVideoPreview =
    !!previewBlob && previewLoaded === previewBlob && !previewIssue;
  function clearVideoPreview() {
    setPreviewBlob(undefined);
    setPreviewLoaded(undefined);
    setPreviewIssue("");
  }
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!busy && nameIssue) nameInput.current?.focus();
  }, [busy, nameIssue]);
  useEffect(() => {
    if (!busy) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [busy]);
  useEffect(() => () => onBusy?.(false), [onBusy]);
  const imageDimensions = useRef<{ width: number; height: number }>();
  const [issue, setIssue] = useState("");
  useEffect(() => {
    if (!multiLimits && multi) {
      setMulti(undefined);
      setMediaMode("single");
    }
  }, [multiLimits?.maxImages, multiLimits?.maxBytes, multi]);
  const [timelineReady, setTimelineReady] = useState(false);
  const [time, setTime] = useState(0);
  const active = useRef<AbortController>();
  const input = useRef<HTMLInputElement>(null);
  const player = useRef<HTMLVideoElement>(null);
  const alive = useRef(true);
  const firstPTS = useRef<number>();
  const lastPTS = useRef<number>();
  const seeking = useRef(false);
  const sourceKey = useRef("");
  const uploadKey = useRequestKey(),
    maskKey = useRequestKey(),
    propagationKey = useRequestKey(),
    createKey = useRequestKey();
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      active.current?.abort();
    };
  }, []);
  useEffect(
    () => () => {
      if (source) URL.revokeObjectURL(source);
    },
    [source],
  );
  useEffect(() => {
    if (!video || frame || !player.current) return;
    const element = player.current;
    if (typeof element.requestVideoFrameCallback !== "function") return;
    let stopped = false;
    let callback = 0;
    const next = (_: number, meta: VideoFrameCallbackMetadata) => {
      if (stopped) return;
      if (!element.seeking) {
        if (firstPTS.current === undefined && !seeking.current) {
          firstPTS.current = meta.mediaTime;
          setTimelineReady(true);
        }
        if (firstPTS.current !== undefined) {
          lastPTS.current = meta.mediaTime;
          seeking.current = false;
        }
      }
      callback = element.requestVideoFrameCallback(next);
    };
    callback = element.requestVideoFrameCallback(next);
    return () => {
      stopped = true;
      element.cancelVideoFrameCallback(callback);
    };
  }, [source, video, frame]);
  async function run(
    fn: (signal: AbortSignal) => Promise<void>,
    restartOnExpiry = false,
  ) {
    if (active.current) return;
    const c = new AbortController();
    active.current = c;
    onBusy?.(true);
    setBusy(true);
    setIssue("");
    try {
      await fn(c.signal);
    } catch (error) {
      if (!c.signal.aborted && alive.current) {
        if (
          error instanceof QueueRequestError &&
          error.code === 410 &&
          restartOnExpiry
        )
          restartVideoSession();
        if (isDuplicateName(error)) {
          setNameIssue(t("此名稱已存在，請輸入其他名稱。"));
          return;
        }
        setIssue(
          error instanceof QueueRequestError
            ? issueCopy(error)
            : error instanceof Error
              ? error.message
              : t("操作失敗，請重試。"),
        );
      }
    } finally {
      if (active.current === c) {
        active.current = undefined;
        if (alive.current) {
          onBusy?.(false);
          setBusy(false);
        }
      }
    }
  }
  function resetPoints(next: Point[]) {
    editGeneration.current += 1;
    setPoints(next);
    setMask(undefined);
    setSegmentationReviewed(false);
    setPropagation(undefined);
    clearVideoPreview();
    setIssue("");
  }
  function restartVideoSession() {
    sourceKey.current = randomRequestId();
    setSession(undefined);
    setPrompts([]);
    setFrame("");
    setFrameIndex(undefined);
    setTime(0);
    setTimelineReady(false);
    firstPTS.current = undefined;
    lastPTS.current = undefined;
    seeking.current = false;
    resetPoints([]);
  }
  function openPicker(append = false) {
    appendImages.current = append;
    if (!input.current) return;
    input.current.multiple = append;
    input.current.accept =
      append || mediaMode !== "video" ? imageAccept : videoAccept;
    input.current.click();
  }
  function selectMedia(files: File[], append = false) {
    if (!files.length || !policy) return;
    if (append && file && !video) files = [file, ...files];
    if (files.length === 1 && !append && mediaMode !== "multi") {
      choose(files[0]);
      return;
    }
    if (!multiLimits) {
      setIssue(multiPhotoCopy("limit"));
      return;
    }
    const problem = multiImageIssue(files, multiLimits, true);
    if (problem) {
      setIssue(multiPhotoCopy(problem === "type" ? "type" : "limit"));
      return;
    }
    active.current?.abort();
    const previous =
      files[0] === file && file && !video
        ? {
            file,
            dimensions: imageDimensions.current,
            points,
            mask: segmentationReviewed ? mask : undefined,
          }
        : undefined;
    setMediaMode("multi");
    setMulti({ files, previous });
    setFile(undefined);
    setSource("");
    setSession(undefined);
    setPrompts([]);
    setFrame("");
    setVideo(false);
    resetPoints([]);
  }
  function choose(next: File) {
    const isVideo = /\.(mp4|webm)$/i.test(next.name);
    const typeOk =
      !next.type ||
      (isVideo
        ? ["video/mp4", "video/webm"].includes(next.type)
        : ["image/png", "image/jpeg"].includes(next.type));
    if (!typeOk || !/\.(png|jpe?g|mp4|webm)$/i.test(next.name)) {
      setIssue(t("請選擇有效的 PNG、JPEG、MP4 或 WebM 檔案。"));
      return;
    }
    const error = mediaIssue(next, isVideo, policy);
    if (error) {
      setIssue(
        t("請選擇大於 0 且不超過 {0} 的檔案。", [
          ((isVideo ? policy?.videoMaxBytes : policy?.imageMaxBytes) ?? 0) /
            1_000_000 +
            " MB",
        ]),
      );
      return;
    }
    active.current?.abort();
    imageDimensions.current = undefined;
    setSession(undefined);
    setPrompts([]);
    setFrame("");
    setFrameIndex(undefined);
    setTime(0);
    setTimelineReady(false);
    firstPTS.current = undefined;
    lastPTS.current = undefined;
    seeking.current = false;
    sourceKey.current = randomRequestId();
    setMediaMode(isVideo ? "video" : "single");
    setFile(next);
    setVideoMetadata(undefined);
    setVideo(isVideo);
    setSource(URL.createObjectURL(next));
    setPositive(true);
    resetPoints([]);
  }
  function captureImage(el: HTMLImageElement) {
    const w = el.naturalWidth,
      h = el.naturalHeight;
    if (!w || !h) return;
    imageDimensions.current = { width: w, height: h };
    setAspect(w / h);
    setFrame(source);
  }
  function captureVideo() {
    try {
      const el = player.current;
      if (
        !el ||
        !session ||
        !timelineReady ||
        firstPTS.current === undefined ||
        lastPTS.current === undefined ||
        el.seeking ||
        seeking.current
      )
        throw new Error(t("等待影片畫面載入後再截取。"));
      el.pause();
      const index = frameForTime(session, firstPTS.current, lastPTS.current);
      if (el.videoWidth !== session.width || el.videoHeight !== session.height)
        throw new Error(t("影片方向或尺寸不符，請轉檔後重試。"));
      const c = document.createElement("canvas");
      c.width = el.videoWidth;
      c.height = el.videoHeight;
      const context = c.getContext("2d");
      if (!context) throw new Error(t("不能讀取當前畫面，請更換素材後重試。"));
      context.drawImage(el, 0, 0);
      setFrameIndex(index);
      setAspect(c.width / c.height);
      setFrame(c.toDataURL("image/jpeg", 0.88));
      resetPoints(
        prompts.find((prompt) => prompt.frameIndex === index)?.points ?? [],
      );
    } catch (error) {
      setIssue(
        error instanceof QueueRequestError
          ? issueCopy(error)
          : error instanceof Error
            ? error.message
            : t("操作失敗，請重試。"),
      );
    }
  }
  function updatePoints(next: Point[]) {
    if (video && frameIndex !== undefined) {
      if (
        next.some((point) => point.positive) &&
        prompts.length >= MAX_VIDEO_KEYFRAMES &&
        !prompts.some((prompt) => prompt.frameIndex === frameIndex)
      ) {
        setIssue(videoPromptUi[locale][1]);
        return;
      }
      setPrompts(replaceFramePrompt(prompts, frameIndex, next));
    }
    resetPoints(next);
  }
  function mark(x: number, y: number) {
    if (busy || active.current || points.length >= 64) return;
    updatePoints([
      ...points,
      {
        x: Math.max(0, Math.min(1, x)),
        y: Math.max(0, Math.min(1, y)),
        positive,
      },
    ]);
  }
  async function prepareVideo(signal: AbortSignal) {
    if (!file || !video || !validVideo || mediaIssue(file, true, policy))
      return;
    const value = await videoUpload(file, uploadKey(sourceKey.current), signal);
    if (signal.aborted || !alive.current) return;
    setSession(value);
  }
  async function segment(signal: AbortSignal) {
    if (
      !file ||
      !frame ||
      mediaIssue(file, video, policy) ||
      (video && !validVideo) ||
      !points.some((p) => p.positive)
    )
      return;
    setMask(undefined);
    setSegmentationReviewed(false);
    const generation = editGeneration.current;
    if (video) {
      if (!session || frameIndex === undefined)
        throw new Error(t("選擇影片幀"));
      setPropagation(undefined);
      clearVideoPreview();
      const next = await videoSegment(session, prompts, frameIndex, signal);
      if (!signal.aborted && generation === editGeneration.current) {
        setMask({
          width: next.width,
          height: next.height,
          maskBase64: next.mask.maskBase64,
        });
      }
    } else {
      const value = await imageSegment(
        file,
        points,
        maskKey(JSON.stringify([sourceKey.current, points])),
        signal,
      );
      if (!signal.aborted && generation === editGeneration.current) {
        if (
          value.width !== imageDimensions.current?.width ||
          value.height !== imageDimensions.current?.height
        )
          throw Error(t("圖片方向或尺寸不符，請重新選擇素材。"));
        setMask(value);
      }
    }
  }
  async function loadVideoPreview(
    value: PropagationResult,
    signal: AbortSignal,
  ) {
    if (!session) return;
    const generation = editGeneration.current;
    setPreviewIssue("");
    clearVideoPreview();
    try {
      const blob = await videoPreview(session, value.propagationId, signal);
      if (
        !signal.aborted &&
        alive.current &&
        generation === editGeneration.current
      )
        setPreviewBlob(blob);
    } catch (error) {
      if (
        !signal.aborted &&
        alive.current &&
        generation === editGeneration.current
      ) {
        if (error instanceof QueueRequestError && error.code === 410) {
          restartVideoSession();
          setIssue(issueCopy(error));
        } else
          setPreviewIssue(
            error instanceof QueueRequestError
              ? issueCopy(error)
              : t("無法產生預覽"),
          );
      }
    }
  }
  async function propagate(signal: AbortSignal) {
    if (
      !session ||
      !prompts.length ||
      !mask ||
      !segmentationReviewed ||
      !file ||
      !validVideo ||
      !!mediaIssue(file, true, policy)
    )
      return;
    const generation = editGeneration.current;
    setPropagation(undefined);
    clearVideoPreview();
    const value = await videoPropagate(
      session,
      prompts,
      propagationKey(JSON.stringify([session.videoId, prompts])),
      signal,
    );
    if (!signal.aborted && generation === editGeneration.current) {
      setPropagation(value);
      await loadVideoPreview(value, signal);
    }
  }
  function submitWithValidation() {
    try {
      nameSuffix(name);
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
    void run(submit);
  }
  async function submit(signal: AbortSignal) {
    const normalized = nameSuffix(name);
    if (!file || mediaIssue(file, video, policy) || (video && !validVideo))
      throw new Error(t("請先標記要保留的設備，並核對分割預覽。"));
    let result;
    if (video && selection && readyVideoPreview) {
      // Hashes capture the exact immutable frame/mask pairs in the request
      // identity without stringifying 64 MiB of image/mask data on every click.
      const key = JSON.stringify([
        sourceKey.current,
        normalized,
        "video",
        selection.propagationId,
        selection.width,
        selection.height,
        selection.frameCount,
        selection.views.map(
          ({ frameIndex, ptsUs, mediaSha256, maskSha256 }) => [
            frameIndex,
            ptsUs,
            mediaSha256,
            maskSha256,
          ],
        ),
      ]);
      result = await createVideoJob(
        selection,
        normalized,
        createKey(key),
        teamId,
        signal,
        expectedTeamId,
      );
    } else if (!video && mask && segmentationReviewed) {
      const key = JSON.stringify([
        sourceKey.current,
        normalized,
        "image",
        mask,
      ]);
      result = await createMediaJob(
        file,
        "image",
        normalized,
        mask,
        createKey(key),
        teamId,
        signal,
        expectedTeamId,
      );
    } else throw new Error(t("請先標記要保留的設備，並核對分割預覽。"));
    if (result.phase === "upload_failed" || result.phase === "uploading")
      throw new Error(t("尚未確認上傳，請重試同一筆送出。"));
    if (!signal.aborted) {
      onSubmitted();
    }
  }
  function switchMode(next: MediaMode) {
    if (next === mediaMode || busy) return;
    if (next === "multi" && !multiLimits) return;
    active.current?.abort();
    setMulti(next === "multi" ? { files: [] } : undefined);
    setFile(undefined);
    setSource("");
    setVideo(false);
    setVideoMetadata(undefined);
    restartVideoSession();
    imageDimensions.current = undefined;
    setName("");
    setNameIssue("");
    setPositive(true);
    setMediaMode(next);
  }
  if (multi && multiLimits)
    return (
      <MultiImageWorkshop
        initial={multi.files}
        previous={multi.previous}
        initialName={name}
        limits={multiLimits}
        teamId={teamId}
        expectedTeamId={expectedTeamId}
        onSubmitted={onSubmitted}
        onBusy={onBusy}
        onModeSelect={switchMode}
      />
    );
  const nameField = (
    <>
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
        aria-describedby={nameIssue ? "generation-name-issue" : undefined}
        required
        placeholder={t("例如：晶圓機臺")}
      />
      {nameIssue && (
        <p id="generation-name-issue" className="model-name-error" role="alert">
          {nameIssue}
        </p>
      )}
    </>
  );
  return (
    <div className="generation-page">
      <div className="workshop-page-head">
        <h1>{t("用照片或影片做模型")}</h1>
        <p>
          {multiLimits
            ? multiPhotoCopy("entry")
            : t("上傳一張圖，或者從影片選一幀。點一下要建模的設備，再送出。")}
        </p>
      </div>
      <MediaModeChooser
        mode={mediaMode}
        multiEnabled={!!multiLimits}
        hasDraft={!!file || !!name.trim()}
        disabled={busy || !policy}
        onSelect={switchMode}
      />
      {!policy && <p role="alert">{t("操作失敗，請重試。")}</p>}
      {policy && file && mediaIssue(file, video, policy) && (
        <p role="alert">
          {t("請選擇大於 0 且不超過 {0} 的檔案。", [
            (video ? policy.videoMaxBytes : policy.imageMaxBytes) / 1_000_000 +
              " MB",
          ])}
        </p>
      )}
      <fieldset
        disabled={busy || !policy}
        className="generation-grid generation-media"
      >
        <div className="generation-panel">
          <div className="generation-head">
            <h2>{t("1. 上傳素材，選取設備")}</h2>
            <div className="generation-controls">
              {source && (
                <button
                  type="button"
                  data-testid="media-upload"
                  onClick={() => openPicker()}
                >
                  {modeCopy(
                    mediaMode === "video" ? "uploadVideo" : "uploadSingle",
                  )}
                </button>
              )}
              {multiLimits && file && !video && (
                <button type="button" onClick={() => openPicker(true)}>
                  {multiPhotoCopy("add")}
                </button>
              )}
            </div>
          </div>
          <input
            hidden
            type="file"
            ref={input}
            multiple={false}
            accept={mediaMode === "video" ? videoAccept : imageAccept}
            aria-label={t("現場照片或影片")}
            onChange={(event) => {
              const files = Array.from(event.currentTarget.files ?? []);
              event.currentTarget.value = "";
              const append = appendImages.current;
              appendImages.current = false;
              event.currentTarget.multiple = false;
              event.currentTarget.accept =
                mediaMode === "video" ? videoAccept : imageAccept;
              if (
                !append &&
                files.some(
                  (f) =>
                    (mediaMode === "video") !==
                    (/^video\//.test(f.type) || /\.(mp4|webm)$/i.test(f.name)),
                )
              ) {
                setIssue(t("請選擇有效的 PNG、JPEG、MP4 或 WebM 檔案。"));
                return;
              }
              selectMedia(files, append);
            }}
          />
          {source && !video && !frame && (
            <img
              hidden
              src={source}
              alt=""
              onLoad={(e) => captureImage(e.currentTarget)}
              onError={() => setIssue(t("圖片無法讀取。"))}
            />
          )}
          <div
            className="generation-stage photo-stage"
            onDragOver={(event) => {
              if (!busy && policy) {
                event.preventDefault();
                event.dataTransfer.dropEffect = "copy";
              }
            }}
            onDrop={(event) => {
              event.preventDefault();
              if (!busy && policy)
                selectMedia(Array.from(event.dataTransfer.files));
            }}
          >
            {!source ? (
              <div className="generation-empty">
                <button
                  type="button"
                  className="media-drop-choose"
                  data-testid="media-upload"
                  onClick={() => openPicker()}
                >
                  <Upload size={23} aria-hidden="true" />
                  {modeCopy(
                    mediaMode === "video" ? "uploadVideo" : "uploadSingle",
                  )}
                </button>
                <strong>{modeCopy("dropOne")}</strong>
                <p>
                  {mediaMode === "video"
                    ? ".mp4 / .webm"
                    : ".jpg / .jpeg / .png"}{" "}
                  ·{" "}
                  {policy
                    ? (mediaMode === "video"
                        ? policy.videoMaxBytes
                        : policy.imageMaxBytes) /
                        1_000_000 +
                      " MB"
                    : "—"}
                  {mediaMode === "video" &&
                    policy &&
                    " · " + modeCopy("durationLimit", [policy.videoMaxSeconds])}
                </p>
                {mediaMode !== "video" && (
                  <button
                    type="button"
                    onClick={() =>
                      void run(async (signal) => {
                        const response = await fetch(
                          workshopPath("/demo/cleanroom-sample.png"),
                          { signal },
                        );
                        if (!response.ok)
                          throw new Error(t("操作失敗，請重試。"));
                        const blob = await response.blob();
                        if (!signal.aborted)
                          choose(
                            new File([blob], "cleanroom-sample.png", {
                              type: "image/png",
                            }),
                          );
                      })
                    }
                  >
                    {t("使用範例照片")}
                  </button>
                )}
              </div>
            ) : frame ? (
              <div
                className="generation-photo"
                style={
                  {
                    "--frame-aspect": String(aspect),
                  } as React.CSSProperties
                }
                role="button"
                tabIndex={busy ? -1 : 0}
                aria-label={t("標註取景畫面（按 Enter 標記中心）")}
                onClick={(e) => {
                  const r = e.currentTarget.getBoundingClientRect();
                  mark(
                    (e.clientX - r.left) / r.width,
                    (e.clientY - r.top) / r.height,
                  );
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    mark(0.5, 0.5);
                  }
                }}
              >
                <img src={frame} alt={t("待建模的取景畫面")} />
                {points.map((point, index) => (
                  <i
                    key={index}
                    className={point.positive ? "keep" : "exclude"}
                    style={{
                      left: `${point.x * 100}%`,
                      top: `${point.y * 100}%`,
                    }}
                  />
                ))}
              </div>
            ) : video ? (
              <video
                key={source}
                ref={player}
                src={source}
                muted
                preload="auto"
                controls={timelineReady}
                onSeeking={() => {
                  seeking.current = true;
                  lastPTS.current = undefined;
                }}
                onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
                onLoadedMetadata={(e) =>
                  setVideoMetadata({
                    source,
                    duration: e.currentTarget.duration,
                  })
                }
                onDurationChange={(e) =>
                  setVideoMetadata({
                    source,
                    duration: e.currentTarget.duration,
                  })
                }
                onError={() => {
                  setVideoMetadata({ source, duration: NaN });
                  setIssue(t("影片無法讀取。"));
                }}
              />
            ) : (
              <RobotLoading label={t("正在讀取素材…")} />
            )}
          </div>
          {video && policy && (
            <p
              className="generation-video-policy"
              role={duration !== undefined && !validVideo ? "alert" : "status"}
            >
              {duration === undefined
                ? t("正在讀取素材…")
                : !Number.isFinite(duration) || duration <= 0
                  ? modeCopy("durationInvalid")
                  : !validVideo
                    ? modeCopy("durationExceeds", [policy.videoMaxSeconds])
                    : modeCopy("durationLimit", [policy.videoMaxSeconds])}
            </p>
          )}
          {video && session && (
            <VideoDraftExpiry
              expiresAt={session.expiresAt}
              ready={!!selection && readyVideoPreview}
              disabled={busy || !policy}
              onRestart={() => {
                if (file && !busy) choose(file);
              }}
            />
          )}
          {video && (
            <div className="generation-controls generation-video-controls">
              {!session ? (
                <button
                  type="button"
                  disabled={
                    !validVideo || !file || !!mediaIssue(file, true, policy)
                  }
                  onClick={() => void run(prepareVideo, true)}
                >
                  {t("準備影片")}
                </button>
              ) : (
                <>
                  <span>{t("{0} 個影格", [session.frameCount])}</span>
                  <span aria-live="polite">
                    {videoPromptUi[locale][0]
                      .replace("{0}", String(prompts.length))
                      .replace("{1}", String(MAX_VIDEO_KEYFRAMES))}
                  </span>
                </>
              )}
              {!frame ? (
                <>
                  <input
                    aria-label={t("選擇影片幀")}
                    type="range"
                    min={0}
                    max={player.current?.duration || 0}
                    step={0.001}
                    value={time}
                    disabled={!timelineReady || !session}
                    onChange={(e) => {
                      if (player.current) {
                        player.current.pause();
                        player.current.currentTime = Number(e.target.value);
                        setTime(Number(e.target.value));
                      }
                    }}
                  />
                  <button
                    type="button"
                    onClick={captureVideo}
                    disabled={!session || !timelineReady}
                  >
                    {t("截取當前幀")}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    lastPTS.current = undefined;
                    setTime(0);
                    setFrame("");
                    setFrameIndex(undefined);
                    resetPoints([]);
                  }}
                >
                  {t("選擇其他影片幀")}
                </button>
              )}
            </div>
          )}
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
              disabled={!frame || !points.length}
              onClick={() => updatePoints([])}
            >
              {t("清空標記")}
            </button>
            <button
              type="button"
              className="primary generation-segment"
              disabled={
                !frame ||
                !file ||
                !!mediaIssue(file, video, policy) ||
                (video && !validVideo) ||
                !points.some((p) => p.positive)
              }
              onClick={() => void run(segment, video)}
            >
              {t("分割預覽")}
            </button>
          </div>
        </div>
        <div className="generation-panel">
          <div className="generation-head generation-review-head">
            <h2>{t("2. 核對醒目標示區域")}</h2>
          </div>
          {nameField}
          <h3 className="generation-mask-label">{t("分割預覽")}</h3>
          <div
            className="generation-stage mask-stage"
            data-has-frame={!!frame}
            style={{ "--mask-aspect": aspect } as React.CSSProperties}
          >
            {mask ? (
              <MaskPreview
                frame={frame}
                mask={mask}
                onReady={setSegmentationReviewed}
              />
            ) : busy ? (
              <RobotLoading label={t("處理中")} />
            ) : (
              <small>{t("至少加入一個保留點")}</small>
            )}
            {busy && mask && (
              <span className="robot-loading-mask">
                <RobotLoading compact label={t("處理中")} />
              </span>
            )}
          </div>
          {video && (
            <>
              <div className="generation-propagation-actions">
                <h3>{t("傳播預覽")}</h3>
                <button
                  type="button"
                  className="primary"
                  disabled={
                    !mask ||
                    !segmentationReviewed ||
                    !validVideo ||
                    !file ||
                    !!mediaIssue(file, true, policy)
                  }
                  onClick={() => void run(propagate, true)}
                >
                  {t("追蹤影片")}
                </button>
              </div>
              {!segmentationReviewed && (
                <p>{t("請先核對分割預覽，再執行影片傳播。")}</p>
              )}
              {propagation && (
                <p role="status">
                  {t("{0} 個有效影格", [propagation.validFrameCount])}
                </p>
              )}
              {propagation?.reasonCode && (
                <p role="alert">
                  {issueCopy(
                    new QueueRequestError(propagation.reasonCode, "warning"),
                  )}
                </p>
              )}
              {propagation && (
                <div className="masked-video-review">
                  {previewEntry && previewEntry.blob === previewBlob ? (
                    <video
                      key={previewEntry.url}
                      src={previewEntry.url}
                      data-testid="masked-propagation-video"
                      aria-label={t("核對遮罩追蹤效果")}
                      playsInline
                      muted
                      controls
                      preload="auto"
                      onLoadedData={(event) => {
                        if (
                          event.currentTarget.videoWidth > 0 &&
                          event.currentTarget.videoHeight > 0
                        )
                          setPreviewLoaded(previewEntry.blob);
                      }}
                      onError={() => {
                        setPreviewLoaded(undefined);
                        setPreviewIssue(t("影片無法讀取。"));
                      }}
                    />
                  ) : (
                    busy && <RobotLoading compact label={t("載入中…")} />
                  )}
                  {previewIssue && (
                    <div role="alert" className="generation-preview-error">
                      {previewIssue}
                      <button
                        type="button"
                        onClick={() =>
                          void run((signal) =>
                            loadVideoPreview(propagation, signal),
                          )
                        }
                      >
                        {t("重試")}
                      </button>
                    </div>
                  )}
                  {readyVideoPreview && (
                    <p>{t("請先播放或拖曳進度，核對遮罩追蹤效果。")}</p>
                  )}
                </div>
              )}
            </>
          )}
          <p>
            {t(
              "送出後直接進入任務進度，完成後先檢視各個視角，再決定是否儲存。",
            )}
          </p>
          {issue && <p role="alert">{issue}</p>}
          <button
            className="primary generation-submit"
            type="button"
            disabled={
              !file ||
              !!mediaIssue(file, video, policy) ||
              (video && !validVideo) ||
              !(video
                ? selection && readyVideoPreview
                : mask && segmentationReviewed)
            }
            onClick={submitWithValidation}
          >
            <Send />
            {t("確認目標並送出")}
          </button>
        </div>
      </fieldset>
    </div>
  );
}
