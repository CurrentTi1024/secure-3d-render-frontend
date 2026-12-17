import { useState, useEffect, useRef } from "react";
import { X } from "lucide-react";
import type { RequestFn } from "../../shared/types";
import { uid } from "../../shared/workshop-flow";
type Point = { x: number; y: number; positive: boolean };
type Job = { id: string; name: string; status: string };
export function Generate({
  initial,
  intent,
  close,
  request,
  refresh,
}: {
  initial?: string;
  intent?: "arm" | "tool";
  close: () => void;
  request: RequestFn;
  refresh: () => Promise<void>;
}) {
  const [unit, setUnit] = useState("mm");
  const [constraints, setConstraints] = useState("");
  const [mode, set] = useState(initial || "image"),
    [name, label] = useState(""),
    [text, write] = useState(""),
    [error, fail] = useState(""),
    [busy, wait] = useState(false);
  const [src, url] = useState(""),
    [video, isVideo] = useState(false),
    [frame, save] = useState(""),
    [positive, toggle] = useState(true),
    [points, mark] = useState<Point[]>([]),
    [mask, result] = useState<{ mask: string; preview: string }>(),
    [jobs, list] = useState<Job[]>([]);
  const player = useRef<HTMLVideoElement>(null);
  const submission = useRef<{ signature: string; requestId: string }>();
  useEffect(
    () => () => {
      if (src) URL.revokeObjectURL(src);
    },
    [src],
  );
  async function run(fn: () => Promise<void>) {
    wait(true);
    fail("");
    try {
      await fn();
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  const update = async () => list(await request<Job[]>("jobs"));
  useEffect(() => {
    if (!initial) run(update);
  }, []);
  function capture(el: HTMLVideoElement | HTMLImageElement) {
    const [w, h] =
      el instanceof HTMLVideoElement
        ? [el.videoWidth, el.videoHeight]
        : [el.naturalWidth, el.naturalHeight];
    if (!w || !h) return;
    const scale = Math.min(1, 1920 / Math.max(w, h));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(h * scale);
    canvas.getContext("2d")!.drawImage(el, 0, 0, canvas.width, canvas.height);
    save(canvas.toDataURL("image/jpeg", 0.93));
    mark([]);
    result(undefined);
  }
  function setPoints(next: Point[]) {
    mark(next);
    result(undefined);
  }
  return (
    <div className={initial ? "generator" : "overlay"}>
      <div className={initial ? "generate" : "modal generate"}>
        {!initial && (
          <>
            <div className="title">
              生成模型
              <div className="spacer" />
              <button disabled={busy} onClick={close}>
                <X />
              </button>
            </div>
            <div>
              {Object.entries({
                image: "图片 / 视频",
                text: "文字描述",
                jobs: "生成任务",
              }).map(([k, v]) => (
                <button
                  disabled={busy}
                  className={mode === k ? "active" : ""}
                  key={k}
                  onClick={() => {
                    set(k);
                    fail("");
                    if (k === "jobs") run(update);
                  }}
                >
                  {v}
                </button>
              ))}
            </div>
          </>
        )}
        <fieldset disabled={busy}>
          {mode !== "jobs" && (
            <input
              aria-label="模型名称"
              placeholder="模型名称 · 项目内唯一"
              value={name}
              maxLength={64}
              onChange={(e) => label(e.target.value)}
            />
          )}
          {mode === "image" && (
            <>
              <input
                type="file"
                aria-label="现场照片或视频"
                accept="image/png,image/jpeg,video/mp4,video/webm"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  if (
                    ![
                      "image/png",
                      "image/jpeg",
                      "video/mp4",
                      "video/webm",
                    ].includes(f.type) ||
                    !f.size
                  ) {
                    fail("请输入有效的 PNG、JPEG、MP4 或 WebM 文件");
                    return;
                  }
                  save("");
                  setPoints([]);
                  isVideo(f.type.startsWith("video"));
                  url(URL.createObjectURL(f));
                }}
              />
              {src &&
                (video ? (
                  <>
                    <video
                      onSeeking={() => {
                        save("");
                        setPoints([]);
                      }}
                      ref={player}
                      src={src}
                      controls
                    />
                    <button
                      onClick={() => {
                        player.current!.pause();
                        capture(player.current!);
                      }}
                    >
                      截取当前帧
                    </button>
                  </>
                ) : (
                  <img
                    hidden
                    src={src}
                    onLoad={(e) => capture(e.currentTarget)}
                    onError={() => fail("图片无法读取")}
                  />
                ))}
              {frame && (
                <>
                  <div
                    className="picture"
                    tabIndex={busy ? -1 : 0}
                    role="button"
                    aria-label="标注取景画面（按回车标记中心）"
                    aria-disabled={busy || points.length >= 64}
                    onKeyDown={(e) => {
                      if (
                        !busy &&
                        points.length < 64 &&
                        (e.key === "Enter" || e.key === " ")
                      ) {
                        e.preventDefault();
                        setPoints([...points, { x: 0.5, y: 0.5, positive }]);
                      }
                    }}
                    onClick={(e) => {
                      const b = e.currentTarget.getBoundingClientRect();
                      if (!busy && points.length < 64)
                        setPoints([
                          ...points,
                          {
                            x: (e.clientX - b.left) / b.width,
                            y: (e.clientY - b.top) / b.height,
                            positive,
                          },
                        ]);
                    }}
                  >
                    <img src={frame} alt="" />
                    {mask && (
                      <img
                        className="mask"
                        alt=""
                        src={"data:image/png;base64," + mask.preview}
                      />
                    )}
                    {points.map((p, i) => (
                      <span
                        key={i}
                        style={{
                          left: p.x * 100 + "%",
                          top: p.y * 100 + "%",
                          background: p.positive ? "#0ea56f" : "#e44944",
                        }}
                      />
                    ))}
                  </div>
                  <button
                    aria-pressed={positive}
                    className={positive ? "active" : ""}
                    onClick={() => toggle(true)}
                  >
                    + 保留
                  </button>
                  <button
                    aria-pressed={!positive}
                    className={!positive ? "active" : ""}
                    onClick={() => toggle(false)}
                  >
                    − 排除
                  </button>
                  <button
                    disabled={!points.length}
                    onClick={() => setPoints(points.slice(0, -1))}
                  >
                    撤销点
                  </button>
                  <button
                    disabled={!points.some((p) => p.positive)}
                    onClick={() =>
                      run(async () =>
                        result(
                          await request<{ mask: string; preview: string }>(
                            "segment",
                            {
                              frame: frame.split(",")[1],
                              points,
                            },
                          ),
                        ),
                      )
                    }
                  >
                    预览 Mask
                  </button>
                </>
              )}
            </>
          )}
          {mode === "text" && (
            <>
              <label>
                单位{" "}
                <select value={unit} onChange={(e) => setUnit(e.target.value)}>
                  {["mm", "cm", "m"].map((u) => (
                    <option key={u}>{u}</option>
                  ))}
                </select>
              </label>
              <input
                placeholder="结构约束、安装方式与公差"
                maxLength={500}
                value={constraints}
                onChange={(e) => setConstraints(e.target.value)}
              />
              <textarea
                value={text}
                onChange={(e) => write(e.target.value)}
                maxLength={3400}
                aria-label="模型描述"
                placeholder={
                  intent === "arm"
                    ? "描述机械臂的轴数、行程与安装尺寸"
                    : intent === "tool"
                      ? "描述夹爪或治具的开口、尺寸与安装方式"
                      : "描述机械臂、夹爪或设备的形状与目标尺寸"
                }
              />
            </>
          )}
          {mode === "jobs" ? (
            <>
              {!jobs.length && <p>暂无任务</p>}
              {jobs.map((j) => (
                <div key={j.id}>
                  {j.name} · {j.status}
                  {j.status === "pending" && (
                    <button
                      onClick={() =>
                        run(async () => {
                          await request("jobs/" + j.id + "/sync", {});
                          if (!initial) await update();
                          await refresh();
                        })
                      }
                    >
                      查询进度
                    </button>
                  )}
                </div>
              ))}
            </>
          ) : (
            <button
              className="primary full"
              disabled={
                !name.trim() || (mode === "image" ? !mask : !text.trim())
              }
              onClick={() =>
                run(async () => {
                  const payload = {
                    name,
                    kind: mode,
                    ...(mode === "image"
                      ? { mask: mask!.mask }
                      : {
                          prompt: [text, "单位 " + unit, constraints]
                            .filter(Boolean)
                            .join("\n"),
                        }),
                  };
                  const signature = JSON.stringify(payload);
                  if (submission.current?.signature !== signature)
                    submission.current = { signature, requestId: uid() };
                  await request("generate", {
                    ...payload,
                    requestId: submission.current.requestId,
                  });
                  if (!initial) await update();
                  await refresh();
                  if (initial) close();
                  else set("jobs");
                })
              }
            >
              确认生成
            </button>
          )}
        </fieldset>
        {busy && <p>处理中…</p>}
        {error && <p role="alert">{error}</p>}
      </div>
    </div>
  );
}
