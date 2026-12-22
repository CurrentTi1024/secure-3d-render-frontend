import { useEffect, useRef, useState } from "react";
import { Send } from "lucide-react";
import { t } from "../../i18n/locale";
import { ModelNameField } from "../../shared/ModelNameField";
import { workshopPath } from "../../shared/workshop-path";
import { postWorkshop } from "../../shared/stage-http";
import {
  imageSegment,
  videoUpload,
  videoSegment,
  videoPropagate,
  videoMasks,
  closeVideo,
  createMediaJob,
  frameForTime,
  mediaIssue,
  nameSuffix,
  type Point,
  type ImageSelection,
  type VideoSession,
  type VideoHit,
  type VideoSelection,
  type MaskBatch,
} from "./media-v23";
import "./generation.css";

function useRequestKey() {
  const state = useRef<{ key: string; id: string }>();
  return (key: string) => {
    if (state.current?.key !== key)
      state.current = { key, id: crypto.randomUUID() };
    return state.current.id;
  };
}
const png = (value: string) => `data:image/png;base64,${value}`;
const accepted =
  "image/png,image/jpeg,video/mp4,video/webm,.png,.jpg,.jpeg,.mp4,.webm";
export function GenerateV23({
  mode,
  teamId,
  onSubmitted,
  intent,
}: {
  mode: "image" | "text";
  teamId?: string;
  onSubmitted: () => void;
  intent?: "arm" | "tool";
}) {
  const [name, setName] = useState("");
  const [prompt, setPrompt] = useState("");
  const [file, setFile] = useState<File>();
  const [source, setSource] = useState("");
  const [video, setVideo] = useState(false);
  const [frame, setFrame] = useState("");
  const [aspect, setAspect] = useState(1);
  const [frameIndex, setFrameIndex] = useState<number>();
  const [positive, setPositive] = useState(true);
  const [points, setPoints] = useState<Point[]>([]);
  const [mask, setMask] = useState<ImageSelection>();
  const [session, setSession] = useState<VideoSession>();
  const [hit, setHit] = useState<VideoHit>();
  const [selection, setSelection] = useState<VideoSelection>();
  const [batch, setBatch] = useState<MaskBatch>();
  const [busy, setBusy] = useState(false);
  const [maskPending, setMaskPending] = useState(false);
  const imageDimensions = useRef<{ width: number; height: number }>();
  const [issue, setIssue] = useState("");
  const [timelineReady, setTimelineReady] = useState(false);
  const [time, setTime] = useState(0);
  const active = useRef<AbortController>();
  const input = useRef<HTMLInputElement>(null);
  const player = useRef<HTMLVideoElement>(null);
  const alive = useRef(true);
  const firstPTS = useRef<number>();
  const lastPTS = useRef<number>();
  const seeking = useRef(false);
  const sessionRef = useRef<VideoSession>();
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
      if (sessionRef.current) void closeVideo(sessionRef.current.videoId);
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
  async function run(fn: (signal: AbortSignal) => Promise<void>) {
    if (active.current) return;
    const c = new AbortController();
    active.current = c;
    setBusy(true);
    setIssue("");
    try {
      await fn(c.signal);
    } catch (error) {
      if (!c.signal.aborted && alive.current)
        setIssue(error instanceof Error ? error.message : "Request failed.");
    } finally {
      if (active.current === c) {
        active.current = undefined;
        if (alive.current) setBusy(false);
      }
    }
  }
  function resetPoints(next: Point[]) {
    setPoints(next);
    setMask(undefined);
    setSelection(undefined);
    setBatch(undefined);
    setIssue("");
  }
  function choose(next: File) {
    const isVideo =
      /^video\//.test(next.type) || /\.(mp4|webm)$/i.test(next.name);
    const error = mediaIssue(next, isVideo);
    if (error) {
      setIssue(error);
      return;
    }
    if (!/\.(png|jpe?g|mp4|webm)$/i.test(next.name)) {
      setIssue("Unsupported image or video format.");
      return;
    }
    if (sessionRef.current) {
      void closeVideo(sessionRef.current.videoId);
      sessionRef.current = undefined;
    }
    setMaskPending(false);
    imageDimensions.current = undefined;
    setSession(undefined);
    setHit(undefined);
    setFrame("");
    setFrameIndex(undefined);
    setTime(0);
    setTimelineReady(false);
    firstPTS.current = undefined;
    lastPTS.current = undefined;
    seeking.current = false;
    sourceKey.current = crypto.randomUUID();
    setFile(next);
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
        throw new Error(
          "Wait until the requested video frame is displayed, or transcode the video.",
        );
      el.pause();
      const index = frameForTime(session, firstPTS.current, lastPTS.current);
      if (el.videoWidth !== session.width || el.videoHeight !== session.height)
        throw new Error(
          "Video display orientation or dimensions differ. Please transcode the video.",
        );
      const c = document.createElement("canvas");
      c.width = el.videoWidth;
      c.height = el.videoHeight;
      const context = c.getContext("2d");
      if (!context) throw new Error("Video frame unavailable.");
      context.drawImage(el, 0, 0);
      setFrameIndex(index);
      setAspect(c.width / c.height);
      setFrame(c.toDataURL("image/jpeg", 0.88));
      resetPoints([]);
    } catch (error) {
      setIssue((error as Error).message);
    }
  }
  function mark(x: number, y: number) {
    if (busy || maskPending || points.length >= 64) return;
    resetPoints([
      ...points,
      {
        x: Math.max(0, Math.min(1, x)),
        y: Math.max(0, Math.min(1, y)),
        positive,
      },
    ]);
  }
  async function prepareVideo(signal: AbortSignal) {
    if (!file || !video) return;
    const value = await videoUpload(file, uploadKey(sourceKey.current), signal);
    if (signal.aborted || !alive.current) {
      void closeVideo(value.videoId);
      return;
    }
    sessionRef.current = value;
    setSession(value);
    setHit(undefined);
  }
  async function segment(signal: AbortSignal) {
    if (!file || !frame || !points.some((p) => p.positive)) return;
    if (video) {
      if (!session || frameIndex === undefined)
        throw new Error("Prepare the video and select a displayed frame.");
      const key = JSON.stringify([
        sourceKey.current,
        frameIndex,
        hit?.revision ?? 0,
        points,
      ]);
      setMaskPending(true);
      const next = await videoSegment(
        session,
        points,
        frameIndex,
        maskKey(key),
        hit,
        signal,
      );
      if (!signal.aborted) {
        setMaskPending(false);
        setHit(next);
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
      if (!signal.aborted) {
        if (
          value.width !== imageDimensions.current?.width ||
          value.height !== imageDimensions.current?.height
        )
          throw Error(
            "Image display orientation or dimensions differ. Please select a corrected image.",
          );
        setMask(value);
      }
    }
  }
  async function propagate(signal: AbortSignal) {
    if (!session || !hit || !mask) return;
    const value = await videoPropagate(
      session,
      hit,
      propagationKey(`${session.videoId}:${hit.objectId}:${hit.revision}`),
      signal,
    );
    if (!signal.aborted) {
      setSelection(value);
      setBatch(undefined);
    }
  }
  async function submit(signal: AbortSignal) {
    const normalized = nameSuffix(name);
    if (mode === "text") {
      if (!prompt.trim()) throw new Error("Describe the requested model.");
      await postWorkshop(
        "job/text-create",
        {
          requestId: createKey(
            JSON.stringify(["text", normalized, prompt.trim()]),
          ),
          name: normalized,
          prompt: prompt.trim(),
        },
        { signal, teamId },
      );
    } else {
      const frozen = video ? selection : mask;
      if (!file || !frozen)
        throw new Error("Confirm the target mask before submission.");
      const key = JSON.stringify([
        sourceKey.current,
        normalized,
        video ? "video" : "image",
        frozen,
      ]);
      const result = await createMediaJob(
        file,
        video ? "video" : "image",
        normalized,
        frozen,
        createKey(key),
        teamId,
        signal,
      );
      if (result.phase === "upload_failed" || result.phase === "uploading")
        throw new Error("Upload is not confirmed. Retry the same submission.");
    }
    if (!signal.aborted) {
      if (sessionRef.current) {
        void closeVideo(sessionRef.current.videoId);
        sessionRef.current = undefined;
      }
      onSubmitted();
    }
  }
  const nameField = (
    <ModelNameField
      fieldClass="generation-field"
      prefix="SINGLE-"
      suffixLimit={128}
      value={name}
      onChange={setName}
      placeholder={t("例如：晶圓機台")}
    />
  );
  return (
    <div className="generation-page">
      <div className="workshop-page-head">
        <h1>{t(mode === "image" ? "從照片或影片建模" : "用文字描述模型")}</h1>
        <p>
          {t(
            mode === "image"
              ? "選擇素材、標記目標並確認後送出。"
              : "先描述用途與大致外形。",
          )}
        </p>
      </div>
      <fieldset
        disabled={busy}
        className={`generation-grid ${mode === "image" ? "generation-media" : "generation-text"}`}
      >
        {mode === "image" ? (
          <>
            <div className="generation-panel">
              <div className="generation-head">
                <h2>{t("1. 上傳素材，選取目標")}</h2>
                <button type="button" onClick={() => input.current?.click()}>
                  {t("上傳圖片／影片")}
                </button>
              </div>
              <input
                hidden
                type="file"
                ref={input}
                accept={accepted}
                aria-label={t("現場照片或影片")}
                onChange={(event) => {
                  const f = event.currentTarget.files?.[0];
                  event.currentTarget.value = "";
                  if (f) choose(f);
                }}
              />
              {source && !video && !frame && (
                <img
                  hidden
                  src={source}
                  alt=""
                  onLoad={(e) => captureImage(e.currentTarget)}
                  onError={() => setIssue("Image cannot be decoded.")}
                />
              )}
              <div className="generation-stage photo-stage">
                {!source ? (
                  <div className="generation-empty">
                    <strong>{t("還沒選照片或影片")}</strong>
                    <button
                      type="button"
                      onClick={() =>
                        void run(async (signal) => {
                          const response = await fetch(
                            workshopPath("/demo/cleanroom-sample.png"),
                            { signal },
                          );
                          if (!response.ok)
                            throw new Error("Sample unavailable.");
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
                    onError={() => setIssue("Video cannot be decoded.")}
                  />
                ) : (
                  <p role="status">{t("正在讀取素材…")}</p>
                )}
              </div>
              {video && (
                <div className="generation-controls generation-video-controls">
                  {!session ? (
                    <button
                      type="button"
                      onClick={() => void run(prepareVideo)}
                    >
                      {t("準備影片")}
                    </button>
                  ) : (
                    <span>{session.frameCount} frames</span>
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
                        {t("擷取目前畫面")}
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        if (maskPending) return;
                        lastPTS.current = undefined;
                        setFrame("");
                        setFrameIndex(undefined);
                        resetPoints([]);
                      }}
                    >
                      {t("重新選擇影片幀")}
                    </button>
                  )}
                </div>
              )}
              <div className="generation-controls">
                <button
                  type="button"
                  aria-pressed={positive}
                  onClick={() => setPositive(true)}
                >
                  {t("+ 保留")}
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
                  disabled={maskPending}
                  onClick={() => resetPoints([])}
                >
                  {t("清除標記")}
                </button>
                <button
                  type="button"
                  disabled={!frame || !points.some((p) => p.positive)}
                  onClick={() => void run(segment)}
                >
                  {t("分割預覽")}
                </button>
              </div>
            </div>
            <div className="generation-panel">
              <h2>{t("2. 檢查目標預覽與命名")}</h2>
              {nameField}
              <h3 className="generation-mask-label">{t("分割預覽")}</h3>
              <div
                className="generation-stage mask-stage"
                data-has-frame={!!frame}
                style={{ "--mask-aspect": aspect } as React.CSSProperties}
              >
                {mask ? (
                  <div className="generation-mask">
                    <img src={frame} alt="" />
                    <img
                      src={png(mask.maskBase64)}
                      alt={t("由後端產生的分割預覽")}
                    />
                  </div>
                ) : (
                  <small>{t("至少加入一個保留點")}</small>
                )}
              </div>
              {video && mask && (
                <>
                  <button type="button" onClick={() => void run(propagate)}>
                    {t("追蹤影片")}
                  </button>
                  {selection && <p role="status">16 {t("個有效影格")}</p>}
                  {selection && (
                    <button
                      type="button"
                      onClick={() =>
                        void run(async (signal) => {
                          if (session && hit) {
                            const data = await videoMasks(
                              session,
                              hit,
                              batch?.nextStart ?? 0,
                              4,
                              signal,
                            );
                            if (!signal.aborted) setBatch(data);
                          }
                        })
                      }
                    >
                      {t("查看追蹤影格")}
                    </button>
                  )}
                  {batch && (
                    <div className="generation-controls">
                      {batch.items.map((m) => (
                        <img
                          key={m.frameIndex}
                          src={png(m.maskBase64)}
                          alt={`Frame ${m.frameIndex}`}
                          width={64}
                        />
                      ))}
                    </div>
                  )}
                </>
              )}
              {maskPending && (
                <p role="status">
                  Retry the same segmentation request or select a new video.
                </p>
              )}
              {issue && <p role="alert">{issue}</p>}
              <button
                className="primary"
                type="button"
                disabled={!name.trim() || !(video ? selection : mask)}
                onClick={() => void run(submit)}
              >
                <Send />
                {t("確認目標並送出")}
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="generation-panel">
              <h2>{t("想建立什麼？")}</h2>
              {nameField}
              <label className="generation-field">
                {t("描述")}
                <textarea
                  maxLength={16000}
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder={t("例如：設計一個晶圓夾爪，寬度約 300 mm")}
                />
              </label>
              {maskPending && (
                <p role="status">
                  Retry the same segmentation request or select a new video.
                </p>
              )}
              {issue && <p role="alert">{issue}</p>}
              <button
                className="primary"
                type="button"
                disabled={!name.trim() || !prompt.trim()}
                onClick={() => void run(submit)}
              >
                <Send />
                {t("送出產生任務")}
              </button>
            </div>
            <div className="generation-panel">
              <h2>{t("描述範例")}</h2>
              <div className="generation-stage example-stage">
                <img
                  src={workshopPath(`/demo/text-${intent ?? "generic"}.png`)}
                  alt={t("設計示意")}
                />
              </div>
              <p>{t("描述用途、尺寸、結構與安裝方式。")}</p>
              <small className="generation-tag">{t("範例 · 非產生結果")}</small>
            </div>
          </>
        )}
      </fieldset>
      {busy && <p role="status">{t("處理中")}</p>}
    </div>
  );
}
