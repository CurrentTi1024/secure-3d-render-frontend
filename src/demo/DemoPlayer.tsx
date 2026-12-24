import { useEffect, useRef, useState, type MouseEvent } from "react";
import { createPortal } from "react-dom";
import { MousePointer2 } from "lucide-react";
import { Workshop } from "../Workshop";
import { RegistrationPreview } from "../features/workbench/RegistrationPreview";
import { t } from "../i18n/locale";
import { WorkshopMediaProvider } from "../shared/workshop-media";
import { routeFor, type WorkshopRoute } from "../shared/workshop-route";
import { checkpoints, registrationQuery } from "./checkpoints";
import { fabExampleArtwork, fabExampleNames } from "./fab-example-art.mjs";
import { createDemoTransport } from "./fixture-transport";
import "./demo-player.css";

type Status = "waiting" | "playing" | "paused" | "complete" | "manual";
const last = checkpoints.length - 1;
const delay = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));
const label = (element: HTMLElement) =>
  element.getAttribute("aria-label") || element.textContent?.trim() || "";

function visible(element: HTMLElement) {
  const rect = element.getBoundingClientRect();
  return (
    rect.width > 0 &&
    rect.height > 0 &&
    getComputedStyle(element).visibility !== "hidden" &&
    !(element instanceof HTMLButtonElement && element.disabled)
  );
}

export function DemoPlayer() {
  const [transport] = useState(createDemoTransport);
  const [index, setIndex] = useState(0);
  const [settled, setSettled] = useState(true);
  const [route, setRoute] = useState<WorkshopRoute>(checkpoints[0].route);
  const [version, remount] = useState(0);
  const mountSequence = useRef(0);
  const [selection, choose] = useState(registrationQuery);
  const [status, setStatus] = useState<Status>("waiting");
  const [dialog, setDialog] = useState<HTMLDialogElement>();
  const [cursor, setCursor] = useState<{ x: number; y: number }>();
  const moving = useRef<Status>("waiting");
  const workspace = useRef<HTMLDivElement>(null);
  const progress = useRef<HTMLDivElement>(null);
  const focusAfterNavigation = useRef(false);
  const controller = useRef<AbortController>();
  const marked = useRef<HTMLElement>();
  const currentEntry = checkpoints[index];

  function transportStatus(next: Status) {
    moving.current = next;
    setStatus(next);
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
    const root = workspace.current;
    if (!root) return;
    const watch = () => {
      setDialog(
        root.querySelector<HTMLDialogElement>("dialog[open]") ?? undefined,
      );
    };
    const observer = new MutationObserver(watch);
    observer.observe(root, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["open"],
    });
    return () => {
      observer.disconnect();
      controller.current?.abort();
    };
  }, []);
  useEffect(() => {
    if (focusAfterNavigation.current) {
      progress.current?.focus();
      focusAfterNavigation.current = false;
    }
  }, [index, version]);

  useEffect(() => {
    if (status !== "manual" || (index !== 2 && index !== 6)) return;
    const root = workspace.current;
    if (!root) return;
    let done = false;
    const prime = () => {
      if (done) return;
      const first = Array.from(
        root.querySelectorAll<HTMLElement>(".generation-page button"),
      ).find(
        (el) =>
          visible(el) &&
          label(el) === t(index === 2 ? "使用範例照片" : "填入範例"),
      );
      if (first) {
        done = true;
        first.click();
      }
    };
    const observer = new MutationObserver(prime);
    observer.observe(root, { childList: true, subtree: true });
    prime();
    return () => observer.disconnect();
  }, [index, status, version]);

  function snapshot(
    step: number,
    from = step,
    target = checkpoints[step].route,
  ) {
    transport.restore(from);
    clearCue();
    choose(registrationQuery);
    setRoute(target);
    setIndex(step);
    setSettled(moving.current !== "playing");
    const mounted = ++mountSequence.current;
    remount(mounted);
    return mounted;
  }
  function seek(step: number) {
    if (step < 0 || step > last) return;
    stop("manual");
    focusAfterNavigation.current = true;
    snapshot(step);
  }

  function onLink(event: MouseEvent<HTMLDivElement>) {
    const target = event.target as HTMLElement;
    const anchor = target.closest<HTMLAnchorElement>("a[href]");
    if (!anchor) return;
    event.preventDefault();
    const url = new URL(anchor.href, window.location.href);
    if (url.origin !== window.location.origin) return;
    const base = import.meta.env.BASE_URL;
    const path =
      base !== "/" && url.pathname.startsWith(base)
        ? "/" + url.pathname.slice(base.length)
        : url.pathname;
    const next = routeFor(path, url.searchParams);
    if (next.kind === "registration") choose(url.searchParams);
    if (
      next.kind !== "legacy" &&
      next.kind !== "not-found" &&
      next.kind !== "admin"
    )
      setRoute(next);
  }

  async function play() {
    if (moving.current === "playing") return;
    if (moving.current === "paused") {
      transportStatus("playing");
      return;
    }
    controller.current?.abort();
    const token = new AbortController();
    controller.current = token;
    transportStatus("playing");
    const start = index === last ? 1 : index + 1;
    const check = () => {
      if (token.signal.aborted) throw token.signal.reason;
    };
    async function wait(ms: number) {
      for (let remaining = ms; remaining > 0; ) {
        check();
        const slice = Math.min(remaining, 45);
        await delay(slice);
        if (moving.current === "playing") remaining -= slice;
      }
      check();
    }
    async function mount(step: number, from?: number, target?: WorkshopRoute) {
      const expected = String(snapshot(step, from, target));
      while (workspace.current?.dataset.demoMount !== expected) await wait(25);
    }
    async function find(selector: string, byLabel?: string) {
      for (let i = 0; i < 50; i++) {
        check();
        const matches =
          workspace.current?.querySelectorAll<HTMLElement>(selector);
        const element = [...(matches || [])].find(
          (el) =>
            visible(el) && (byLabel === undefined || label(el) === byLabel),
        );
        if (element) return element;
        await wait(50);
      }
      return undefined;
    }
    async function cue(element: HTMLElement | undefined, click = false) {
      if (!element) return false;
      check();
      element.scrollIntoView({ block: "nearest", inline: "nearest" });
      clearCue();
      marked.current = element;
      element.classList.add("demo-player-target");
      const rect = element.getBoundingClientRect();
      setCursor({
        x: rect.left + rect.width / 2,
        y: rect.top + rect.height / 2,
      });
      await wait(280);
      if (click && element.isConnected) {
        if (element.classList.contains("generation-photo")) {
          element.dispatchEvent(
            new MouseEvent("click", {
              bubbles: true,
              clientX: rect.left + rect.width * 0.52,
              clientY: rect.top + rect.height * 0.53,
            }),
          );
        } else element.click();
      }
      await wait(220);
      return true;
    }
    const button = (name: string, scope = "") =>
      find(scope + " button", t(name));
    async function review() {
      const front = await find(
        ".task-preview .six-tile, .task-preview button",
        t("放大{0}", [t("正面")]),
      );
      if (await cue(front, true)) {
        await cue(
          await find("dialog[open] button", t("檢視{0}", [t("左側")])),
          true,
        );
        await cue(await find("dialog[open] button", t("關閉預覽")), true);
      }
    }
    async function fillNumber(
      element: HTMLElement | null | undefined,
      value: string,
    ) {
      if (!(element instanceof HTMLInputElement) || !(await cue(element)))
        return;
      element.focus();
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )?.set?.call(element, value);
      element.dispatchEvent(new Event("input", { bubbles: true }));
      element.blur();
      await wait(210);
    }
    async function pickModel(name: string) {
      const item = await find(".studio-catalog-item", name);
      return (
        (await cue(item, true)) &&
        (await cue(await find(".studio-catalog-add"), true))
      );
    }
    async function selectOption(
      element: HTMLElement | undefined,
      value: string,
    ) {
      if (!(element instanceof HTMLSelectElement) || !(await cue(element)))
        return false;
      element.value = value;
      element.dispatchEvent(new Event("change", { bubbles: true }));
      await wait(175);
      return true;
    }
    async function fillJoint(name: string, value: number) {
      const element = await find(".properties input[type=range]", name);
      if (!(element instanceof HTMLInputElement) || !(await cue(element)))
        return;
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )?.set?.call(element, String(value));
      element.dispatchEvent(new Event("input", { bubbles: true }));
      await wait(110);
      element.dispatchEvent(
        new KeyboardEvent("keyup", { bubbles: true, key: "ArrowRight" }),
      );
      await wait(125);
    }
    const sceneButton = (name: string) => find(".studio-scene-item", name);
    async function runStep(step: number) {
      if (step === 2) {
        await mount(step, 1);
        if (await cue(await button("使用範例照片"), true)) {
          await cue(await find(".generation-photo"), true);
          if (await find(".generation-mask img[alt]:not([alt=''])"))
            await cue(await button("確認目標並送出"), true);
        }
        return;
      }
      if (step === 5 || step === 9) {
        await mount(step, step - 1, checkpoints[step - 1].route);
        await cue(await button("儲存並校正", ".result-decision"), true);
        const field = await find(".properties .axes input[type='number']");
        await fillNumber(field, step === 5 ? "1200" : "325");
        if (!field) await mount(step);
        return;
      }
      if (step === 6) {
        await mount(step, 5, { kind: "page", tab: "library", intent: "arm" });
        const standardArm = await find(
          "article.card button",
          t("檢視") + " " + fabExampleNames.arm + " " + t("規格"),
        );
        if (await cue(standardArm, true)) {
          await cue(await find("dialog[open] button", t("關閉預覽")), true);
        }
        setRoute(checkpoints[step].route);
        await cue(await button("填入範例"), true);
        await cue(await find(".generation-panel button.primary"), true);
        return;
      }
      if (step === 18) {
        await mount(step, step, { kind: "page", tab: "assembly" });
        await cue(await find("button.assembly-pick", t("挑選參賽")), true);
        const link = await find(".entry-selection-actions a");
        if (!(await cue(link, true))) await mount(step);
        return;
      }
      if (step === 11) {
        await mount(step, 10, { kind: "editor", mode: "new" });
        await cue(await button("選擇模型", ".studio-empty"), true);
        const machine = await pickModel(fabExampleNames.machine);
        const category = await find(
          ".studio-library-category[data-category='arm']:not([open]) > summary",
        );
        await cue(category, true);
        const vendor = await find(
          ".studio-library-vendor[data-vendor='demo-robotics']:not([open]) > summary",
        );
        await cue(vendor, true);
        const arm = await pickModel(fabExampleNames.arm);
        if (!machine || !arm) await mount(step);
        return;
      }
      if (step === 12) {
        await mount(step, 11);
        if (!(await pickModel(fabExampleNames.gripper))) await mount(step);
        return;
      }
      if (step === 13) {
        await mount(step, 12);
        if (await cue(await sceneButton(fabExampleNames.arm), true)) {
          const field = (heading: string, axis: string) => {
            const pane = workspace.current?.querySelector(".properties");
            return Array.from(pane?.querySelectorAll("h4") ?? [])
              .find((el) => el.textContent === t(heading))
              ?.parentElement?.querySelector<HTMLElement>(
                ".axes label:nth-child(" + axis + ") input",
              );
          };
          await fillNumber(field("位置 · mm", "1"), "380");
          await fillNumber(field("位置 · mm", "3"), "190");
          await fillNumber(field("旋轉 · °", "3"), "30");
        } else await mount(step);
        return;
      }
      if (step === 14) {
        await mount(step, 13);
        await cue(await sceneButton(fabExampleNames.gripper), true);
        if (await cue(await button("安裝到模型", ".properties"), true)) {
          const target = await find(
            ".studio-mount-form label:nth-of-type(1) select",
          );
          const link = await find(
            ".studio-mount-form label:nth-of-type(2) select",
          );
          await selectOption(target, "arm");
          await selectOption(link, "flange");
          if (
            !(await cue(await button("確認安裝", ".studio-mount-form"), true))
          )
            await mount(step);
        } else await mount(step);
        return;
      }
      if (step === 15) {
        await mount(step, 14);
        await cue(await sceneButton(fabExampleNames.arm), true);
        await fillJoint("J1", 0.436332);
        await fillJoint("J2", -0.523599);
        return;
      }
      if (step === 17) {
        await mount(step, 16);
        const item = await sceneButton(fabExampleNames.arm);
        if (await cue(item, true)) {
          const first = await find(".properties h4 + .axes input");
          if (first instanceof HTMLInputElement) {
            const value = first.valueAsNumber;
            if (Number.isFinite(value))
              await fillNumber(first, String(value + 1));
          }
          await cue(await button("儲存", ".studio"), true);
        }
        return;
      }
      await mount(step);
      if (step === 3 || step === 7) await review();
      if (step === 16) {
        await cue(await button("預覽", ".studio"), true);
        await cue(await button("退出預覽", ".studio"), true);
      }
      if (checkpoints[step].focus)
        await cue(await find(checkpoints[step].focus!));
    }
    try {
      for (let step = start; step <= last; step++) {
        check();
        await runStep(step);
        setSettled(true);
        await wait(checkpoints[step].hold ?? (step <= 3 ? 900 : 1350));
        clearCue();
      }
      transportStatus("complete");
    } catch (error) {
      if (!token.signal.aborted) {
        console.error("Workshop demo could not continue", error);
        stop();
      }
    }
  }

  function pause() {
    if (moving.current !== "playing") return;
    transportStatus("paused");
    clearCue();
  }
  function manual() {
    if (moving.current === "playing" || moving.current === "paused") stop();
  }

  const controls = (portal = false) => (
    <div
      className={"demo-player-bar" + (portal ? " demo-player-modal-bar" : "")}
      role="region"
      aria-label="完整流程示範"
      onKeyDown={(event) => {
        if (event.altKey || event.ctrlKey || event.metaKey) return;
        if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
          event.preventDefault();
          seek(index + (event.key === "ArrowLeft" ? -1 : 1));
        }
      }}
    >
      <div
        className="demo-player-progress"
        ref={portal ? undefined : progress}
        tabIndex={-1}
      >
        <small>
          操作示範 · {index} / {last}
        </small>
        <p aria-live="polite">
          <strong>{currentEntry.title}</strong>
          {" · "}
          {currentEntry.note}
        </p>
      </div>
      <div className="demo-player-buttons">
        <button
          type="button"
          onClick={status === "playing" ? pause : () => void play()}
        >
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
            window.location.assign(import.meta.env.BASE_URL);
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
      data-demo-step={index}
      data-demo-status={status}
      data-demo-settled={settled}
    >
      {controls()}
      <div
        className="demo-player-workspace"
        ref={workspace}
        data-demo-mount={version}
        onClickCapture={onLink}
        onPointerDownCapture={(event) => {
          if (
            event.isTrusted &&
            !(event.target as HTMLElement).closest(".demo-player-bar")
          )
            manual();
        }}
        onKeyDownCapture={(event) => {
          if (
            event.isTrusted &&
            !["Tab", "Shift", "Control", "Alt", "Meta"].includes(event.key) &&
            !(event.target as HTMLElement).closest(".demo-player-bar")
          )
            manual();
        }}
      >
        <WorkshopMediaProvider resolve={transport.media}>
          {route.kind === "registration" ? (
            <RegistrationPreview
              request={transport.request}
              query={selection}
              key={version}
            />
          ) : (
            <Workshop
              key={version}
              request={transport.request}
              showSaveOnly={false}
              generationArtwork={fabExampleArtwork}
              registrationHref={import.meta.env.BASE_URL + "registration"}
              routing={{
                current: route,
                move: setRoute,
                editorGuard: () => {},
              }}
            />
          )}
        </WorkshopMediaProvider>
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
