import { MediaEnlarge } from "../../shared/MediaEnlarge";
import { RobotLoading } from "../../shared/RobotRunner";
import { workshopPath } from "../../shared/workshop-path";
import { locale, t } from "../../i18n/locale";
import { promptCheckMessages } from "../../i18n/prompt-check";
import { PromptQualityStatus, type PromptQuality } from "./PromptQualityStatus";
import { Send } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { RequestFn } from "../../shared/types";
import { prefixedModelName } from "../../shared/model-names";
import { ModelNameField } from "../../shared/ModelNameField";
import { uid } from "../../shared/workshop-flow";
import { previewFixtureKind, previewFixtureNote } from "./preview-fixture";
import { validateTextPrompt } from "./text-prompt";
import "./generation.css";
import { annotationCopy } from "../../i18n/annotation";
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

type Point = { x: number; y: number; positive: boolean };
type Mask = { mask: string; preview: string };
type Source = { url: string; name: string; video: boolean; local: boolean };
export type GenerateArtwork = {
  samplePhoto: string;
  textTool: string;
  imageName: string;
};

type Props = {
  mode: "image" | "text";
  intent?: "arm" | "tool";
  request: RequestFn;
  onSubmitted: () => void;
  artwork?: GenerateArtwork;
};
const types = ["image/png", "image/jpeg", "video/mp4", "video/webm"];
const accept = types.join(",");
const asset = (name: string) => workshopPath(`/demo/${name}`);
const examples = {
  generic: [
    t("矩形底座"),
    t("做一個放晶圓的支架，底座約 300 mm 寬，四角預留安裝孔。"),
    t("自定義零件"),
  ],
  arm: [
    t("六軸機械手臂與末端法蘭"),
    t(
      "產生一臺用于晶圓機臺上下料的六軸機械手臂，保留底座、各關節和末端安裝法蘭，末端預留夾爪接口。",
    ),
    t("六軸機械手臂"),
  ],
  tool: [
    t("300 mm 晶圓邊緣夾爪"),
    t(
      "設計 300 mm 晶圓用雙指邊緣夾爪。夾指只接觸晶圓外緣。保留圓形安裝法蘭，包絡寬度按 325 mm 校正。",
    ),
    t("晶圓邊緣夾爪"),
  ],
};

function mediaType(file: File) {
  if (file.type) return types.includes(file.type) ? file.type : "";
  const ext = /\.([a-z0-9]+)$/i.exec(file.name)?.[1].toLowerCase();
  const fromExtension: Record<string, string> = {
    png: "image/png",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    mp4: "video/mp4",
    webm: "video/webm",
  };
  return ext && Object.hasOwn(fromExtension, ext) ? fromExtension[ext] : "";
}

export function GeneratePage({
  mode,
  intent,
  request,
  onSubmitted,
  artwork,
}: Props) {
  const media = mode === "image";
  const example = examples[intent ?? "generic"];
  const [name, setName] = useState(
    media ? (artwork?.imageName ?? t("機臺重建")) : example[2],
  );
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
  const [source, setSource] = useState<Source>();
  const [frame, setFrame] = useState("");
  const [seconds, setSeconds] = useState(0);
  const [duration, setDuration] = useState(0);
  const [frameAspect, setFrameAspect] = useState(1);
  const [history, setHistory] = useState(pointHistory());
  const points = history.points;
  const [tool, setTool] = useState<PointTool>("keep");
  const [mask, setMask] = useState<Mask>();
  const [maskError, setMaskError] = useState("");
  const [retry, retryMask] = useState(0);
  const [maskBusy, setMaskBusy] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null),
    player = useRef<HTMLVideoElement>(null);
  const submitLock = useRef(false);
  const requestKey = useRef<{ signature: string; id: string }>();
  const mediaEpoch = useRef(0);
  const attemptedMask = useRef("");
  const hasPositive = points.some((point) => point.positive);
  const fixture = mask ? previewFixtureKind(mask.mask) : undefined;

  useEffect(
    () => () => {
      if (source?.local) URL.revokeObjectURL(source.url);
    },
    [source],
  );

  useEffect(() => {
    if (!frame || !hasPositive || maskBusy || points.length > MAX_VIDEO_POINTS)
      return;
    const epoch = mediaEpoch.current;
    const key = `${epoch}:${retry}`;
    if (attemptedMask.current === key) return;
    const timer = setTimeout(async () => {
      attemptedMask.current = key;
      setMaskBusy(true);
      setMaskError("");
      try {
        const next = await request<Mask>("segment", {
          frame: frame.slice("data:image/jpeg;base64,".length),
          points,
        });
        if (mediaEpoch.current === epoch) setMask(next);
      } catch (err) {
        if (mediaEpoch.current === epoch) setMaskError((err as Error).message);
      } finally {
        setMaskBusy(false);
      }
    }, 260);
    return () => clearTimeout(timer);
  }, [request, frame, points, hasPositive, maskBusy, retry]);

  function updateHistory(next: PointHistory) {
    if (history === next) return;
    mediaEpoch.current++;
    setHistory(next);
    setMask(undefined);
    setMaskError("");
    setError("");
  }
  function updatePoints(next: Point[]) {
    updateHistory(editPoints(history, next));
  }
  function addPoint(
    x: number,
    y: number,
    width: number,
    height: number,
    keep = tool === "keep",
  ) {
    if (!busy)
      updatePoints(
        tool === "erase"
          ? erasePoint(points, x, y, width, height)
          : [
              ...points,
              {
                x: Math.min(1, Math.max(0, x)),
                y: Math.min(1, Math.max(0, y)),
                positive: keep,
              },
            ],
      );
  }
  function resetMarks() {
    mediaEpoch.current++;
    setHistory(pointHistory());
    setMask(undefined);
    setMaskError("");
    setError("");
  }
  function selectSource(next: Source) {
    setSource(next);
    setFrame("");
    setSeconds(0);
    setDuration(0);
    setTool("keep");
    resetMarks();
  }

  function capture(el: HTMLImageElement | HTMLVideoElement) {
    const [width, height] =
      el instanceof HTMLVideoElement
        ? [el.videoWidth, el.videoHeight]
        : [el.naturalWidth, el.naturalHeight];
    if (!width || !height) {
      setError(t("素材尚未完成解碼。"));
      return;
    }
    try {
      const scale = Math.min(1, 1920 / Math.max(width, height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      const context = canvas.getContext("2d");
      if (!context) throw new Error(t("無法讀取畫面"));
      context.drawImage(el, 0, 0, canvas.width, canvas.height);
      setFrameAspect(canvas.width / canvas.height);
      setFrame(canvas.toDataURL("image/jpeg", 0.9));
      setTool("keep");
      resetMarks();
    } catch {
      setError(t("不能讀取當前畫面，請更換素材後重試。"));
    }
  }

  async function submit() {
    if (submitLock.current) return;
    const normalized = prefixedModelName(name, "SINGLE-");
    if (!normalized) {
      setError(t("請填寫模型名稱。"));
      return;
    }
    if (media && (!mask || fixture === "empty")) {
      setError(t("請先標記要保留的設備，並核對分割預覽。"));
      return;
    }
    if (!media && rejected) return;
    if (!media && textPrompt.issue) {
      setError(t(textPrompt.issue));
      return;
    }
    submitLock.current = true;
    setBusy(true);
    setError("");
    try {
      if (!media) {
        setQuality({ phase: "checking" });
        await new Promise((resolve) => setTimeout(resolve, 650));
      }
      const payload = {
        kind: mode,
        name: normalized,
        ...(media ? { mask: mask!.mask } : { prompt: textPrompt.value }),
      };
      const signature = JSON.stringify(payload);
      if (requestKey.current?.signature !== signature)
        requestKey.current = { signature, id: uid() };
      await request("generate", {
        ...payload,
        requestId: requestKey.current.id,
      });
      if (!media) {
        setQuality({ phase: "accepted" });
        await new Promise((resolve) => setTimeout(resolve, 350));
      }
      onSubmitted();
    } catch (err) {
      if (!media) setQuality({ phase: "unavailable" });
      setError((err as Error).message);
    } finally {
      submitLock.current = false;
      setBusy(false);
    }
  }

  const nameField = (
    <ModelNameField
      fieldClass="generation-field"
      prefix="SINGLE-"
      value={name}
      onChange={setName}
      placeholder={t("例如：晶圓機臺")}
    />
  );

  return (
    <div className="generation-page">
      <div className="workshop-page-head">
        <h1>{media ? t("用照片或影片做模型") : t("用文字做模型")}</h1>
        <p>
          {media
            ? t("上傳一張圖，或者從影片選一幀。點一下要建模的設備，再送出。")
            : t("先寫用途和大概形狀。知道尺寸再填，不需要會寫專業提示詞。")}
        </p>
      </div>
      <fieldset
        disabled={busy}
        className={`generation-grid ${media ? "generation-media" : "generation-text"}`}
      >
        {media ? (
          <>
            <div className="generation-panel">
              <div className="generation-head">
                <h2>{t("1. 上傳素材，選取設備")}</h2>
                <button onClick={() => input.current?.click()} type="button">
                  {t("上傳圖片或影片")}
                </button>
              </div>
              <input
                hidden
                type="file"
                ref={input}
                accept={accept}
                aria-label={t("現場照片或影片")}
                onChange={(e) => {
                  const file = e.currentTarget.files?.[0];
                  e.currentTarget.value = "";
                  if (!file) return;
                  const type = mediaType(file);
                  if (!type || !file.size) {
                    setError(t("請選擇有效的 PNG、JPEG、MP4 或 WebM 檔案。"));
                    return;
                  }
                  selectSource({
                    url: URL.createObjectURL(file),
                    name: file.name,
                    video: type.startsWith("video/"),
                    local: true,
                  });
                }}
              />
              {source && !source.video && (
                <img
                  draggable={false}
                  key={source.url}
                  hidden
                  src={source.url}
                  alt=""
                  onLoad={(e) => capture(e.currentTarget)}
                  onError={() => setError(t("圖片無法讀取。"))}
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
                        selectSource({
                          url:
                            artwork?.samplePhoto ??
                            asset("cleanroom-sample.png"),
                          name: t("潔凈室範例照片"),
                          video: false,
                          local: false,
                        })
                      }
                    >
                      {t("使用範例照片")}
                    </button>
                  </div>
                ) : frame ? (
                  <div
                    className="generation-photo"
                    onDragStart={(event) => event.preventDefault()}
                    data-tool={tool}
                    style={
                      {
                        "--frame-aspect": String(frameAspect),
                      } as React.CSSProperties
                    }
                    role="button"
                    aria-label={t("標註取景畫面（按 Enter 標記中心）")}
                    tabIndex={busy ? -1 : 0}
                    onClick={(e) => {
                      const rect = e.currentTarget.getBoundingClientRect();
                      addPoint(
                        (e.clientX - rect.left) / rect.width,
                        (e.clientY - rect.top) / rect.height,
                        rect.width,
                        rect.height,
                      );
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        const rect = e.currentTarget.getBoundingClientRect();
                        addPoint(0.5, 0.5, rect.width, rect.height);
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
                        aria-hidden="true"
                        className={point.positive ? "keep" : "exclude"}
                        style={{
                          left: point.x * 100 + "%",
                          top: point.y * 100 + "%",
                        }}
                      />
                    ))}
                  </div>
                ) : source.video ? (
                  <video
                    draggable={false}
                    key={source.url}
                    src={source.url}
                    ref={player}
                    controls
                    muted
                    preload="metadata"
                    onLoadedMetadata={(e) => {
                      const video = e.currentTarget;
                      setDuration(
                        Number.isFinite(video.duration) ? video.duration : 0,
                      );
                      if (seconds && Number.isFinite(video.duration))
                        video.currentTime = Math.min(seconds, video.duration);
                    }}
                    onTimeUpdate={(e) =>
                      setSeconds(e.currentTarget.currentTime)
                    }
                    onError={() => setError(t("影片無法讀取。"))}
                  />
                ) : error ? (
                  <p role="alert">{t("請重新選擇素材。")}</p>
                ) : (
                  <RobotLoading label={t("正在讀取素材…")} />
                )}
                {frame && (
                  <MediaEnlarge
                    src={frame}
                    label={t("待建模的取景畫面")}
                    points={points}
                  />
                )}
                {!frame && source?.video && duration > 0 && (
                  <MediaEnlarge
                    src={source.url}
                    label={t("現場照片或影片")}
                    video={player}
                  />
                )}
              </div>
              {source?.video && (
                <div className="generation-controls generation-video-controls">
                  {!frame && (
                    <label className="generation-field generation-timeline">
                      {t("選擇影片幀")}
                      <input
                        type="range"
                        min={0}
                        max={duration}
                        step={0.04}
                        value={Math.min(seconds, duration)}
                        disabled={!duration}
                        onChange={(e) => {
                          const t = Number(e.target.value);
                          if (player.current && Number.isFinite(t)) {
                            player.current.pause();
                            player.current.currentTime = t;
                            setSeconds(t);
                          }
                        }}
                      />
                    </label>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      if (frame) {
                        setFrame("");
                        resetMarks();
                      } else if (
                        player.current &&
                        !player.current.seeking &&
                        player.current.readyState >= 2
                      ) {
                        player.current.pause();
                        capture(player.current);
                      } else setError(t("等待影片畫面載入後再截取。"));
                    }}
                  >
                    {frame ? t("選擇其他影片幀") : t("截取當前幀")}
                  </button>
                </div>
              )}
              <p>{annotationCopy(7)}</p>
              <div className="generation-controls">
                <PointToolbar
                  tool={tool}
                  onTool={setTool}
                  history={history}
                  disabled={!frame || busy}
                  onUndo={() => updateHistory(undoPoints(history))}
                  onRedo={() => updateHistory(redoPoints(history))}
                />
                <button type="button" onClick={() => updatePoints([])}>
                  {t("清空標記")}
                </button>
                {frame && (
                  <button
                    type="button"
                    className="generation-link"
                    onClick={() => {
                      setTool("keep");
                      updatePoints([
                        ...points,
                        { x: 0.5, y: 0.5, positive: true },
                      ]);
                    }}
                  >
                    {t("標記畫面中心")}
                  </button>
                )}
              </div>
              {points.length > MAX_VIDEO_POINTS && (
                <p role="alert">{annotationCopy(5, MAX_VIDEO_POINTS)}</p>
              )}
            </div>
            <div className="generation-panel">
              <h2>{t("2. 核對醒目標示區域")}</h2>
              {nameField}
              <h3 className="generation-mask-label">{t("分割預覽")}</h3>
              <div
                className="generation-stage mask-stage"
                data-has-frame={!!frame}
                style={{ "--mask-aspect": frameAspect } as React.CSSProperties}
                aria-busy={maskBusy && hasPositive}
              >
                {maskBusy && hasPositive && !mask ? (
                  <RobotLoading label={t("正在計算分割預覽…")} />
                ) : mask ? (
                  <div className="generation-mask">
                    <img draggable={false} src={frame} alt="" />
                    <img
                      draggable={false}
                      src={"data:image/png;base64," + mask.preview}
                      alt={t("服務端產生的分割預覽")}
                    />
                  </div>
                ) : (
                  <small>
                    {hasPositive
                      ? maskError
                        ? t("無法產生預覽")
                        : t("正在計算分割預覽…")
                      : t("至少加入一個保留點")}
                  </small>
                )}
                {mask && frame && (
                  <MediaEnlarge
                    src={frame}
                    overlay={"data:image/png;base64," + mask.preview}
                    label={t("服務端產生的分割預覽")}
                  />
                )}
              </div>
              {fixture && (
                <p
                  className="generation-tag"
                  data-segmentation-fixture={fixture}
                  role="status"
                >
                  {previewFixtureNote(fixture)}
                </p>
              )}
              {maskError && (
                <>
                  <p role="alert">{maskError}</p>
                  <button
                    type="button"
                    className="generation-link"
                    onClick={() => retryMask(retry + 1)}
                  >
                    {t("重試預覽")}
                  </button>
                </>
              )}
              <p>
                {t(
                  "送出後直接進入任務進度，完成後先檢視各個視角，再決定是否儲存。",
                )}
              </p>
              {error && <p role="alert">{error}</p>}
              <button
                className="primary"
                type="button"
                onClick={submit}
                disabled={fixture === "empty"}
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
                  placeholder={
                    intent
                      ? example[1]
                      : t("例如：做一個放晶圓的支架，底座約 300 mm 寬")
                  }
                />
              </label>
              {prompt && textPrompt.issue && (
                <p role="alert">{t(textPrompt.issue)}</p>
              )}
              {quality && <PromptQualityStatus status={quality} />}
              {error && <p role="alert">{error}</p>}
              <p className="generation-fill">
                <button
                  type="button"
                  className="generation-link"
                  onClick={() => {
                    updatePrompt(example[1]);
                    if (!name.trim()) setName(example[2]);
                  }}
                >
                  {t("填入範例")}
                </button>
              </p>
              <button
                className="primary"
                type="button"
                onClick={submit}
                disabled={!name.trim() || !!textPrompt.issue || rejected}
              >
                <Send />
                {promptCopy[0]}
              </button>
            </div>
            <div className="generation-panel">
              <h2>{t("描述範例")}</h2>
              <div className="generation-stage example-stage">
                <img
                  draggable={false}
                  src={
                    intent === "tool" && artwork
                      ? artwork.textTool
                      : asset(`text-${intent ?? "generic"}.png`)
                  }
                  alt={example[0] + t("設計示意")}
                />
                <MediaEnlarge
                  src={
                    intent === "tool" && artwork
                      ? artwork.textTool
                      : asset(`text-${intent ?? "generic"}.png`)
                  }
                  label={example[0] + t("設計示意")}
                />
              </div>
              <h3>{example[0]}</h3>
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
      {busy && media && <RobotLoading label={t("正在送出…")} />}
    </div>
  );
}
