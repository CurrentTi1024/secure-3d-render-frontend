import { useEffect, useRef, useState, type MouseEvent } from "react";
import { createPortal } from "react-dom";
import { MousePointer2 } from "lucide-react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { WorkshopRouter } from "../WorkshopRouter";
import { t } from "../i18n/locale";
import type { AccessContext } from "../shared/request";
import { routeFor, routePath } from "../shared/workshop-route";
import { checkpoints } from "./checkpoints";
import { fabExampleNames } from "./fab-example-art.mjs";
import {
  createCompetitionTransport,
  sampleFiles,
} from "./competition-transport";
import "./demo-player.css";

type Status =
  | "waiting"
  | "playing"
  | "paused"
  | "complete"
  | "manual"
  | "error";
type Transport = ReturnType<typeof createCompetitionTransport>;
// Deliberate reading time for the isolated demonstration, not live requests.
const OPERATION_HOLD_MS = 500;
const CHECKPOINT_HOLD_MS = 1500;
const delay = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));
const label = (element: Element) =>
  element.getAttribute("aria-label") || element.textContent?.trim() || "";
function visible(element: Element) {
  const b = element.getBoundingClientRect();
  return (
    b.width > 0 &&
    b.height > 0 &&
    getComputedStyle(element).visibility !== "hidden" &&
    !element.matches(":disabled")
  );
}
const makeRouter = (path: string) =>
  createMemoryRouter([{ path: "*", element: <WorkshopRouter /> }], {
    initialEntries: [path],
  });

export function DemoPlayer({
  context,
  transport,
}: {
  context: AccessContext;
  transport: Transport;
}) {
  const last = context.permissions.canSubmitRegistration
    ? checkpoints.length - 1
    : 17;
  const [router, setRouter] = useState(() => makeRouter("/"));
  const activeRouter = useRef(router);
  const [mountVersion, bumpMount] = useState(0);
  const [index, setIndex] = useState(0);
  const at = useRef(0);
  const [settled, setSettled] = useState(true);
  const [status, setStatus] = useState<Status>("waiting");
  const moving = useRef<Status>("waiting");
  const [dialog, setDialog] = useState<HTMLDialogElement>();
  const [cursor, setCursor] = useState<{ x: number; y: number }>();
  const [issue, setIssue] = useState("");
  const workspace = useRef<HTMLDivElement>(null);
  const controller = useRef<AbortController>();
  const marked = useRef<Element>();
  const progress = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const modalBarRef = useRef<HTMLDivElement>(null);
  const assemblyReady = useRef(false);
  const stage = checkpoints[index];
  function transportStatus(s: Status) {
    moving.current = s;
    setStatus(s);
  }
  function clearCue() {
    marked.current?.classList.remove("demo-player-target");
    marked.current = undefined;
    setCursor(undefined);
  }
  function stop(next: Status = "manual") {
    controller.current?.abort();
    transportStatus(next);
    clearCue();
  }
  useEffect(() => {
    const observer = new MutationObserver(() =>
      setDialog(
        document.querySelector<HTMLDialogElement>("dialog[open]") ?? undefined,
      ),
    );
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["open"],
    });
    return () => {
      observer.disconnect();
      controller.current?.abort();
      activeRouter.current.dispose();
    };
  }, []);
  useEffect(() => () => router.dispose(), [router]);
  useEffect(() => {
    const area = workspace.current;
    const root = rootRef.current;
    if (!area || !root) return;
    const measure = () =>
      root.style.setProperty(
        "--demo-workspace-height",
        area.clientHeight + "px",
      );
    const observer = new ResizeObserver(measure);
    observer.observe(area);
    measure();
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const bar = modalBarRef.current;
    if (!dialog || !bar) return;
    const measure = () =>
      dialog.style.setProperty(
        "--demo-modal-bar-height",
        Math.ceil(bar.getBoundingClientRect().height) + "px",
      );
    const observer = new ResizeObserver(measure);
    observer.observe(bar);
    measure();
    return () => {
      observer.disconnect();
      dialog.style.removeProperty("--demo-modal-bar-height");
    };
  }, [dialog]);
  function selectStep(step: number) {
    at.current = step;
    setIndex(step);
  }
  const demoMultiLive = context.features?.multiImageGeneration === true;
  function onLink(e: MouseEvent<HTMLDivElement>) {
    const anchor = (e.target as HTMLElement).closest<HTMLAnchorElement>(
      "a[href]",
    );
    if (!anchor) return;
    e.preventDefault();
    const url = new URL(anchor.href, window.location.href);
    if (url.origin !== window.location.origin) return;
    const path =
      import.meta.env.BASE_URL !== "/" &&
      url.pathname.startsWith(import.meta.env.BASE_URL)
        ? "/" + url.pathname.slice(import.meta.env.BASE_URL.length)
        : url.pathname;
    // workshopHref reads the real page query; the memory router must never
    // carry that team's identifier into the isolated synthetic workspace.
    url.searchParams.delete("teamId");
    const target = routeFor(path, url.searchParams);
    if (url.pathname.endsWith("/workshop-live-demo.html")) return;
    if (target.kind === "registration") {
      if (!context.permissions.canSubmitRegistration) return;
      // Always preview locally, even if the host installation configures a real contest URL.
      void activeRouter.current.navigate("/registration?" + url.searchParams);
    } else if (
      target.kind === "page" ||
      target.kind === "task" ||
      target.kind === "editor"
    )
      void activeRouter.current.navigate(path + url.search);
    else if (
      url.searchParams.has("assemblyId") &&
      context.permissions.canSubmitRegistration
    )
      void activeRouter.current.navigate("/registration?" + url.searchParams);
  }
  async function execute(target: number, continuous: boolean, rewind = false) {
    controller.current?.abort();
    const token = new AbortController();
    controller.current = token;
    transportStatus("playing");
    setIssue("");
    setSettled(false);
    const check = () => token.signal.throwIfAborted();
    async function wait(ms: number) {
      for (let n = ms; n > 0; ) {
        check();
        const slice = Math.min(n, 45);
        await delay(slice);
        if (moving.current === "playing") n -= slice;
      }
      check();
    }
    async function find<T extends Element = HTMLElement>(
      selector: string,
      match?: (el: T) => boolean,
      timeout = 8000,
    ) {
      let remaining = timeout;
      while (remaining > 0) {
        check();
        const found = [
          ...document.querySelectorAll<T>(".demo-player-workspace " + selector),
        ].find((el) => visible(el) && (!match || match(el)));
        // A native dialog may be portaled outside the workspace.
        const portal = [
          ...document.querySelectorAll<T>("dialog[open] " + selector),
        ].find((el) => visible(el) && (!match || match(el)));
        if (found || portal) return (found || portal)!;
        await wait(50);
        remaining -= 50;
      }
      throw Error("示範找不到操作項目：" + selector);
    }
    async function cue(el: Element, action?: () => void) {
      check();
      el.scrollIntoView({ block: "nearest", inline: "nearest" });
      clearCue();
      marked.current = el;
      el.classList.add("demo-player-target");
      const r = el.getBoundingClientRect();
      setCursor({ x: r.x + r.width / 2, y: r.y + r.height / 2 });
      await wait(250);
      if (action && el.isConnected) action();
      await wait(OPERATION_HOLD_MS);
    }
    const click = async (el: HTMLElement) => cue(el, () => el.click());
    const button = (name: string, scope = "") =>
      find<HTMLButtonElement>(
        (scope ? scope + " " : "") + "button",
        (el) => label(el) === t(name),
      );
    const testButton = (id: string) =>
      find<HTMLButtonElement>('[data-testid="' + id + '"]');
    async function fill(
      el: HTMLInputElement | HTMLTextAreaElement,
      value: string,
    ) {
      await cue(el, () => {
        el.focus();
        const proto =
          el instanceof HTMLInputElement
            ? HTMLInputElement.prototype
            : HTMLTextAreaElement.prototype;
        Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(el, value);
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.blur();
      });
    }
    async function mount(step: number, route = checkpoints[step].route) {
      check();
      clearCue();
      transport.restore(step);
      const next = makeRouter(routePath(route));
      activeRouter.current = next;
      setRouter(next);
      bumpMount((n) => n + 1);
      await wait(160);
      await find<HTMLElement>("h1, .stage-editor-header", undefined, 8000);
    }
    async function submitPhotos() {
      await click(await testButton("media-mode-multi"));
      await testButton("multi-photo-upload-area");
      const drop = await find<HTMLElement>(".photo-stage");
      const files = await sampleFiles(Math.min(3, transport.max));
      await cue(drop, () => {
        const dt = new DataTransfer();
        files.forEach((file) => dt.items.add(file));
        drop.dispatchEvent(
          new DragEvent("drop", {
            bubbles: true,
            cancelable: true,
            dataTransfer: dt,
          }),
        );
      });
      await fill(
        await find<HTMLInputElement>(
          ".multi-image-page .model-name-control input",
        ),
        fabExampleNames.machine,
      );
      for (const _file of files) {
        const annotate = await find<HTMLElement>(
          '[data-testid="multi-photo-annotate"]',
        );
        await cue(annotate, () => {
          const r = annotate.getBoundingClientRect();
          annotate.dispatchEvent(
            new MouseEvent("click", {
              bubbles: true,
              clientX: r.x + r.width * 0.5,
              clientY: r.y + r.height * 0.5,
            }),
          );
        });
        await click(await button("分割預覽", ".multi-image-page"));
        const confirm = await testButton("multi-confirm-mask");
        await wait(900);
        await click(confirm);
      }
      await click(
        await find<HTMLButtonElement>(".multi-image-page .generation-submit"),
      );
      await find<HTMLButtonElement>(".task-center-review");
    }
    async function review() {
      await find<HTMLElement>(".six-gallery-view");
      const iso = await find<HTMLButtonElement>(".six-gallery-view", (el) =>
        label(el).includes(t("等角視圖")),
      );
      await click(iso);
      // Gallery buttons change the actual current view; stay in the review page.
      const side = await find<HTMLButtonElement>(".six-gallery-view", (el) =>
        label(el).includes(t("左側")),
      );
      await click(side);
      await click(iso);
    }
    async function openDrawer(which: "left" | "right") {
      const drawer = await find<HTMLElement>(".stage-editor-header");
      const aside = workspace.current?.querySelector<HTMLElement>(
        ".stage-" + which + ".stage-editor-drawer",
      );
      if (aside?.hidden) {
        const trigger = [
          ...drawer.querySelectorAll<HTMLButtonElement>(
            ".stage-editor-header-drawers button",
          ),
        ][which === "left" ? 0 : 1];
        if (trigger) await click(trigger);
      }
    }
    async function saveCalibrate(mm: number) {
      await click(await button("儲存並校正"));
      await openDrawer("right");
      await fill(
        await find<HTMLInputElement>(
          ".stage-dimension-panel input[type=number]",
        ),
        String(mm),
      );
      await wait(1200);
      // Preview the new dimension before the next stage.
      await click(await button("儲存", ".stage-editor-footer"));
      await find<HTMLElement>(
        ".stage-asset-list, .workshop-stage-shell h1, .content h1",
      );
    }
    async function cut() {
      await openDrawer("right");
      if (!transport.context.features?.surfaceCut) {
        await cue(await find(".stage-dimension-panel"));
        return;
      }
      await click(await button("移除表面"));
      await find('[data-testid="surface-cut-source-image"]');
      const picker = await find<SVGElement>(
        '[data-testid="surface-cut-region"]',
      );
      await cue(picker);
      (picker as unknown as HTMLElement).focus();
      for (const key of [
        "Enter",
        ...Array(10).fill("ArrowRight"),
        ...Array(8).fill("ArrowDown"),
        "Enter",
      ]) {
        picker.dispatchEvent(
          new KeyboardEvent("keydown", {
            key,
            shiftKey: key.startsWith("Arrow"),
            bubbles: true,
            cancelable: true,
          }),
        );
        await wait(40);
      }
      // Arrow presses represent one continuous drawing gesture; allow the
      // finished region to be read before the next click, like other actions.
      await wait(OPERATION_HOLD_MS);
      await click(await testButton("cut-review-front"));
      await click(await testButton("cut-preview"));
      await testButton("cut-after");
      // Keep the real before/after modal visible until the next checkpoint.
      await wait(1000);
    }
    async function textPrompt() {
      await fill(
        await find<HTMLInputElement>(".model-name-control input"),
        fabExampleNames.gripper,
      );
      await click(await find<HTMLButtonElement>(".generation-fill"));
      await click(await find<HTMLButtonElement>(".generation-submit"));
      await click(await find<HTMLButtonElement>(".prompt-option.single"));
      await click(await testButton("prompt-send"));
      await fill(
        await find<HTMLTextAreaElement>('[data-testid="prompt-answer"]'),
        "雙指邊緣夾持，包絡寬度 325 mm，法蘭孔距 40 mm。",
      );
      await click(await testButton("prompt-send"));
      await click(await testButton("prompt-confirm"));
      await find<HTMLButtonElement>(".task-center-review");
    }
    const sceneButton = (name: string) =>
      find<HTMLButtonElement>(".stage-scene-instance > button", (el) =>
        label(el).includes(name),
      );
    async function add(name: string) {
      await openDrawer("left");
      await click(
        await find<HTMLButtonElement>(".stage-source-list button", (el) =>
          label(el).includes(name),
        ),
      );
      await click(await button("加入到場景"));
      await sceneButton(name);
    }
    async function runAssembly(step: number) {
      if (step === 10) {
        await mount(10);
        await find(".stage-assembly-layout");
        assemblyReady.current = true;
        return;
      }
      if (step === 11) {
        await add(fabExampleNames.machine);
        await add(fabExampleNames.arm);
        await openDrawer("right");
        await fill(
          await find<HTMLInputElement>(".stage-axis-fieldset input"),
          "940",
        );
        return;
      }
      if (step === 12) {
        await add(fabExampleNames.gripper);
        await openDrawer("right");
        await fill(
          await find<HTMLInputElement>(".stage-axis-fieldset input"),
          "650",
        );
        const fields = [
          ...document.querySelectorAll<HTMLInputElement>(
            ".stage-axis-fieldset input",
          ),
        ];
        await fill(fields[2], "650");
        return;
      }
      if (step === 13) {
        await openDrawer("left");
        await click(await sceneButton(fabExampleNames.arm));
        await openDrawer("right");
        const fields = () => [
          ...document.querySelectorAll<HTMLInputElement>(
            ".stage-axis-fieldset input",
          ),
        ];
        await find(".stage-axis-fieldset input");
        await fill(fields()[0], "1150");
        await fill(fields()[2], "260");
        await fill(fields()[4], "30");
        return;
      }
      if (step === 14) {
        await openDrawer("left");
        await click(await sceneButton(fabExampleNames.gripper));
        await openDrawer("right");
        await click(
          await find<HTMLButtonElement>(
            '[data-testid="mount-start"]',
            (el) => !el.disabled,
          ),
        );
        await find<HTMLElement>(
          '[data-testid="mount-target"]',
          (el) => !!el.textContent?.includes(fabExampleNames.arm),
        );
        await find<HTMLElement>(
          '[data-testid="mount-point"]',
          (el) => el.textContent === t("末端法蘭"),
        );
        await click(
          await find<HTMLButtonElement>(
            '[data-testid="mount-confirm"]',
            (el) => !el.disabled,
          ),
        );
        await find<HTMLElement>(
          '[data-testid="mount-status"]',
          (el) => el.textContent === t("已安裝"),
        );
        return;
      }
      if (step === 15) {
        await openDrawer("left");
        await click(await sceneButton(fabExampleNames.arm));
        await openDrawer("right");
        for (const [name, n] of [
          ["J1", 0.436332],
          ["J2", -0.523599],
        ] as const) {
          const field = await find<HTMLInputElement>(
            'input[type="range"]',
            (el) => label(el) === name,
          );
          await cue(field, () => {
            Object.getOwnPropertyDescriptor(
              HTMLInputElement.prototype,
              "value",
            )?.set?.call(field, String(n));
            field.dispatchEvent(new Event("input", { bubbles: true }));
            field.dispatchEvent(
              new KeyboardEvent("keyup", { key: "ArrowRight", bubbles: true }),
            );
          });
        }
        return;
      }
      if (step === 16) {
        await click(await testButton("view-picker-toggle"));
        await click(
          await find<HTMLButtonElement>(
            '.stage-view-options [data-view="front"]',
          ),
        );
        await click(
          await find<HTMLButtonElement>(
            '.stage-view-options [data-view="iso"]',
          ),
        );
        await click(await testButton("view-picker-toggle"));
        await click(await button("預覽", ".stage-editor-footer"));
        await find(".six-gallery-view");
        return;
      }
      if (step === 17) {
        const close = [
          ...document.querySelectorAll<HTMLElement>("dialog[open] button"),
        ].find(
          (el) => visible(el) && [t("關閉預覽"), t("關閉")].includes(label(el)),
        );
        if (close) await click(close);
        await fill(
          await find<HTMLInputElement>(
            ".stage-editor-footer .model-name-control input",
          ),
          fabExampleNames.assembly,
        );
        await click(await button("儲存", ".stage-editor-footer"));
        await find<HTMLElement>(
          ".stage-asset-list, .entry-selection-bar, .assembly-pick, .content h1",
        );
        return;
      }
      if (step === 18) {
        await click(await button("挑選參賽"));
        const link = await find<HTMLAnchorElement>(
          ".entry-selection-actions a",
        );
        await cue(link, () => link.click());
        await find(".registration-preview");
        await find(".selection-summary img");
      }
    }
    async function runStep(step: number) {
      selectStep(step);
      if (step >= 10) {
        if (step === 10 || !assemblyReady.current) {
          await runAssembly(10);
          for (let n = 11; n < step; n++) await runAssembly(n);
        }
        if (step !== 10) await runAssembly(step);
        return;
      }
      assemblyReady.current = false;
      if (step === 0) {
        await mount(0);
        return;
      }
      if (step === 1) {
        await mount(1);
        await click(await testButton("media-mode-multi"));
        return;
      }
      if (step === 2) {
        await mount(1);
        await submitPhotos();
        return;
      }
      if (step === 3 || step === 8) {
        await mount(step);
        await review();
        return;
      }
      if (step === 4) {
        await mount(4);
        await cue(await find(".stage-review-decision"));
        return;
      }
      if (step === 5 || step === 9) {
        await mount(step - 1, checkpoints[step].route);
        await saveCalibrate(step === 5 ? 1200 : 325);
        return;
      }
      if (step === 6) {
        await mount(6);
        await cut();
        return;
      }
      if (step === 7) {
        await mount(6, checkpoints[7].route);
        await textPrompt();
      }
    }
    try {
      if (rewind || target === 0) assemblyReady.current = false;
      for (let step = target; step <= (continuous ? last : target); step++) {
        check();
        setSettled(false);
        await runStep(step);
        setSettled(true);
        await wait(Math.max(CHECKPOINT_HOLD_MS, checkpoints[step].hold ?? 0));
        clearCue();
      }
      transportStatus(continuous ? "complete" : "manual");
    } catch (error) {
      if (!token.signal.aborted) {
        console.error("Competition demo stopped", error);
        setIssue(error instanceof Error ? error.message : "示範未能繼續");
        transportStatus("error");
        setSettled(true);
        clearCue();
      }
    }
  }
  function seek(next: number) {
    if (next < 0 || next > last) return;
    const rewind =
      next <= at.current ||
      moving.current === "playing" ||
      moving.current === "paused";
    void execute(next, false, rewind);
  }
  function play() {
    if (moving.current === "paused") {
      transportStatus("playing");
      return;
    }
    if (moving.current === "playing") return;
    void execute(
      at.current >= last ? 1 : Math.max(1, at.current + 1),
      true,
      at.current >= last,
    );
  }
  function pause() {
    if (moving.current === "playing") {
      transportStatus("paused");
      clearCue();
    }
  }
  function manual() {
    if (at.current >= 10) assemblyReady.current = false;
    if (moving.current === "playing" || moving.current === "paused") {
      stop();
      setSettled(true);
      assemblyReady.current = false;
    }
  }
  const controls = (portal = false) => (
    <div
      className={"demo-player-bar" + (portal ? " demo-player-modal-bar" : "")}
      ref={portal ? modalBarRef : undefined}
      role="region"
      aria-label="完整流程示範"
      onKeyDown={(e) => {
        if (e.altKey || e.ctrlKey || e.metaKey) return;
        if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
          e.preventDefault();
          seek(index + (e.key === "ArrowLeft" ? -1 : 1));
        }
      }}
    >
      <div
        className="demo-player-progress"
        ref={portal ? undefined : progress}
        tabIndex={-1}
      >
        <small className="demo-stage-meta">
          <span className={"demo-stage-chip stage-" + stage.stage}>
            <span aria-hidden="true">
              {["🎬", "📷", "💬", "🛠️", "🏁"][stage.stage]}
            </span>
            {stage.stage
              ? "Step " +
                stage.stage +
                " / 4 · " +
                ["", "設備生成", "工具生成", "工作站組裝", "參賽預覽"][
                  stage.stage
                ]
              : "操作示範"}
          </span>
          <span className="demo-step-counter">
            {index} / {last}
          </span>
        </small>
        <h2 className="demo-stage-title" aria-live="polite">
          {stage.title}
        </h2>
        <p className="demo-stage-note">{stage.note}</p>
        <p className="demo-player-safety">
          <span aria-hidden="true">🔒 </span>合成資料・不會送出真實任務或報名
          {!demoMultiLive ? " · 多視角功能此環境尚未開放，本段僅模擬" : ""}
          {!context.permissions.canSubmitRegistration
            ? " · 此帳戶無報名權限，結束於組裝儲存"
            : ""}
        </p>
        {issue && <p role="alert">{issue}</p>}
      </div>
      <div className="demo-player-buttons">
        <button type="button" onClick={status === "playing" ? pause : play}>
          {status === "playing"
            ? "暫停"
            : status === "paused"
              ? "繼續播放"
              : status === "complete"
                ? "從頭播放"
                : "播放"}
        </button>
        <button
          type="button"
          disabled={index === 0}
          onClick={() => seek(index - 1)}
        >
          上一步
        </button>
        <button
          type="button"
          disabled={index === last}
          onClick={() => seek(index + 1)}
        >
          下一步
        </button>
        <button type="button" disabled={index === 0} onClick={() => seek(0)}>
          回到第一步
        </button>
        <button
          type="button"
          onClick={() => {
            stop();
            const params = new URLSearchParams(location.search);
            for (const key of ["demo", "from", "concept"]) params.delete(key);
            window.location.assign(
              import.meta.env.BASE_URL + (params.size ? "?" + params : ""),
            );
          }}
        >
          結束示範
        </button>
      </div>
    </div>
  );
  const mouse = cursor && status === "playing" && (
    <MousePointer2
      aria-hidden="true"
      className="demo-player-pointer"
      style={{ transform: `translate(${cursor.x}px,${cursor.y}px)` }}
    />
  );
  return (
    <div
      className="demo-player"
      ref={rootRef}
      data-demo-step={index}
      data-demo-status={status}
      data-demo-settled={settled}
    >
      {controls()}
      <div
        className="demo-player-workspace"
        ref={workspace}
        onClickCapture={onLink}
        onAuxClickCapture={(e) => {
          if ((e.target as Element).closest("a[href]")) e.preventDefault();
        }}
        onContextMenuCapture={(e) => {
          if ((e.target as Element).closest("a[href]")) e.preventDefault();
        }}
        onPointerDownCapture={(e) => {
          if (
            e.isTrusted &&
            !(e.target as HTMLElement).closest(".demo-player-bar")
          )
            manual();
        }}
        onKeyDownCapture={(e) => {
          if (
            e.isTrusted &&
            !["Tab", "Shift", "Control", "Alt", "Meta"].includes(e.key) &&
            !(e.target as HTMLElement).closest(".demo-player-bar")
          )
            manual();
        }}
      >
        <RouterProvider key={mountVersion} router={router} />
      </div>
      {dialog
        ? createPortal(
            <>
              {controls(true)}
              {mouse}
            </>,
            dialog,
          )
        : mouse}
    </div>
  );
}
