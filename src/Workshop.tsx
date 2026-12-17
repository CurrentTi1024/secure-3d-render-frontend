import { useCallback, useEffect, useRef, useState } from "react";
import { useWorkshopCatalog } from "./features/catalog/useWorkshopCatalog";
import { Modal, Pager, Preview } from "./shared/components";
import type { Asset, Task, Draft, RequestFn, Page } from "./shared/types";
import {
  Box,
  ChevronRight,
  FolderKanban,
  Boxes,
  Bot,
  House,
  Image,
  ListChecks,
  PanelLeft,
  Plus,
  ScanLine,
  Search,
  Upload,
  Text,
  Trash2,
} from "lucide-react";
import { TaskPreview } from "./features/generation/TaskPreview";
import { GeneratePage } from "./features/generation/GeneratePage";
import { Studio } from "./features/editor/Studio";
import {
  Workbench,
  type PreparedModel,
  type ToolIntent,
} from "./features/workbench/Workbench";
import {
  assetPath,
  ASSEMBLY_INSTANCE_LIMIT,
  draftFromModels,
  uid,
} from "./shared/workshop-flow";
import "./styles/workshop.css";

type Tab =
  | "home"
  | "image"
  | "text"
  | "tasks"
  | "single"
  | "assembly"
  | "library";
const taskFilters = [
  ["", "全部"],
  ["queued", "排队中"],
  ["running", "生成中"],
  ["ready", "待入库"],
  ["saved", "已保存"],
  ["discarded", "已废弃"],
  ["failed", "失败"],
] as const;
const statuses: Record<string, string> = {
  pending: "处理中",
  queued: "排队中",
  running: "执行中",
  ready: "待入库",
  saved: "已保存",
  discarded: "已废弃",
  failed: "失败",
};
const groups = [
  ["工作台", [["home", "工作台", House]]],
  [
    "生成模型",
    [
      ["image", "Image/Video to CAD", Image],
      ["text", "Text to CAD", Text],
    ],
  ],
  ["查进度", [["tasks", "任务中心", ListChecks]]],
  [
    "找模型",
    [
      ["library", "Robot Library", Bot],
      ["single", "我的模型", Boxes],
    ],
  ],
] as const;
function AssetThumb({ asset }: { asset: Asset }) {
  const [unavailable, setUnavailable] = useState(false);
  return unavailable ? (
    <span className="thumb-missing">暂无预览</span>
  ) : (
    <img
      loading="lazy"
      alt={asset.name}
      src={"/api/thumb/" + assetPath(asset.id) + "?v=" + asset.version}
      onError={() => setUnavailable(true)}
    />
  );
}

export function Workshop({ request }: { request: RequestFn }) {
  const [role, setRole] = useState("");
  const [tab, setTab] = useState<Tab>("home"),
    [page, turn] = useState(1);
  const [query, search] = useState(""),
    [filter, filterBy] = useState("");
  const [intent, setIntent] = useState<ToolIntent>();
  const [detail, show] = useState<Asset | Task>(),
    [draft, edit] = useState<Draft>();
  const [editorEntry, setEditorEntry] = useState(false);
  const [deleting, setDeleting] = useState<Asset>(),
    [discarding, setDiscarding] = useState(false);
  const [name, setName] = useState(""),
    [formError, setFormError] = useState("");
  const [error, fail] = useState(""),
    [notice, setNotice] = useState(""),
    [tick, reload] = useState(0);
  const [busy, setBusy] = useState(false);
  const [compact, setCompact] = useState(
      () => window.matchMedia("(max-width: 780px)").matches,
    ),
    [prepared, setPrepared] = useState<PreparedModel[]>([]);
  const deleteRequest = useRef<{ key: string; id: string }>();
  const running = useRef(false),
    uploadInput = useRef<HTMLInputElement>(null),
    resultName = useRef<HTMLInputElement>(null);
  const taskRequest = useRef<{ key: string; id: string }>();
  const refresh = useCallback(async () => {
    reload((x) => x + 1);
  }, []);
  const go = (next: Tab, use?: ToolIntent) => {
    setTab(next);
    if (window.matchMedia("(max-width: 780px)").matches) setCompact(true);
    setIntent(use);
    turn(1);
    search("");
    filterBy("");
    show(undefined);
    setDiscarding(false);
    setFormError("");
    fail("");
    setNotice("");
  };
  function showResult(job: Task) {
    setName(job.name);
    setDiscarding(false);
    setFormError("");
    taskRequest.current = undefined;
    show(job);
  }
  async function run(fn: () => Promise<void>, report = fail) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    report("");
    try {
      await fn();
    } catch (err) {
      report(err instanceof Error ? err.message : "操作失败，请重试。");
    } finally {
      running.current = false;
      setBusy(false);
    }
  }
  useEffect(() => {
    let active = true;
    request<{ role: string }>("access")
      .then((data) => {
        if (active) setRole(data.role);
      })
      .catch((e) => {
        if (active) fail(e.message);
      });
    return () => {
      active = false;
    };
  }, [request]);
  const { assets, tasks, loading } = useWorkshopCatalog({
    role,
    editing: !!draft,
    tab,
    page,
    query,
    filter,
    tick,
    request,
    turn,
    fail,
    category:
      intent === "arm" ? "arm" : intent === "tool" ? "gripper" : undefined,
  });

  function enqueue(asset: Asset) {
    if (prepared.length >= ASSEMBLY_INSTANCE_LIMIT) {
      fail("组装清单最多 24 项，请先移出不需要的模型。");
      return;
    }
    setPrepared((models) => [...models, { key: uid(), asset }]);
    setNotice(asset.name + "已加入本次组装。");
    show(undefined);
  }
  function open(asset?: Asset, usePrepared = false) {
    void run(async () => {
      const data: Draft = asset
        ? await request<Draft>("drafts/" + assetPath(asset.id))
        : await draftFromModels(
            request,
            usePrepared ? prepared.map(({ asset }) => asset) : [],
          );
      edit(data);
    });
  }
  async function upload(file?: File) {
    if (!file) return;
    await run(async () => {
      if (
        !file.size ||
        file.size > 32 * 1024 ** 2 ||
        !/[.](glb|urdf|zip)$/i.test(file.name)
      ) {
        throw new Error("请选择 32 MiB 以内的 GLB、URDF 或 ZIP。");
      }
      const sheet = await request<Page<Asset>>("catalog?scope=single");
      const data = new FormData();
      data.set("file", file);
      data.set("name", file.name.replace(/[.][^.]+$/, ""));
      data.set("revision", String(sheet.revision));
      const receipt = await request<{ id: string }>("upload", data);
      go("single");
      await refresh();
      if (!receipt.id) throw new Error("上传响应缺少模型编号。");
      setNotice("模型已导入。可查看尺寸、校准或加入本次组装。");
    });
  }
  function jobAction(j: Task, action: "sync" | "retry") {
    void run(async () => {
      await request("jobs/" + assetPath(j.id) + "/" + action, {});
      await refresh();
      if (action === "retry") setNotice("任务已重新提交。");
    });
  }
  function decide(j: Task, action: "save" | "discard", calibrate = false) {
    const value = name.trim();
    if (action === "save" && !value) {
      setFormError("请输入模型名称。");
      resultName.current?.focus();
      return;
    }
    void run(
      async () => {
        const payload = {
          action,
          name: action === "save" ? value : "",
          expectedRevision: tasks.revision,
        };
        const key = JSON.stringify(payload);
        if (taskRequest.current?.key !== key)
          taskRequest.current = { key, id: uid() };
        // Keep the key on a transport failure so retry is idempotent. Do not keep the result dialog
        // open once acceptance succeeds, even if the follow-up read encounters an outage.
        const { assetId } = await request<{ assetId?: string }>(
          "jobs/" + assetPath(j.id) + "/decide",
          { ...payload, requestId: taskRequest.current.id },
        );
        show(undefined);
        setDiscarding(false);
        taskRequest.current = undefined;
        await refresh();
        if (action === "discard") {
          setNotice("生成结果已废弃。");
          return;
        }
        if (!assetId) {
          go("single");
          setNotice("结果已保存，请在我的模型中查看。");
          return;
        }
        if (calibrate) {
          try {
            edit(await request<Draft>("drafts/" + assetPath(assetId)));
          } catch (e) {
            go("single");
            fail("结果已保存。暂时无法打开尺寸校准：" + (e as Error).message);
          }
        } else {
          go("single");
          setNotice("结果已保存到我的模型。");
          try {
            show(await request<Asset>("catalog/" + assetPath(assetId)));
          } catch {
            /* The catalog can remain usable after acceptance. */
          }
        }
      },
      (message) => {
        setFormError(message);
        if (message) {
          resultName.current?.focus();
          void refresh();
        }
      },
    );
  }
  const closeDetail = () => {
    if (!running.current) {
      show(undefined);
      setDiscarding(false);
      setFormError("");
    }
  };

  if (!role)
    return <p role={error ? "alert" : "status"}>{error || "正在加载项目…"}</p>;
  if (role === "judge")
    return (
      <div className="workshop review">
        <main className="content">
          <h1>已提交作品</h1>
          {error && <p role="alert">{error}</p>}
          <div className="cards">
            {!loading &&
              assets.items.map((a) => (
                <button className="card" key={a.id} onClick={() => show(a)}>
                  <AssetThumb key={a.version} asset={a} />
                  {a.name}
                </button>
              ))}
          </div>
          <Pager page={page} turn={turn} total={assets.total} />
          {detail && (
            <Preview key={detail.id} item={detail} close={closeDetail} />
          )}
        </main>
      </div>
    );
  if (draft)
    return (
      <Studio
        request={request}
        draft={draft}
        navigate={(destination) => {
          edit(undefined);
          go(destination);
        }}
        close={(saved) => {
          edit(undefined);
          go(
            saved || draft.asset?.editable
              ? "assembly"
              : draft.asset
                ? "single"
                : tab,
          );
        }}
      />
    );

  const title =
    groups
      .flatMap(
        ([, links]) => links as readonly (readonly [Tab, string, typeof Box])[],
      )
      .find(([id]) => id === tab)?.[1] || "我的模型";
  return (
    <div className={"workshop" + (compact ? " compact" : "")}>
      <div className="rail">
        <nav id="workshop-nav" className="rail-nav" aria-label="主菜单">
          <div className="rail-brand">
            <div className="rail-wordmark" title="Forma">
              <span className="rail-logo">
                <Boxes aria-hidden="true" />
              </span>
              <strong>Forma</strong>
            </div>
            <button
              title={compact ? "展开菜单" : "收起菜单"}
              aria-label={compact ? "展开菜单" : "收起菜单"}
              aria-expanded={!compact}
              aria-controls="workshop-links"
              onClick={() => setCompact(!compact)}
            >
              <PanelLeft />
            </button>
          </div>
          <div className="rail-links" id="workshop-links">
            {groups.map(([label, links]) => (
              <div
                className="rail-group"
                role="group"
                aria-label={label}
                key={label}
              >
                {label !== "工作台" && <small>{label}</small>}
                {links.map(([id, label, Icon]) => {
                  const active = (tab === "assembly" ? "single" : tab) === id;
                  return (
                    <button
                      key={id}
                      title={label}
                      aria-label={label}
                      aria-current={active ? "page" : undefined}
                      className={active ? "active" : ""}
                      onClick={() => go(id)}
                    >
                      <Icon />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>
            ))}
            <div className="rail-group" role="group" aria-label="场景组装">
              <small>场景组装</small>
              <button
                title="3D 编辑器"
                aria-label="3D 编辑器"
                disabled={busy}
                onClick={() =>
                  prepared.length ? open(undefined, true) : setEditorEntry(true)
                }
              >
                <ScanLine />
                <span>3D 编辑器</span>
              </button>
            </div>
          </div>
        </nav>
        <div className="rail-team">
          <span aria-hidden="true">T01</span>
          <strong>Workshop 团队</strong>
        </div>
      </div>
      <div className="workspace-pane">
        <header className="workspace-crumb">
          <FolderKanban aria-hidden="true" />
          <strong title="Robotic Workshop 3D 建模工作站">
            Robotic Workshop 3D 建模工作站
          </strong>
          <ChevronRight aria-hidden="true" />
          <span>{detail && "status" in detail ? "生成结果" : title}</span>
        </header>
        <main className="content" aria-busy={loading || busy}>
          <input
            ref={uploadInput}
            hidden
            type="file"
            accept=".glb,.urdf,.zip"
            onChange={(e) => {
              const file = e.currentTarget.files?.[0];
              e.currentTarget.value = "";
              void upload(file);
            }}
          />
          {tab === "tasks" && (!detail || !("status" in detail)) && (
            <div className="workshop-page-head">
              <h1>任务中心</h1>
              <p>在这里看进度；看到「待入库」，就可以打开核对。</p>
            </div>
          )}
          {tab === "library" && (
            <div className="workshop-page-head">
              <h1>Robot Library</h1>
              <p>
                查看规格，把需要的标准件加入组装清单，或在 3D 编辑器中直接添加。
              </p>
            </div>
          )}
          {(tab === "single" || tab === "assembly") && (
            <div className="workshop-page-head model-page-head">
              <div>
                <h1>我的模型</h1>
                <p>从这里选一个零件放进场景，或打开之前保存的整套组装。</p>
              </div>
              {tab === "single" ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => uploadInput.current?.click()}
                >
                  <Upload />
                  导入模型
                </button>
              ) : (
                <button
                  type="button"
                  className="primary"
                  disabled={busy}
                  onClick={() => open()}
                >
                  <Plus />
                  新建组装
                </button>
              )}
            </div>
          )}
          {error && <p role="alert">{error}</p>}
          {notice && (
            <p className="workspace-notice" role="status">
              {notice}
            </p>
          )}
          {tab === "home" && (
            <>
              <Workbench
                entries={prepared}
                waiting={tasks.items.filter((j) => j.status === "ready").length}
                busy={busy}
                onImage={() => go("image")}
                onText={(use) => go("text", use)}
                onLibrary={(use) => go("library", use)}
                onImport={() => uploadInput.current?.click()}
                onAssembly={() =>
                  prepared.length ? open(undefined, true) : setEditorEntry(true)
                }
                onHistory={() => go("assembly")}
                recent={assets.items.find((asset) => asset.editable)?.name}
                onTasks={() => {
                  go("tasks");
                  filterBy("ready");
                }}
                onRemove={(key) =>
                  setPrepared((models) =>
                    models.filter((item) => item.key !== key),
                  )
                }
              />
              {assets.demo && (
                <button
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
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
          )}
          {(tab === "image" || tab === "text") && (
            <GeneratePage
              key={tab + (intent || "")}
              mode={tab}
              intent={intent}
              request={request}
              onSubmitted={() => {
                go("tasks");
                void refresh();
              }}
            />
          )}
          {tab === "tasks" && (!detail || !("status" in detail)) && (
            <div className="workspace-panel">
              <div className="task-controls">
                <div
                  className="workspace-tabs"
                  role="group"
                  aria-label="任务状态"
                >
                  {taskFilters.map(([value, label]) => (
                    <button
                      type="button"
                      key={value}
                      aria-pressed={filter === value}
                      onClick={() => {
                        filterBy(value);
                        turn(1);
                      }}
                    >
                      {label}
                      {typeof tasks.counts?.[value] === "number" ? (
                        <span> {tasks.counts[value]}</span>
                      ) : filter === value && !loading ? (
                        <span> {tasks.total}</span>
                      ) : null}
                    </button>
                  ))}
                </div>
                <button onClick={refresh}>刷新任务列表</button>
              </div>
              {loading ? (
                <p role="status">正在读取任务…</p>
              ) : !tasks.items.length ? (
                <p className="catalog-empty">暂无此状态的任务</p>
              ) : (
                <div className="task-table">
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
                      {tasks.items.map((j) => (
                        <tr key={j.id}>
                          <td>{j.name}</td>
                          <td>{j.kind === "image" ? "图片 / 视频" : "文字"}</td>
                          <td>
                            {statuses[
                              j.status === "pending" ? j.stage : j.status
                            ] ||
                              statuses[j.status] ||
                              "未知"}{" "}
                            {j.error && <small>{j.error}</small>}
                          </td>
                          <td>
                            {j.status === "ready" ? (
                              <button onClick={() => showResult(j)}>
                                查看结果
                              </button>
                            ) : j.status === "pending" ? (
                              <button
                                disabled={busy}
                                onClick={() => jobAction(j, "sync")}
                              >
                                更新进度
                              </button>
                            ) : j.status === "failed" ? (
                              <button
                                disabled={busy}
                                onClick={() => jobAction(j, "retry")}
                              >
                                重试
                              </button>
                            ) : (
                              "—"
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {tasks.total > 0 && (
                <Pager page={page} total={tasks.total} turn={turn} />
              )}
            </div>
          )}
          {(["single", "assembly", "library"] as const).some(
            (id) => id === tab,
          ) && (
            <>
              {tab === "library" && (
                <div
                  className="workspace-tabs library-filters"
                  role="group"
                  aria-label="标准库分类"
                >
                  {(
                    [
                      [undefined, "全部"],
                      ["arm", "机械臂"],
                      ["tool", "夹爪"],
                    ] as const
                  ).map(([type, label]) => (
                    <button
                      type="button"
                      key={label}
                      aria-pressed={intent === type}
                      onClick={() => {
                        setIntent(type);
                        turn(1);
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}
              <div className="line models-controls">
                {tab !== "library" && (
                  <div
                    className="model-tabs"
                    role="group"
                    aria-label="模型类别"
                  >
                    {(["single", "assembly"] as const).map((k) => (
                      <button
                        key={k}
                        aria-pressed={k === tab}
                        className={k === tab ? "active" : ""}
                        onClick={() => go(k)}
                      >
                        {k === "single" ? "单体模型" : "组装模型"}
                      </button>
                    ))}
                  </div>
                )}
                <label className="workspace-search">
                  <Search aria-hidden="true" />
                  <input
                    type="search"
                    aria-label="搜索模型名称"
                    placeholder="搜索模型名称"
                    value={query}
                    onChange={(e) => {
                      search(e.target.value);
                      turn(1);
                    }}
                  />
                </label>
              </div>
              {tab === "single" && (
                <p className="secondary-text">
                  GLB 或独立 URDF 可直接上传。含外部网格时，请将一个 URDF
                  和依赖按原目录打包为 ZIP（≤32 MiB）。
                </p>
              )}
              {loading ? (
                <p role="status">正在读取模型…</p>
              ) : (
                <>
                  <div
                    className={
                      "cards" + (tab === "library" ? " library-cards" : "")
                    }
                  >
                    {assets.items.map((a) => (
                      <article className="card" key={a.id}>
                        <button
                          aria-label={"预览 " + a.name}
                          onClick={() => show(a)}
                        >
                          <AssetThumb key={a.version} asset={a} />
                        </button>
                        <div className="model-card-heading">
                          <h3 title={a.name}>{a.name}</h3>
                          {tab !== "library" && (
                            <button
                              type="button"
                              className="model-delete"
                              title="删除模型"
                              aria-label={"删除 " + a.name}
                              onClick={() => {
                                setFormError("");
                                setDeleting(a);
                              }}
                            >
                              <Trash2 />
                            </button>
                          )}
                        </div>
                        <small>
                          {a.editable
                            ? "版本 " + a.version
                            : a.category === "arm"
                              ? "URDF · 机械臂"
                              : a.category === "gripper"
                                ? "URDF · 夹爪"
                                : a.dimensions
                                    .map((x) => +x.toFixed(2))
                                    .join(" × ") + " mm"}
                        </small>
                        <div className="card-actions">
                          {a.editable || !a.locked ? (
                            <button disabled={busy} onClick={() => open(a)}>
                              {a.editable ? "编辑组装" : "尺寸校准"}
                            </button>
                          ) : (
                            <button onClick={() => show(a)}>
                              {tab === "library"
                                ? "查看 " + a.name + " 规格"
                                : "预览"}
                            </button>
                          )}
                          {tab !== "library" && (
                            <button disabled={busy} onClick={() => enqueue(a)}>
                              加到清单
                            </button>
                          )}
                        </div>
                      </article>
                    ))}
                  </div>
                  {!assets.total && (
                    <div className="workspace-panel catalog-empty">
                      <strong>
                        {query.trim() || tab === "library"
                          ? "没有匹配的模型"
                          : tab === "assembly"
                            ? "还没有保存的组装"
                            : "先找一个模型放进场景"}
                      </strong>
                      {tab !== "library" && !query.trim() && (
                        <>
                          <p>
                            {tab === "assembly"
                              ? "在 3D 编辑器安排机台、机械臂与末端工具，保存后会出现在这里。"
                              : "上传已有文件，或到机器人库选一个标准模型。不会下载模型文件。"}
                          </p>
                          <button type="button" onClick={() => go("library")}>
                            查看标准机器人
                          </button>
                          <button type="button" onClick={() => go("home")}>
                            返回工作台
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </>
              )}
              {assets.total > 0 && (
                <Pager page={page} total={assets.total} turn={turn} />
              )}
            </>
          )}
          {editorEntry && (
            <Modal title="打开 3D 编辑器" close={() => setEditorEntry(false)}>
              <p>
                新建空白场景，再从模型库反复添加模型；也可到「我的模型」打开组装草稿。
              </p>
              <div className="dialog-actions">
                <button
                  className="primary"
                  disabled={busy}
                  onClick={() => {
                    setEditorEntry(false);
                    open();
                  }}
                >
                  新建场景
                </button>
                <button
                  onClick={() => {
                    setEditorEntry(false);
                    go("assembly");
                  }}
                >
                  查看组装草稿
                </button>
              </div>
            </Modal>
          )}
          {detail && "status" in detail && (
            <>
              <div className="workshop-page-head model-page-head task-result-heading">
                <div>
                  <h1>{detail.name}</h1>
                  <p>
                    <span title={detail.id}>
                      任务 #
                      {detail.id.length > 12
                        ? detail.id.slice(0, 8) + "…"
                        : detail.id}
                    </span>{" "}
                    ／ {detail.kind === "image" ? "图片／视频" : "文字"}生成
                  </p>
                </div>
                <button onClick={closeDetail} disabled={busy}>
                  返回任务中心
                </button>
              </div>
              <div className="task-result-grid">
                <TaskPreview key={detail.id} task={detail} />
                <div className="workspace-panel result-decision">
                  <small className="task-ready-label">待入库</small>
                  <h2>检查生成结果</h2>
                  <p>
                    核对六张图。外观没问题就保存；需要设尺寸，可直接保存并校准。
                  </p>
                  <details className="task-result-details">
                    <summary>任务详情</summary>
                    <dl>
                      <dt>任务编号</dt>
                      <dd>{detail.id}</dd>
                      <dt>生成方式</dt>
                      <dd>
                        {detail.kind === "image"
                          ? "图片／视频生成"
                          : "文字生成"}
                      </dd>
                      <dt>状态</dt>
                      <dd>{statuses[detail.status] ?? detail.status}</dd>
                    </dl>
                  </details>
                  <label className="result-name">
                    模型名称{" "}
                    <input
                      ref={resultName}
                      value={name}
                      maxLength={64}
                      aria-invalid={!!formError}
                      aria-describedby={formError ? "save-error" : undefined}
                      onChange={(e) => {
                        setName(e.target.value);
                        setFormError("");
                      }}
                    />
                  </label>
                  {formError && !discarding && (
                    <p className="full-line" role="alert" id="save-error">
                      {formError}
                    </p>
                  )}
                  <div className="dialog-actions">
                    <button
                      className="primary"
                      disabled={busy}
                      onClick={() => decide(detail, "save", true)}
                    >
                      保存并校准
                    </button>
                    <button
                      disabled={busy}
                      onClick={() => decide(detail, "save")}
                    >
                      仅保存
                    </button>
                    <button
                      className="result-discard"
                      disabled={busy}
                      onClick={() => setDiscarding(true)}
                    >
                      <Trash2 />
                      废弃结果
                    </button>
                  </div>
                </div>
              </div>
            </>
          )}
          {detail &&
            (discarding && "status" in detail ? (
              <Modal title="废弃生成结果" close={closeDetail}>
                <p>该结果不会保存到模型库。任务记录仍可查看。</p>
                {formError && <p role="alert">{formError}</p>}
                <div className="dialog-actions">
                  <button disabled={busy} onClick={() => setDiscarding(false)}>
                    返回预览
                  </button>
                  <button
                    className="danger"
                    disabled={busy}
                    onClick={() => decide(detail, "discard")}
                  >
                    确认废弃
                  </button>
                </div>
              </Modal>
            ) : !("status" in detail) ? (
              <Preview key={detail.id} item={detail} close={closeDetail}>
                {detail.editable || !detail.locked ? (
                  <button disabled={busy} onClick={() => open(detail)}>
                    {detail.editable ? "编辑组装" : "尺寸校准"}
                  </button>
                ) : null}
                <button
                  className="primary"
                  disabled={busy}
                  onClick={() => enqueue(detail)}
                >
                  加入本次组装
                </button>
              </Preview>
            ) : null)}
          {deleting && (
            <Modal
              title="删除"
              close={() => {
                if (!busy) setDeleting(undefined);
              }}
            >
              <p>
                <strong>{deleting.name}</strong>
              </p>
              {formError && <p role="alert">{formError}</p>}
              <div className="dialog-actions">
                <button
                  disabled={busy}
                  onClick={() => {
                    setDeleting(undefined);
                    setFormError("");
                  }}
                >
                  取消
                </button>
                <button
                  className="danger"
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      const path =
                        "catalog/" + assetPath(deleting.id) + "/delete";
                      const expectedRevision = assets.revision;
                      const key = JSON.stringify([path, expectedRevision]);
                      if (deleteRequest.current?.key !== key)
                        deleteRequest.current = { key, id: uid() };
                      await request<{ id: string; revision: number }>(path, {
                        expectedRevision,
                        requestId: deleteRequest.current.id,
                      });
                      deleteRequest.current = undefined;
                      setPrepared((models) =>
                        models.filter((m) => m.asset.id !== deleting.id),
                      );
                      setDeleting(undefined);
                      setNotice("模型已删除。");
                      await refresh();
                    }, setFormError)
                  }
                >
                  确认删除
                </button>
              </div>
            </Modal>
          )}
        </main>
      </div>
    </div>
  );
}
