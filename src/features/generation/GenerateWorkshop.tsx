import { randomRequestId } from "../../shared/browser-crypto";
import { useEffect, useRef, useState } from "react";
import { Send } from "lucide-react";
import { locale, t } from "../../i18n/locale";
import { promptCheckMessages } from "../../i18n/prompt-check";
import { PromptQualityStatus, type PromptQuality } from "./PromptQualityStatus";
import { ModelNameField } from "../../shared/ModelNameField";
import { workshopPath } from "../../shared/workshop-path";
import { issueCopy } from "../../shared/issue-copy";
import { QueueRequestError } from "../../shared/stage-http";
import { queueClient } from "./queue-client";
import { validateTextPrompt } from "./text-prompt";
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
} from "./media";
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
const png = (value: string) => `data:image/png;base64,${value}`;
const accepted =
  "image/png,image/jpeg,video/mp4,video/webm,.png,.jpg,.jpeg,.mp4,.webm";
export function GenerateWorkshop({
  mode,
  teamId,
  expectedWorkspaceId,
  onSubmitted,
  intent,
  onBusy,
}: {
  mode: "image" | "text";
  teamId?: string;
  expectedWorkspaceId?: string;
  onSubmitted: () => void;
  intent?: "arm" | "tool";
  onBusy?: (busy: boolean) => void;
}) {
  const [name, setName] = useState("");
  const [nameIssue, setNameIssue] = useState("");
  const nameInput = useRef<HTMLInputElement>(null);
  const [prompt, setPrompt] = useState("");
  const [quality, setQuality] = useState<PromptQuality>();
  const promptCopy = promptCheckMessages[locale];
  const textPrompt = validateTextPrompt(prompt);
  const rejected =
    quality?.phase === "rejected" && quality.prompt === textPrompt.value;
  function updatePrompt(next: string) {
    setPrompt(next);
    if (
      quality?.phase !== "rejected" ||
      quality.prompt !== validateTextPrompt(next).value
    )
      setQuality(undefined);
  }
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
          sessionRef.current
        )
          restartVideoSession();
        if (isDuplicateName(error)) {
          setNameIssue((error as QueueRequestError).message);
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
    setPoints(next);
    setMask(undefined);
    setSelection(undefined);
    setBatch(undefined);
    setIssue("");
  }
  function restartVideoSession() {
    if (sessionRef.current) void closeVideo(sessionRef.current.videoId);
    sessionRef.current = undefined;
    sourceKey.current = randomRequestId();
    setSession(undefined);
    setHit(undefined);
    setFrame("");
    setFrameIndex(undefined);
    setTime(0);
    setTimelineReady(false);
    firstPTS.current = undefined;
    lastPTS.current = undefined;
    seeking.current = false;
    setMaskPending(false);
    resetPoints([]);
  }
  function choose(next: File) {
    const isVideo =
      /^video\//.test(next.type) || /\.(mp4|webm)$/i.test(next.name);
    const error = mediaIssue(next, isVideo);
    if (error) {
      setIssue(
        t("請選擇大於 0 且不超過 {0} 的檔案。", [
          isVideo ? "200 MB" : "20 MiB",
        ]),
      );
      return;
    }
    if (!/\.(png|jpe?g|mp4|webm)$/i.test(next.name)) {
      setIssue(t("請選擇有效的 PNG、JPEG、MP4 或 WebM 檔案。"));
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
    sourceKey.current = randomRequestId();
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
      resetPoints([]);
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
        throw new Error(t("選擇影片幀"));
      const key = JSON.stringify([
        sourceKey.current,
        frameIndex,
        hit?.revision ?? 0,
        points,
      ]);
      setSelection(undefined);
      setBatch(undefined);
      setMask(undefined);
      setMaskPending(true);
      let next: VideoHit;
      try {
        next = await videoSegment(
          session,
          points,
          frameIndex,
          maskKey(key),
          hit,
          signal,
        );
      } catch (error) {
        if (
          !signal.aborted &&
          error instanceof QueueRequestError &&
          error.code === 409 &&
          error.message === "Mask revision changed."
        )
          restartVideoSession();
        throw error;
      }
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
          throw Error(t("圖片方向或尺寸不符，請重新選擇素材。"));
        setMask(value);
      }
    }
  }
  async function propagate(signal: AbortSignal) {
    if (!session || !hit || !mask) return;
    setSelection(undefined);
    setBatch(undefined);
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
    if (mode === "text") {
      const validated = validateTextPrompt(prompt);
      if (validated.issue) throw new Error(t(validated.issue));
      if (rejected) return;
      setQuality({ phase: "checking" });
      try {
        const result = await queueClient(
          teamId,
          expectedWorkspaceId,
        ).submitText(
          createKey(JSON.stringify(["text", normalized, validated.value])),
          normalized,
          validated.value,
          locale,
          signal,
        );
        if (signal.aborted) return;
        if ("passed" in result) {
          setQuality({
            phase: "rejected",
            prompt: validated.value,
            feedback: result.feedback,
          });
          return;
        }
        setQuality({ phase: "accepted" });
        await new Promise((resolve) => setTimeout(resolve, 350));
      } catch (error) {
        if (!signal.aborted)
          setQuality(
            isDuplicateName(error) ? undefined : { phase: "unavailable" },
          );
        throw error;
      }
    } else {
      const frozen = video ? selection : mask;
      if (
        !file ||
        !frozen ||
        (video &&
          (!hit ||
            !selection ||
            selection.revision !== hit.revision ||
            selection.objectId !== hit.objectId ||
            maskPending))
      )
        throw new Error(t("請先標記要保留的設備，並核對分割預覽。"));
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
        expectedWorkspaceId,
      );
      if (result.phase === "upload_failed" || result.phase === "uploading")
        throw new Error(t("尚未確認上傳，請重試同一筆送出。"));
    }
    if (!signal.aborted) {
      if (sessionRef.current) {
        void closeVideo(sessionRef.current.videoId);
        sessionRef.current = undefined;
      }
      onSubmitted();
    }
  }
  const examplePrompt =
    intent === "arm"
      ? t(
          "產生一臺用于晶圓機臺上下料的六軸機械手臂，保留底座、各關節和末端安裝法蘭，末端預留夾爪接口。",
        )
      : intent === "tool"
        ? t(
            "設計 300 mm 晶圓用雙指邊緣夾爪。夾指只接觸晶圓外緣。保留圓形安裝法蘭，包絡寬度按 325 mm 校正。",
          )
        : t("做一個放晶圓的支架，底座約 300 mm 寬，四角預留安裝孔。");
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
        <p id="generation-name-issue" role="alert">
          {nameIssue}
        </p>
      )}
    </>
  );
  return (
    <div className="generation-page">
      <div className="workshop-page-head">
        <h1>{t(mode === "image" ? "用照片或影片做模型" : "用文字做模型")}</h1>
        <p>
          {t(
            mode === "image"
              ? "上傳一張圖，或者從影片選一幀。點一下要建模的設備，再送出。"
              : "先寫用途和大概形狀。知道尺寸再填，不需要會寫專業提示詞。",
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
                <h2>{t("1. 上傳素材，選取設備")}</h2>
                <button type="button" onClick={() => input.current?.click()}>
                  {t("上傳圖片或影片")}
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
                  onError={() => setIssue(t("圖片無法讀取。"))}
                />
              )}
              <div className="generation-stage photo-stage">
                {!source ? (
                  <div className="generation-empty">
                    <strong>{t("還沒選照片或影片")}</strong>
                    <p>{t("先上傳素材，或試一張潔凈室示意圖。")}</p>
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
                    onError={() => setIssue(t("影片無法讀取。"))}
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
                    <span>{t("{0} 個影格", [session.frameCount])}</span>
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
                        if (maskPending) {
                          restartVideoSession();
                          return;
                        }
                        lastPTS.current = undefined;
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
                  disabled={maskPending}
                  onClick={() => resetPoints([])}
                >
                  {t("清空標記")}
                </button>
                <button
                  type="button"
                  className="primary generation-segment"
                  disabled={!frame || !points.some((p) => p.positive)}
                  onClick={() => void run(segment)}
                >
                  {t("分割預覽")}
                </button>
              </div>
            </div>
            <div className="generation-panel">
              <h2>{t("2. 核對醒目標示區域")}</h2>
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
                      alt={t("服務端產生的分割預覽")}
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
                  {selection && (
                    <p role="status">{t("{0} 個有效影格", [16])}</p>
                  )}
                  {selection && (
                    <button
                      type="button"
                      disabled={!!batch && batch.nextStart === undefined}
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
                          alt={t("影格 {0}", [m.frameIndex])}
                          width={64}
                        />
                      ))}
                    </div>
                  )}
                </>
              )}
              {maskPending && (
                <p role="status">
                  {t("請重試同一筆分割要求，或重新選擇影片。")}
                </p>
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
                  !(video
                    ? selection &&
                      hit &&
                      selection.revision === hit.revision &&
                      selection.objectId === hit.objectId &&
                      !maskPending
                    : mask)
                }
                onClick={submitWithValidation}
              >
                <Send />
                {t("確認目標並送出")}
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="generation-panel">
              <h2>{t("你想做什么？")}</h2>
              {nameField}
              <label className="generation-field">
                {t("描述")}
                <textarea
                  aria-invalid={!!prompt && !!textPrompt.issue}
                  value={prompt}
                  onChange={(e) => updatePrompt(e.target.value)}
                  placeholder={t("例如：做一個放晶圓的支架，底座約 300 mm 寬")}
                />
              </label>
              {prompt && textPrompt.issue && (
                <p role="alert">{t(textPrompt.issue)}</p>
              )}
              {quality && <PromptQualityStatus status={quality} />}
              <button
                type="button"
                className="generation-link generation-fill"
                onClick={() => {
                  updatePrompt(examplePrompt);
                  if (!name.trim())
                    setName(
                      intent === "arm"
                        ? t("六軸機械手臂")
                        : intent === "tool"
                          ? t("晶圓邊緣夾爪")
                          : t("自定義零件"),
                    );
                }}
              >
                {t("填入範例")}
              </button>
              {maskPending && (
                <p role="status">
                  {t("請重試同一筆分割要求，或重新選擇影片。")}
                </p>
              )}
              {issue && <p role="alert">{issue}</p>}
              <button
                className="primary generation-submit"
                type="button"
                disabled={!!textPrompt.issue || rejected}
                onClick={submitWithValidation}
              >
                <Send />
                {promptCopy[0]}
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
              <p>
                {t(
                  "建議先寫主體，再寫尺寸和相對位置。產生後核對尺寸，確認無誤再儲存。",
                )}
              </p>
              <small className="generation-tag">{t("範例 · 非產生結果")}</small>
            </div>
          </>
        )}
      </fieldset>
      {busy && mode === "image" && <p role="status">{t("處理中")}</p>}
    </div>
  );
}
