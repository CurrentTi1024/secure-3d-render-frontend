import { Send } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { RequestFn } from "../../shared/types";
import { uid } from "../../shared/workshop-flow";
import "./generation.css";

type Point = { x: number; y: number; positive: boolean };
type Mask = { mask: string; preview: string };
type Source = { url: string; name: string; video: boolean; local: boolean };
type Props = {
  mode: "image" | "text";
  intent?: "arm" | "tool";
  request: RequestFn;
  onSubmitted: () => void;
};
const types = ["image/png", "image/jpeg", "video/mp4", "video/webm"];
const accept = types.join(",");
const asset = (name: string) => new URL(`demo/${name}`, document.baseURI).href;
const examples = {
  generic: [
    "矩形底座",
    "做一个放晶圆的支架，底座约 300 mm 宽，四角预留安装孔。",
    "自定义零件",
  ],
  arm: [
    "六轴机械臂与末端法兰",
    "生成一台用于晶圆机台上下料的六轴机械臂，保留底座、各关节和末端安装法兰，末端预留夹爪接口。",
    "六轴机械臂",
  ],
  tool: [
    "300 mm 晶圆边缘夹爪",
    "设计 300 mm 晶圆用双指边缘夹爪。夹指只接触晶圆外缘。保留圆形安装法兰，包络宽度按 325 mm 校准。",
    "晶圆边缘夹爪",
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

export function GeneratePage({ mode, intent, request, onSubmitted }: Props) {
  const media = mode === "image";
  const example = examples[intent ?? "generic"];
  const [name, setName] = useState(media ? "机台重建" : example[2]);
  const [prompt, setPrompt] = useState("");
  const [source, setSource] = useState<Source>();
  const [frame, setFrame] = useState("");
  const [seconds, setSeconds] = useState(0);
  const [duration, setDuration] = useState(0);
  const [frameAspect, setFrameAspect] = useState(1);
  const [points, setPoints] = useState<Point[]>([]);
  const [positive, setPositive] = useState(true);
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

  useEffect(
    () => () => {
      if (source?.local) URL.revokeObjectURL(source.url);
    },
    [source],
  );

  useEffect(() => {
    if (!frame || !hasPositive || maskBusy) return;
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

  function updatePoints(next: Point[]) {
    mediaEpoch.current++;
    setPoints(next);
    setMask(undefined);
    setMaskError("");
    setError("");
  }

  function addPoint(x: number, y: number, keep = positive) {
    if (!busy && points.length < 64)
      updatePoints([
        ...points,
        {
          x: Math.min(1, Math.max(0, x)),
          y: Math.min(1, Math.max(0, y)),
          positive: keep,
        },
      ]);
  }

  function selectSource(next: Source) {
    setSource(next);
    setFrame("");
    setSeconds(0);
    setDuration(0);
    setPositive(true);
    updatePoints([]);
  }

  function capture(el: HTMLImageElement | HTMLVideoElement) {
    const [width, height] =
      el instanceof HTMLVideoElement
        ? [el.videoWidth, el.videoHeight]
        : [el.naturalWidth, el.naturalHeight];
    if (!width || !height) {
      setError("素材尚未完成解码。");
      return;
    }
    try {
      const scale = Math.min(1, 1920 / Math.max(width, height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      const context = canvas.getContext("2d");
      if (!context) throw new Error("无法读取画面");
      context.drawImage(el, 0, 0, canvas.width, canvas.height);
      setFrameAspect(canvas.width / canvas.height);
      setFrame(canvas.toDataURL("image/jpeg", 0.9));
      setPositive(true);
      updatePoints([]);
    } catch {
      setError("不能读取当前画面，请更换素材后重试。");
    }
  }

  async function submit() {
    if (submitLock.current) return;
    if (!name.trim()) {
      setError("请填写任务名称。");
      return;
    }
    if (media && !mask) {
      setError("请先标记要保留的设备，并核对分割预览。");
      return;
    }
    if (!media && !prompt.trim()) {
      setError("请先描述你想生成的模型。");
      return;
    }
    submitLock.current = true;
    setBusy(true);
    setError("");
    try {
      const payload = {
        kind: mode,
        name: name.trim(),
        ...(media ? { mask: mask!.mask } : { prompt: prompt.trim() }),
      };
      const signature = JSON.stringify(payload);
      if (requestKey.current?.signature !== signature)
        requestKey.current = { signature, id: uid() };
      await request("generate", {
        ...payload,
        requestId: requestKey.current.id,
      });
      onSubmitted();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      submitLock.current = false;
      setBusy(false);
    }
  }

  const nameField = (
    <label className="generation-field">
      任务名称
      <input
        value={name}
        maxLength={64}
        onChange={(e) => setName(e.target.value)}
        placeholder="输入项目内唯一名称"
      />
    </label>
  );

  return (
    <div className="generation-page">
      <div className="workshop-page-head">
        <h1>{media ? "用照片或视频做模型" : "用文字做模型"}</h1>
        <p>
          {media
            ? "上传一张图，或者从视频选一帧。点一下要建模的设备，再提交。"
            : "先写用途和大概形状。知道尺寸再填，不需要会写专业提示词。"}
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
                <h2>1. 上传素材，选中设备</h2>
                <button onClick={() => input.current?.click()} type="button">
                  上传图片或视频
                </button>
              </div>
              <input
                hidden
                type="file"
                ref={input}
                accept={accept}
                aria-label="现场照片或视频"
                onChange={(e) => {
                  const file = e.currentTarget.files?.[0];
                  e.currentTarget.value = "";
                  if (!file) return;
                  const type = mediaType(file);
                  if (!type || !file.size) {
                    setError("请选择有效的 PNG、JPEG、MP4 或 WebM 文件。");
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
                  key={source.url}
                  hidden
                  src={source.url}
                  alt=""
                  onLoad={(e) => capture(e.currentTarget)}
                  onError={() => setError("图片无法读取。")}
                />
              )}
              <div className="generation-stage photo-stage">
                {!source ? (
                  <div className="generation-empty">
                    <strong>还没选照片或视频</strong>
                    <p>先上传素材，或试一张洁净室示意图。</p>
                    <button
                      type="button"
                      onClick={() =>
                        selectSource({
                          url: asset("cleanroom-sample.png"),
                          name: "洁净室示例照片",
                          video: false,
                          local: false,
                        })
                      }
                    >
                      使用示例照片
                    </button>
                  </div>
                ) : frame ? (
                  <div
                    className="generation-photo"
                    style={
                      {
                        "--frame-aspect": String(frameAspect),
                      } as React.CSSProperties
                    }
                    role="button"
                    aria-label="标注取景画面（按回车标记中心）"
                    tabIndex={busy ? -1 : 0}
                    onClick={(e) => {
                      const rect = e.currentTarget.getBoundingClientRect();
                      addPoint(
                        (e.clientX - rect.left) / rect.width,
                        (e.clientY - rect.top) / rect.height,
                      );
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        addPoint(0.5, 0.5);
                      }
                    }}
                  >
                    <img src={frame} alt="待建模的取景画面" />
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
                    onError={() => setError("视频无法读取。")}
                  />
                ) : (
                  <p role="status">
                    {error ? "请重新选择素材。" : "正在读取素材…"}
                  </p>
                )}
              </div>
              {source?.video && (
                <div className="generation-controls generation-video-controls">
                  {!frame && (
                    <label className="generation-field generation-timeline">
                      选择视频帧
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
                        updatePoints([]);
                      } else if (
                        player.current &&
                        !player.current.seeking &&
                        player.current.readyState >= 2
                      ) {
                        player.current.pause();
                        capture(player.current);
                      } else setError("等待视频画面载入后再截取。");
                    }}
                  >
                    {frame ? "选择其他视频帧" : "截取当前帧"}
                  </button>
                </div>
              )}
              <p>
                在图上点一下要建模的设备，高亮是保留范围。选错可以清空重来。
              </p>
              <div className="generation-controls">
                <button
                  type="button"
                  aria-pressed={positive}
                  onClick={() => setPositive(true)}
                >
                  ＋ 保留
                </button>
                <button
                  type="button"
                  aria-pressed={!positive}
                  onClick={() => setPositive(false)}
                >
                  − 排除
                </button>
                <button type="button" onClick={() => updatePoints([])}>
                  清空标记
                </button>
                {frame && (
                  <button
                    type="button"
                    className="generation-link"
                    disabled={points.length >= 64}
                    onClick={() => addPoint(0.5, 0.5, true)}
                  >
                    标记画面中心
                  </button>
                )}
              </div>
            </div>
            <div className="generation-panel">
              <h2>2. 核对高亮区域</h2>
              {nameField}
              <dl className="generation-source">
                <dt>输入来源</dt>
                <dd>{source?.name || "尚未选素材"}</dd>
              </dl>
              <h3 className="generation-mask-label">分割预览</h3>
              <div
                className="generation-stage mask-stage"
                aria-busy={maskBusy && hasPositive}
              >
                {mask ? (
                  <div className="generation-mask">
                    <img src={frame} alt="" />
                    <img
                      src={"data:image/png;base64," + mask.preview}
                      alt="服务端生成的分割预览"
                    />
                  </div>
                ) : (
                  <small>
                    {hasPositive
                      ? maskError
                        ? "未能生成预览"
                        : "正在计算分割预览…"
                      : "至少添加一个保留点"}
                  </small>
                )}
              </div>
              {maskError && (
                <>
                  <p role="alert">{maskError}</p>
                  <button
                    type="button"
                    className="generation-link"
                    onClick={() => retryMask(retry + 1)}
                  >
                    重试预览
                  </button>
                </>
              )}
              <p>
                提交后直接进入任务进度，完成后先看六张图片，再决定是否保存。
              </p>
              {error && <p role="alert">{error}</p>}
              <button className="primary" type="button" onClick={submit}>
                <Send />
                确认目标并提交
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="generation-panel">
              <h2>你想做什么？</h2>
              {nameField}
              <label className="generation-field">
                描述（尺寸可不填）
                <textarea
                  maxLength={4000}
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder={
                    intent
                      ? example[1]
                      : "例如：做一个放晶圆的支架，底座约 300 mm 宽"
                  }
                />
              </label>
              {error && <p role="alert">{error}</p>}
              <p className="generation-fill">
                <button
                  type="button"
                  className="generation-link"
                  onClick={() => {
                    setPrompt(example[1]);
                    if (!name.trim()) setName(example[2]);
                  }}
                >
                  填入示例
                </button>
              </p>
              <button className="primary" type="button" onClick={submit}>
                <Send />
                提交生成任务
              </button>
            </div>
            <div className="generation-panel">
              <h2>描述示例</h2>
              <div className="generation-stage example-stage">
                <img
                  src={asset(`text-${intent ?? "generic"}.png`)}
                  alt={example[0] + "设计示意"}
                />
              </div>
              <h3>{example[0]}</h3>
              <p>
                建议先写主体，再写尺寸和相对位置。生成后核对尺寸，确认无误再保存。
              </p>
              <small className="generation-tag">示例 · 非生成结果</small>
            </div>
          </>
        )}
      </fieldset>
      {busy && <p role="status">正在提交…</p>}
    </div>
  );
}
