import { useEffect, useRef, useState } from "react";
import {
  Box,
  Boxes,
  Bot,
  House,
  Image,
  ListChecks,
  Plus,
  Text,
  X,
} from "lucide-react";
import { Generate } from "./Generate";
import { Studio } from "./Studio";
import "./workshop.css";

export type RequestFn = (path: string, body?: unknown) => Promise<any>;
export type Control = {
  name: string;
  type: string;
  lower: number;
  upper: number;
  default: number;
};
export type Asset = {
  id: string;
  name: string;
  source: string;
  version: number;
  locked: boolean;
  dimensions: number[];
  links?: string[];
  controls?: Control[];
  editable: boolean;
};
export type Part = {
  id: string;
  assetId: string;
  assetVersion: number;
  name: string;
  positionMm: number[];
  rotationDeg: number[];
  dimensionsMm?: number[] | null;
  joints: Record<string, number>;
  parentId: string;
  linkId: string;
};
export type Draft = {
  asset?: Asset;
  revision: number;
  scene: { schemaVersion: 1; instances: Part[] };
  sources: Asset[];
};
type Task = {
  id: string;
  name: string;
  status: string;
  kind: string;
  error?: string;
  stage: string;
};
type Page<T> = { items: T[]; total: number; revision: number; demo?: boolean };
const statuses: Record<string, string> = {
  pending: "处理中",
  queued: "排队中",
  running: "执行中",
  ready: "待确认",
  saved: "已保存",
  discarded: "已废弃",
  failed: "失败",
};
const pages = [
  ["home", "工作台", House],
  ["image", "Image/Video to CAD", Image],
  ["text", "Text to CAD", Text],
  ["tasks", "任务中心", ListChecks],
  ["single", "我的模型", Boxes],
  ["library", "Robot Library", Bot],
] as const;
export function Pager({
  page,
  total,
  turn,
}: {
  page: number;
  total: number;
  turn: (p: number) => void;
}) {
  const last = Math.max(1, Math.ceil(total / 9));
  return (
    <div className="paging">
      <span>共 {total} 项</span>
      <button disabled={page <= 1} onClick={() => turn(page - 1)}>
        上一页
      </button>
      {page} / {last}
      <button disabled={page >= last} onClick={() => turn(page + 1)}>
        下一页
      </button>
    </div>
  );
}
export function Preview({
  item,
  close,
  children,
}: {
  item: Asset | Task;
  close: () => void;
  children?: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="detail">
        <div className="line">
          <h2>{item.name}</h2>
          <button aria-label="关闭预览" onClick={close}>
            <X />
          </button>
        </div>
        <img
          alt={item.name}
          src={
            "status" in item
              ? "/api/jobs/" + item.id + "/preview"
              : "/api/preview/" + item.id + "/iso"
          }
        />
        {"dimensions" in item && (
          <p>
            {item.dimensions.join(" × ")} mm ·{" "}
            {item.locked ? "尺寸锁定" : "可校准"}
          </p>
        )}
        <div className="line">
          <button onClick={close}>关闭</button>
          {children}
        </div>
      </div>
    </dialog>
  );
}
export function Workshop({ request }: { request: RequestFn }) {
  const [role, setRole] = useState("");
  useEffect(() => {
    request("access")
      .then((data) => setRole(data.role))
      .catch((e) => fail(e.message));
  }, []);
  const [tab, setTab] = useState("home"),
    [page, turn] = useState(1),
    [query, search] = useState(""),
    [filter, filterBy] = useState("");
  const [assets, list] = useState<Page<Asset>>({
      items: [],
      total: 0,
      revision: 0,
    }),
    [tasks, queue] = useState<Page<Task>>({ items: [], total: 0, revision: 0 });
  const [detail, show] = useState<Asset | Task>(),
    [draft, edit] = useState<Draft>(),
    [error, fail] = useState(""),
    [tick, reload] = useState(0);
  const [busy, setBusy] = useState(false);
  const refresh = async () => reload((x) => x + 1);
  const go = (next: string) => {
    setTab(next);
    turn(1);
    search("");
    filterBy("");
    show(undefined);
    fail("");
  };
  async function run(fn: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    fail("");
    try {
      await fn();
    } catch (e) {
      fail((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    if (!role || draft || ["image", "text"].includes(tab)) return;
    let active = true;
    const timer = setTimeout(async () => {
      try {
        if (role === "judge") {
          const data = await request("catalog?scope=published&page=" + page);
          if (active) list(data);
          return;
        }
        if (tab === "home" || tab === "tasks") {
          const jobs = await request(
            "tasks?page=" + page + "&status=" + filter,
          );
          if (active) {
            queue(jobs);
            if (tab === "tasks" && page > 1 && !jobs.items.length)
              turn(page - 1);
          }
        }
        if (tab !== "tasks") {
          const result = await request(
            "catalog?scope=" +
              (tab === "home" ? "assembly" : tab) +
              "&page=" +
              page +
              "&query=" +
              encodeURIComponent(query),
          );
          if (active) list(result);
        }
      } catch (e) {
        if (active) fail((e as Error).message);
      }
    }, 100);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [tab, page, query, filter, tick, draft, role]);
  function open(a?: Asset) {
    run(async () => {
      const data = a
        ? await request("drafts/" + a.id)
        : {
            revision: (await request("catalog?scope=all")).revision,
            scene: { schemaVersion: 1, instances: [] },
            sources: [],
          };
      edit(data);
    });
  }
  function jobAction(j: Task, action: string) {
    run(async () => {
      const decide = action === "save" || action === "discard";
      if (action === "discard" && !confirm("废弃后将清除临时结果，确定继续？"))
        return;
      const name = action === "save" ? prompt("模型名称", j.name) : "";
      if (name === null) return;
      await request(
        "jobs/" + j.id + "/" + (decide ? "decide" : action),
        decide
          ? {
              action,
              name,
              requestId: crypto.randomUUID(),
              expectedRevision: tasks.revision,
            }
          : {},
      );
      show(undefined);
      await refresh();
    });
  }
  if (!role) return <p role="status">{error || "正在加载项目…"}</p>;
  if (role === "judge")
    return (
      <div className="workshop review">
        <div className="content">
          <h1>已提交作品</h1>
          {error && <p role="alert">{error}</p>}
          <div className="cards">
            {assets.items.map((a) => (
              <button className="card" key={a.id} onClick={() => show(a)}>
                <img alt="" src={"/api/thumb/" + a.id + "?v=" + a.version} />
                {a.name}
              </button>
            ))}
          </div>
          <Pager page={page} turn={turn} total={assets.total} />
          {detail && <Preview item={detail} close={() => show(undefined)} />}
        </div>
      </div>
    );
  if (draft)
    return (
      <Studio
        request={request}
        draft={draft}
        close={() => {
          edit(undefined);
          go(draft.asset && !draft.asset.editable ? "single" : "assembly");
        }}
      />
    );
  const recent = assets.items.find((a) => a.editable);
  const title = pages.find(([id]) => id === tab)?.[1] || "我的模型";
  const jobs = (
    <table>
      <thead>
        <tr>
          <th>任务名称</th>
          <th>来源</th>
          <th>状态</th>
          <th>操作</th>
        </tr>
      </thead>
      <tbody>
        {tasks.items.slice(0, tab === "home" ? 3 : 9).map((j) => (
          <tr key={j.id}>
            <td>{j.name}</td>
            <td>{j.kind === "image" ? "图片 / 视频" : "文字"}</td>
            <td>
              {statuses[j.status === "pending" ? j.stage : j.status]} {j.error}
            </td>
            <td>
              {j.status === "ready" ? (
                <button onClick={() => show(j)}>查看结果</button>
              ) : j.status === "pending" ? (
                <button onClick={() => jobAction(j, "sync")}>更新进度</button>
              ) : j.status === "failed" ? (
                <button onClick={() => jobAction(j, "retry")}>重试</button>
              ) : (
                "—"
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
  return (
    <div className="workshop">
      <div className="rail">
        <h3>
          <Box /> Robotic Workshop
        </h3>
        {pages.map(([id, label, Icon]) => (
          <button
            key={id}
            className={
              (tab === "assembly" ? "single" : tab) === id ? "active" : ""
            }
            onClick={() => go(id)}
          >
            <Icon />
            {label}
          </button>
        ))}
        <button className="primary" onClick={() => open()}>
          <Plus />
          新建组装
        </button>
      </div>
      <div className="content">
        <h1>{title}</h1>
        {error && <p role="alert">{error}</p>}
        {tab === "home" ? (
          <>
            <div className="hero">
              <h2>{recent?.name || "开始第一次组装"}</h2>
              {recent && (
                <button className="primary" onClick={() => open(recent)}>
                  继续编辑
                </button>
              )}
              <button onClick={() => open()}>新建组装</button>
            </div>
            <div className="cards">
              {pages
                .filter(([id]) => ["image", "text", "library"].includes(id))
                .map(([id, label, Icon]) => (
                  <button className="card" key={id} onClick={() => go(id)}>
                    <Icon />
                    {label}
                  </button>
                ))}
            </div>
            <div className="line">
              <h2>最近任务</h2>
              <button onClick={() => go("tasks")}>全部任务</button>
            </div>
            {jobs}
            {assets.demo && (
              <button
                onClick={() =>
                  run(async () => {
                    await request("edit", {
                      action: "demo",
                      revision: assets.revision,
                    });
                    go("single");
                  })
                }
              >
                加载本机演示模型
              </button>
            )}
          </>
        ) : tab === "image" || tab === "text" ? (
          <Generate
            key={tab}
            initial={tab}
            request={request}
            refresh={refresh}
            close={() => go("tasks")}
          />
        ) : tab === "tasks" ? (
          <>
            <select
              aria-label="任务状态"
              value={filter}
              onChange={(e) => {
                filterBy(e.target.value);
                turn(1);
              }}
            >
              <option value="">全部状态</option>
              {[
                "pending",
                "queued",
                "running",
                "ready",
                "failed",
                "saved",
                "discarded",
              ].map((k) => (
                <option key={k} value={k}>
                  {statuses[k]}
                </option>
              ))}
            </select>
            {jobs}
            <Pager page={page} total={tasks.total} turn={turn} />
          </>
        ) : (
          <>
            <div className="line">
              {tab !== "library" && (
                <div>
                  {["single", "assembly"].map((k) => (
                    <button
                      key={k}
                      className={k === tab ? "active" : ""}
                      onClick={() => go(k)}
                    >
                      {k === "single" ? "单体模型" : "组装模型"}
                    </button>
                  ))}
                </div>
              )}
              <input
                placeholder="搜索模型名称"
                value={query}
                onChange={(e) => {
                  search(e.target.value);
                  turn(1);
                }}
              />
              {tab === "single" && (
                <div>
                <label className="upload">
                  导入模型
                  <input
                    hidden
                    type="file"
                    accept=".glb,.urdf,.zip"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = "";
                      if (!f) return;
                      run(async () => {
                        if (
                          !f.size ||
                          f.size > 32 * 1024 ** 2 ||
                          !/[.](glb|urdf|zip)$/i.test(f.name)
                        )
                          throw Error("请选择 32 MiB 以内的 GLB、URDF 或 ZIP");
                        const body = new FormData();
                        body.set("file", f);
                        body.set("name", f.name.replace(/[.][^.]+$/, ""));
                        body.set("revision", String(assets.revision));
                        await request("upload", body);
                        go("single");
                        await refresh();
                      });
                    }}
                  />
                </label>
                <small>GLB 或独立 URDF 可直接上传。含外部网格时，请将一个 URDF 和依赖按原目录打包为 ZIP（≤32 MiB）。</small>
                </div>
              )}
            </div>
            <div className="cards">
              {assets.items.map((a) => (
                <div className="card" key={a.id}>
                  <button onClick={() => show(a)}>
                    <img
                      loading="lazy"
                      alt={a.name}
                      src={"/api/thumb/" + a.id + "?v=" + a.version}
                    />
                  </button>
                  <h3>{a.name}</h3>
                  <small>{a.dimensions.join(" × ")} mm</small>
                  {a.editable || !a.locked ? (
                    <button onClick={() => open(a)}>
                      {a.editable ? "编辑组装" : "尺寸校准"}
                    </button>
                  ) : (
                    <button onClick={() => show(a)}>查看详情</button>
                  )}
                </div>
              ))}
            </div>
            {!assets.total && <p>暂无匹配模型</p>}
            <Pager page={page} total={assets.total} turn={turn} />
          </>
        )}
        {detail && (
          <Preview item={detail} close={() => show(undefined)}>
            {"status" in detail && (
              <>
                <button
                  disabled={busy}
                  onClick={() => jobAction(detail, "discard")}
                >
                  废弃
                </button>
                <button
                  disabled={busy}
                  className="primary"
                  onClick={() => jobAction(detail, "save")}
                >
                  确认保存
                </button>
              </>
            )}
            {error && <p role="alert">{error}</p>}
          </Preview>
        )}
      </div>
    </div>
  );
}
