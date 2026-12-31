import { RobotLoading } from "../../shared/RobotRunner";
import { randomRequestId } from "../../shared/browser-crypto";
import { useEffect, useRef, useState } from "react";
import { Send, Upload, Play, Pause } from "lucide-react";
import { locale, t } from "../../i18n/locale";
import { mediaModeCopy as modeCopy } from "../../i18n/media-modes";
import { multiPhotoCopy } from "../../i18n/multi-image";
import type { AccessContext } from "../../shared/request";
import {
  videoDurationValid,
  mediaSizeValid,
  mediaTypeAllowed,
  acceptMediaTypes,
  mediaTypesLabel,
  mediaLimits,
  multiImageLimits,
  multiImageIssue,
  multiImageBoundsIssue,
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
import { MediaEnlarge } from "../../shared/MediaEnlarge";
import { MaskPreview } from "./MaskPreview";
import { VideoDraftExpiry } from "./VideoDraftExpiry";
import {
  MAX_VIDEO_KEYFRAMES,
  MAX_VIDEO_POINTS,
  replaceFramePrompt,
} from "./video-prompts";
import { mediaFormatIssue } from "../../i18n/media-formats";
import { annotationCopy } from "../../i18n/annotation";
import {
  samePlaybackTime,
  seekPresentation,
  type PendingVideoSeek,
  type VideoPresentation,
} from "./video-presentation";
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
  const imageAccept = acceptMediaTypes(policy?.imageFileTypes);
  const videoAccept = acceptMediaTypes(policy?.videoFileTypes);
  const allowedTypes =
    mediaMode === "video" ? policy?.videoFileTypes : policy?.imageFileTypes;
  const typeIssue = mediaFormatIssue(mediaTypesLabel(allowedTypes));
  const multiLimits = multiImageLimits(features, policy);
  const [multi, setMulti] = useState<{
    files: File[];
    previous?: InitialPhoto;
  }>();
  const appendImages = useRef(false);
  const pickerEpoch = useRef(0);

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
  const validVideoUpload =
    !!file && validVideo && !mediaIssue(file, true, policy);
  const [frame, setFrame] = useState("");
  const [aspect, setAspect] = useState(1);
  const [frameIndex, setFrameIndex] = useState<number>();
  const [tool, setTool] = useState<PointTool>("keep");
  const [imageHistory, setImageHistory] = useState(pointHistory());
  const [videoHistories, setVideoHistories] = useState<
    Record<number, PointHistory>
  >({});
  const history = video
    ? frameIndex === undefined
      ? pointHistory()
      : (videoHistories[frameIndex] ?? pointHistory())
    : imageHistory;
  const points = history.points;
  const [playing, setPlaying] = useState(false);
  const [videoUploadState, setVideoUploadState] = useState<
    "loading" | "failed"
  >();
  const [uploadRetry, setUploadRetry] = useState(0);
  const [uploadIssue, setUploadIssue] = useState("");
  const [maskFrameIndex, setMaskFrameIndex] = useState<number>();
  const [mask, setMask] = useState<ImageSelection>();
  const [session, setSession] = useState<VideoSession>();
  const restoreTimeline = useRef<VideoSession>();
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
    if (!busy && !file) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [busy, file]);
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
  const uploadActive = useRef<AbortController>();
  const input = useRef<HTMLInputElement>(null);
  const player = useRef<HTMLVideoElement>(null);
  const maskedPlayer = useRef<HTMLVideoElement>(null);
  const alive = useRef(true);
  const firstPTS = useRef<number>();
  const lastPTS = useRef<number>();
  const pendingSeek = useRef<PendingVideoSeek>();
  const lastPresentation = useRef<VideoPresentation>();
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
      uploadActive.current?.abort();
    };
  }, []);
  useEffect(
    () => () => {
      if (source) URL.revokeObjectURL(source);
    },
    [source],
  );
  // Track the actual presented frame (including VFR). A separate capture step
  // would destroy playback position and can bind points to the wrong image.
  function beginSeek(position: number) {
    seeking.current = true;
    lastPTS.current = undefined;
    if (
      !pendingSeek.current ||
      !samePlaybackTime(pendingSeek.current.playbackTime, position)
    )
      pendingSeek.current = {
        playbackTime: position,
        startedAt: performance.now(),
      };
    setFrameIndex(undefined);
  }
  const syncFrame = useRef<() => void>(() => {});
  syncFrame.current = () => {
    const el = player.current;
    if (
      el &&
      session &&
      !el.seeking &&
      pendingSeek.current &&
      firstPTS.current !== undefined &&
      lastPresentation.current &&
      samePlaybackTime(el.currentTime, pendingSeek.current.playbackTime)
    ) {
      const verified = seekPresentation(
        session,
        firstPTS.current,
        pendingSeek.current,
        lastPresentation.current,
      );
      if (verified !== undefined) {
        lastPTS.current = verified;
        pendingSeek.current = undefined;
        seeking.current = false;
      }
    }
    if (
      !el ||
      !session ||
      !el.paused ||
      el.seeking ||
      seeking.current ||
      firstPTS.current === undefined ||
      lastPTS.current === undefined
    ) {
      setFrameIndex(undefined);
      return;
    }
    try {
      const index = frameForTime(session, firstPTS.current, lastPTS.current);
      if (
        el.videoWidth !== session.width ||
        el.videoHeight !== session.height
      ) {
        setFrameIndex(undefined);
        setIssue(t("影片方向或尺寸不符，請轉檔後重試。"));
        return;
      }
      setFrameIndex(index);
    } catch (error) {
      setFrameIndex(undefined);
      setIssue(
        error instanceof QueueRequestError
          ? issueCopy(error)
          : t("影片無法讀取。"),
      );
    }
  };
  useEffect(() => {
    if (!video || !player.current) return;
    const element = player.current;
    if (typeof element.requestVideoFrameCallback !== "function") {
      setIssue(t("影片無法讀取。"));
      return;
    }
    let stopped = false;
    let callback = 0;
    const next = (_: number, meta: VideoFrameCallbackMetadata) => {
      if (stopped || player.current !== element) return;
      lastPresentation.current = {
        mediaTime: meta.mediaTime,
        playbackTime: element.currentTime,
        presentationTime: meta.presentationTime,
      };
      if (
        firstPTS.current === undefined &&
        !seeking.current &&
        !element.seeking
      ) {
        firstPTS.current = meta.mediaTime;
        setTimelineReady(true);
      }
      if (firstPTS.current !== undefined) {
        // During a seek retain the compositor metadata as a candidate until
        // the DOM confirms readiness; a late seeking event cannot erase it.
        if (!pendingSeek.current && !element.seeking) {
          lastPTS.current = meta.mediaTime;
        }
        if (element.paused && !element.seeking) syncFrame.current();
      }
      callback = element.requestVideoFrameCallback(next);
    };
    callback = element.requestVideoFrameCallback(next);
    return () => {
      stopped = true;
      element.cancelVideoFrameCallback(callback);
    };
  }, [source, video]);
  useEffect(() => {
    if (session) syncFrame.current();
  }, [session]);
  // Prepare provider temporary storage in parallel with local playback. No
  // hidden retry loop: a failed or expired upload leaves an explicit retry.
  useEffect(() => {
    if (!video || !file || !validVideoUpload) {
      setVideoUploadState((current) =>
        current === "loading" ? undefined : current,
      );
      return;
    }
    if (session) return;
    const controller = new AbortController();
    const key = sourceKey.current;
    uploadActive.current = controller;
    setVideoUploadState("loading");
    setUploadIssue("");
    void videoUpload(file, uploadKey(key), policy!, controller.signal)
      .then((value) => {
        if (
          controller.signal.aborted ||
          !alive.current ||
          key !== sourceKey.current
        )
          return;
        const previous = restoreTimeline.current;
        restoreTimeline.current = undefined;
        const changedTimeline =
          previous &&
          (previous.width !== value.width ||
            previous.height !== value.height ||
            previous.frameCount !== value.frameCount ||
            previous.durationUs !== value.durationUs ||
            previous.framePtsUs.some(
              (pts, index) => pts !== value.framePtsUs[index],
            ));
        if (changedTimeline) {
          // The previous marks refer to a different authoritative timeline.
          // Do not guess a mapping or send stale coordinates to another frame.
          setPrompts([]);
          resetPoints([]);
        }
        setSession(value);
        setIssue(changedTimeline ? annotationCopy(8) : "");
        setVideoUploadState(undefined);
      })
      .catch((error) => {
        if (
          controller.signal.aborted ||
          !alive.current ||
          key !== sourceKey.current
        )
          return;
        setVideoUploadState("failed");
        setUploadIssue(
          error instanceof QueueRequestError
            ? issueCopy(error)
            : error instanceof Error
              ? error.message
              : t("操作失敗，請重試。"),
        );
      })
      .finally(() => {
        if (uploadActive.current === controller)
          uploadActive.current = undefined;
      });
    return () => controller.abort();
  }, [file, source, video, validVideoUpload, uploadRetry]);
  async function run(
    fn: (signal: AbortSignal) => Promise<void>,
    restartOnExpiry = false,
  ) {
    if (active.current) return;
    const c = new AbortController();
    active.current = c;
    onBusy?.(true);
    setBusy(true);
    player.current?.pause();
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
  function invalidatePreview() {
    editGeneration.current += 1;
    setMask(undefined);
    setMaskFrameIndex(undefined);
    setSegmentationReviewed(false);
    setPropagation(undefined);
    clearVideoPreview();
    setIssue("");
  }
  function resetPoints(next: Point[]) {
    setImageHistory(pointHistory(next));
    setVideoHistories({});
    invalidatePreview();
  }
  function restartVideoSession() {
    sourceKey.current = randomRequestId();
    uploadActive.current?.abort();
    restoreTimeline.current = session ?? restoreTimeline.current;
    setSession(undefined);
    setFrame("");
    setFrameIndex(undefined);
    setVideoUploadState("failed");
    // Keep browser-owned points and playback position. On reload, reuse them
    // only when the new provider timeline exactly matches the original.
    invalidatePreview();
  }
  function openPicker(append = false) {
    appendImages.current = append;
    if (!input.current) return;
    input.current.multiple = append;
    input.current.accept =
      append || mediaMode !== "video" ? imageAccept : videoAccept;
    input.current.click();
  }
  async function selectMedia(files: File[], append = false) {
    if (!files.length || !policy) return;
    const epoch = ++pickerEpoch.current;
    if (append && file && !video) files = [file, ...files];
    if (files.length === 1 && !append && mediaMode !== "multi") {
      if (!mediaSizeValid(files[0].size, mediaMode === "video", policy)) {
        setIssue(
          t("請選擇大於 0 且不超過 {0} 的檔案。", [
            (mediaMode === "video"
              ? policy.videoMaxBytes
              : policy.imageMaxBytes) /
              1_000_000 +
              " MB",
          ]),
        );
        return;
      }
      const next = await normalizeSupportedMedia(
        files[0],
        mediaMode === "video",
      ).catch(() => undefined);
      if (!alive.current || pickerEpoch.current !== epoch) return;
      if (!next || !mediaTypeAllowed(next.type, allowedTypes ?? []))
        setIssue(typeIssue);
      else choose(next);
      return;
    }
    if (mediaMode === "video") {
      setIssue(typeIssue);
      return;
    }
    if (!multiLimits) {
      setIssue(multiPhotoCopy("limit"));
      return;
    }
    if (multiImageBoundsIssue(files, multiLimits, true)) {
      setIssue(multiPhotoCopy("limit"));
      return;
    }
    const canonical = await Promise.all(
      files.map((file) =>
        normalizeSupportedMedia(file, false).catch(() => undefined),
      ),
    );
    if (!alive.current || pickerEpoch.current !== epoch) return;
    if (!canonical.every((file): file is File => !!file)) {
      setIssue(mediaFormatIssue(mediaTypesLabel(policy.imageFileTypes)));
      return;
    }
    files = canonical;
    const problem = multiImageIssue(files, multiLimits, true);
    if (problem) {
      setIssue(
        problem === "type"
          ? mediaFormatIssue(mediaTypesLabel(policy.imageFileTypes))
          : multiPhotoCopy("limit"),
      );
      return;
    }
    active.current?.abort();
    uploadActive.current?.abort();
    restoreTimeline.current = undefined;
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
    const isVideo = next.type.startsWith("video/");
    if (
      !policy ||
      !mediaTypeAllowed(
        next.type,
        isVideo ? policy.videoFileTypes : policy.imageFileTypes,
      )
    ) {
      setIssue(typeIssue);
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
    uploadActive.current?.abort();
    restoreTimeline.current = undefined;
    imageDimensions.current = undefined;
    setSession(undefined);
    setPrompts([]);
    setFrame("");
    setFrameIndex(undefined);
    setTime(0);
    setTimelineReady(false);
    firstPTS.current = undefined;
    lastPTS.current = undefined;
    lastPresentation.current = undefined;
    pendingSeek.current = undefined;
    seeking.current = false;
    setPlaying(false);
    setVideoUploadState(undefined);
    setUploadIssue("");
    sourceKey.current = randomRequestId();
    setMediaMode(isVideo ? "video" : "single");
    setFile(next);
    setVideoMetadata(undefined);
    setVideo(isVideo);
    setSource(URL.createObjectURL(next));
    setTool("keep");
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
    const el = player.current;
    if (
      !el ||
      !session ||
      frameIndex === undefined ||
      !el.paused ||
      el.seeking ||
      seeking.current ||
      firstPTS.current === undefined ||
      lastPTS.current === undefined ||
      frameForTime(session, firstPTS.current, lastPTS.current) !== frameIndex
    )
      throw new Error(t("等待影片畫面載入後再截取。"));
    if (el.videoWidth !== session.width || el.videoHeight !== session.height)
      throw new Error(t("影片方向或尺寸不符，請轉檔後重試。"));
    const canvas = document.createElement("canvas");
    canvas.width = el.videoWidth;
    canvas.height = el.videoHeight;
    const context = canvas.getContext("2d");
    if (!context) throw new Error(t("不能讀取當前畫面，請更換素材後重試。"));
    context.drawImage(el, 0, 0);
    return canvas.toDataURL("image/jpeg", 0.88);
  }
  function changeHistory(change: (history: PointHistory) => PointHistory) {
    if (
      busy ||
      active.current ||
      (video &&
        (frameIndex === undefined ||
          !player.current?.paused ||
          seeking.current))
    )
      return;
    const next = change(history);
    if (next === history) return;
    if (video && frameIndex !== undefined) {
      setVideoHistories((current) => ({ ...current, [frameIndex]: next }));
      setPrompts(replaceFramePrompt(prompts, frameIndex, next.points));
    } else setImageHistory(next);
    invalidatePreview();
  }
  function updatePoints(next: Point[]) {
    changeHistory((current) => editPoints(current, next));
  }
  function mark(x: number, y: number, width: number, height: number) {
    if (busy || active.current) return;
    if (
      video &&
      (frameIndex === undefined || !player.current?.paused || seeking.current)
    )
      return;
    updatePoints(
      tool === "erase"
        ? erasePoint(points, x, y, width, height)
        : [
            ...points,
            {
              x: Math.max(0, Math.min(1, x)),
              y: Math.max(0, Math.min(1, y)),
              positive: tool === "keep",
            },
          ],
    );
  }
  const tooManyFrames = video && prompts.length > MAX_VIDEO_KEYFRAMES;
  const tooManyPoints = video
    ? prompts.some((prompt) => prompt.points.length > MAX_VIDEO_POINTS) ||
      points.length > MAX_VIDEO_POINTS
    : points.length > MAX_VIDEO_POINTS;
  const hasOversizePrompts = tooManyFrames || tooManyPoints;
  async function segment(signal: AbortSignal) {
    if (
      !file ||
      (!video && !frame) ||
      hasOversizePrompts ||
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
      setFrame(captureVideo());
      setMaskFrameIndex(frameIndex);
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
    pickerEpoch.current += 1;
    active.current?.abort();
    setMulti(next === "multi" ? { files: [] } : undefined);
    setFile(undefined);
    setSource("");
    setVideo(false);
    setVideoMetadata(undefined);
    restartVideoSession();
    restoreTimeline.current = undefined;
    setPrompts([]);
    resetPoints([]);
    setVideoUploadState(undefined);
    setUploadIssue("");
    imageDimensions.current = undefined;
    setName("");
    setNameIssue("");
    setTool("keep");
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
          {!mediaTypeAllowed(
            file.type,
            video ? policy.videoFileTypes : policy.imageFileTypes,
          )
            ? mediaFormatIssue(
                mediaTypesLabel(
                  video ? policy.videoFileTypes : policy.imageFileTypes,
                ),
              )
            : t("請選擇大於 0 且不超過 {0} 的檔案。", [
                (video ? policy.videoMaxBytes : policy.imageMaxBytes) /
                  1_000_000 +
                  " MB",
              ])}
        </p>
      )}
      <fieldset
        disabled={busy || !policy}
        className="generation-grid generation-media generation-comparison"
      >
        <div className="generation-name-bar">{nameField}</div>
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
              void selectMedia(files, append);
            }}
          />
          {source && !video && !frame && (
            <img
              draggable={false}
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
              event.preventDefault();
              event.dataTransfer.dropEffect =
                !busy && policy && event.dataTransfer.types.includes("Files")
                  ? "copy"
                  : "none";
            }}
            onDrop={(event) => {
              event.preventDefault();
              if (!busy && policy && event.dataTransfer.files.length)
                void selectMedia(Array.from(event.dataTransfer.files));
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
                  {mediaTypesLabel(allowedTypes)} ·{" "}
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
                {mediaMode !== "video" &&
                  policy?.imageFileTypes.some(
                    (type) => type.mimeType === "image/png",
                  ) && (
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
            ) : !video && frame ? (
              <div
                className="generation-photo"
                onDragStart={(event) => event.preventDefault()}
                data-tool={tool}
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
                    r.width,
                    r.height,
                  );
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    const r = e.currentTarget.getBoundingClientRect();
                    mark(0.5, 0.5, r.width, r.height);
                  }
                }}
              >
                <img
                  draggable={false}
                  src={frame}
                  alt={t("待建模的取景畫面")}
                />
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
              <div
                className="generation-photo generation-video-photo"
                onDragStart={(event) => event.preventDefault()}
                data-tool={tool}
                data-markable={!playing && frameIndex !== undefined}
                style={
                  { "--frame-aspect": String(aspect) } as React.CSSProperties
                }
                role="button"
                tabIndex={busy || playing || frameIndex === undefined ? -1 : 0}
                aria-label={annotationCopy(3)}
                onClick={(event) => {
                  if (player.current && !player.current.paused) {
                    player.current.pause();
                    return;
                  }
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
                <video
                  draggable={false}
                  key={source}
                  ref={player}
                  src={source}
                  muted
                  playsInline
                  preload="auto"
                  data-testid="source-video"
                  onPlay={() => {
                    // Playback supersedes an unfinished paused seek. Marking
                    // resumes only from the next actual presented frame.
                    if (pendingSeek.current) lastPTS.current = undefined;
                    pendingSeek.current = undefined;
                    seeking.current = false;
                    setPlaying(true);
                    setFrameIndex(undefined);
                  }}
                  onPause={() => {
                    setPlaying(false);
                    syncFrame.current();
                  }}
                  onEnded={() => {
                    setPlaying(false);
                    syncFrame.current();
                  }}
                  onSeeking={(event) => {
                    if (player.current !== event.currentTarget) return;
                    beginSeek(event.currentTarget.currentTime);
                    // Chromium may dispatch seeking after a new frame has
                    // already reached the compositor and seeked is imminent.
                    if (!event.currentTarget.seeking) syncFrame.current();
                  }}
                  onSeeked={(event) => {
                    if (player.current !== event.currentTarget) return;
                    if (pendingSeek.current)
                      pendingSeek.current.completedAt = performance.now();
                    syncFrame.current();
                  }}
                  onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
                  onLoadedMetadata={(e) => {
                    setVideoMetadata({
                      source,
                      duration: e.currentTarget.duration,
                    });
                    if (
                      e.currentTarget.videoWidth &&
                      e.currentTarget.videoHeight
                    )
                      setAspect(
                        e.currentTarget.videoWidth /
                          e.currentTarget.videoHeight,
                      );
                  }}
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
                {!playing &&
                  frameIndex !== undefined &&
                  points.map((point, index) => (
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
            ) : (
              <RobotLoading label={t("正在讀取素材…")} />
            )}
            {!video && frame && (
              <MediaEnlarge
                src={frame}
                label={t("待建模的取景畫面")}
                points={points}
              />
            )}
            {video &&
              source &&
              duration !== undefined &&
              Number.isFinite(duration) &&
              duration > 0 && (
                <MediaEnlarge
                  src={source}
                  label={t("現場照片或影片")}
                  video={player}
                />
              )}
          </div>
          {video && (
            <>
              <div className="generation-controls generation-video-controls">
                <button
                  type="button"
                  data-testid="video-play-pause"
                  disabled={!timelineReady}
                  aria-label={annotationCopy(playing ? 2 : 1)}
                  onClick={() => {
                    const el = player.current;
                    if (!el) return;
                    if (el.paused)
                      void el.play().catch(() => setIssue(t("影片無法讀取。")));
                    else el.pause();
                  }}
                >
                  {playing ? (
                    <Pause aria-hidden="true" />
                  ) : (
                    <Play aria-hidden="true" />
                  )}
                  {annotationCopy(playing ? 2 : 1)}
                </button>
                <input
                  aria-label={t("選擇影片幀")}
                  data-testid="video-timeline"
                  className="generation-timeline"
                  type="range"
                  min={0}
                  max={duration || 0}
                  step={0.001}
                  value={time}
                  disabled={
                    !timelineReady || !duration || !Number.isFinite(duration)
                  }
                  onChange={(e) => {
                    const el = player.current;
                    if (!el) return;
                    el.pause();
                    const next = Number(e.target.value);
                    if (next !== el.currentTime) {
                      beginSeek(next);
                      el.currentTime = next;
                    }
                    setTime(next);
                  }}
                />
                <span className="video-time">
                  {time.toFixed(1)} / {(duration ?? 0).toFixed(1)} s
                </span>
              </div>
              {videoUploadState === "loading" && (
                <div className="generation-video-upload-status">
                  <RobotLoading compact label={annotationCopy(4)} />
                </div>
              )}
              {videoUploadState === "failed" && (
                <div className="generation-preview-error">
                  {uploadIssue && <p role="alert">{uploadIssue}</p>}
                  <button
                    type="button"
                    disabled={!validVideo}
                    onClick={() => setUploadRetry((i) => i + 1)}
                  >
                    {annotationCopy(6)}
                  </button>
                </div>
              )}
              {session && !playing && frameIndex === undefined && (
                <div className="generation-video-upload-status">
                  <RobotLoading compact label={t("正在讀取素材…")} />
                </div>
              )}
              {session && (
                <p className="video-frame-status" aria-live="polite">
                  {frameIndex !== undefined && (
                    <span data-testid="current-video-frame">
                      {frameIndex + 1}/{session.frameCount}
                    </span>
                  )}
                  <span>
                    {videoPromptUi[locale][0]
                      .replace("{0}", String(prompts.length))
                      .replace("{1}", String(MAX_VIDEO_KEYFRAMES))}
                  </span>
                </p>
              )}
            </>
          )}
          <p>{video ? annotationCopy(3) : annotationCopy(7)}</p>
          <div className="generation-controls">
            <PointToolbar
              tool={tool}
              onTool={setTool}
              history={history}
              disabled={video ? playing || frameIndex === undefined : !frame}
              onUndo={() => changeHistory(undoPoints)}
              onRedo={() => changeHistory(redoPoints)}
            />
            <button
              type="button"
              disabled={
                !(video ? frameIndex !== undefined && !playing : frame) ||
                !points.length
              }
              onClick={() => updatePoints([])}
            >
              {t("清空標記")}
            </button>
            <button
              type="button"
              className="primary generation-segment"
              disabled={
                (video
                  ? frameIndex === undefined || playing || !session
                  : !frame) ||
                hasOversizePrompts ||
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
          {tooManyFrames && <p role="alert">{videoPromptUi[locale][1]}</p>}
          {tooManyPoints && (
            <p role="alert">
              {annotationCopy(5, MAX_VIDEO_POINTS)}
              {video &&
                prompts.some(
                  (prompt) => prompt.points.length > MAX_VIDEO_POINTS,
                ) && (
                  <>
                    {" "}
                    ·{" "}
                    {prompts
                      .filter(
                        (prompt) => prompt.points.length > MAX_VIDEO_POINTS,
                      )
                      .map(
                        (prompt) =>
                          `${prompt.frameIndex + 1} (${prompt.points.length})`,
                      )
                      .join(", ")}
                  </>
                )}
            </p>
          )}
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
                if (file && !busy) {
                  restartVideoSession();
                  setUploadRetry((i) => i + 1);
                }
              }}
            />
          )}
        </div>
        <div className="generation-panel">
          <div className="generation-head generation-review-head">
            <h2>{t("2. 核對醒目標示區域")}</h2>
          </div>
          <div className="generation-stage mask-stage" data-has-frame={!!frame}>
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
              {mask && maskFrameIndex !== undefined && (
                <p>
                  {t("分割預覽")} · {maskFrameIndex + 1}/{session?.frameCount}
                </p>
              )}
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
                    <div className="media-inspectable">
                      <video
                        ref={maskedPlayer}
                        draggable={false}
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
                      {readyVideoPreview && (
                        <MediaEnlarge
                          src={previewEntry.url}
                          label={t("核對遮罩追蹤效果")}
                          video={maskedPlayer}
                        />
                      )}
                    </div>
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
