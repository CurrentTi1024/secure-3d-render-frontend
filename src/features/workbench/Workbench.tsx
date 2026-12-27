import { workshopHref } from "../../shared/workshop-path";
import { t } from "../../i18n/locale";
import {
  Box,
  CirclePlay,
  ChevronRight,
  ArrowUpRight,
  Images,
  Bot,
  Move3d,
  ClipboardCheck,
  TextCursorInput,
  Upload,
  LockKeyhole,
} from "lucide-react";
import { QueueRequestError } from "../../shared/stage-http";
import type { ReactNode } from "react";
import { registrationDestination } from "../../shared/registration";
import "../../styles/workbench-registration.css";
import "../../styles/workbench-art.css";

export type ToolIntent = "arm" | "tool";
type Props = {
  registrationHref?: string;
  readOnly?: boolean;
  selectionRequired?: boolean;
  canSubmitRegistration: boolean;
  teamId?: string;
  waiting: number;
  recent?: string;
  busy: boolean;
  onImage: () => void;
  onText: (intent: ToolIntent) => void;
  onLibrary: (intent: ToolIntent) => void;
  onImport: () => void;
  onAssembly: () => void;
  onHistory: () => void;
  onTasks: () => void;
};
type StepIndex = "01" | "02" | "03" | "04";
function StepGlyph({ index }: { index: StepIndex }) {
  return (
    <svg
      viewBox="0 0 28 28"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.55"
      strokeLinecap="round"
      strokeLinejoin="round"
      focusable="false"
    >
      {index === "01" && (
        <>
          <rect
            x="3.5"
            y="6"
            width="21"
            height="16"
            rx="4"
            fill="var(--step-glyph-fill)"
          />
          <circle cx="16" cy="12" r="1.6" fill="currentColor" stroke="none" />
          <path d="M4 18.3l5.4-4.9 4.4 3.6 3.3-2.7 7.2 5.2" />
          <path d="M8 4.5h4.1" opacity=".6" />
        </>
      )}
      {index === "02" && (
        <>
          <path
            d="M5 23h18M8 23v-2.5a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2V23"
            fill="var(--step-glyph-fill)"
          />
          <path d="M11 18.5l.8-5.4m3.7 5.4-1-5.8m-1.6-3.2 6.3-4.3 2.4 2.9-5.5 4.2" />
          <circle cx="13" cy="11.5" r="3" fill="var(--step-glyph-fill)" />
          <path d="M21.4 7.9l2.7 1.4-.4 3m-1.3-.4 1.3.4 1.5-1.1" />
        </>
      )}
      {index === "03" && (
        <>
          <path
            d="M14 3.5l9 5.1-9 5.1-9-5.1 9-5.1z"
            fill="var(--step-glyph-fill)"
          />
          <path d="M5 8.6v9.8l9 5.1 9-5.1V8.6M14 13.7v9.8M5 13.5l9 5.1 9-5.1" />
          <path d="M9.5 6.1l9 5.1" opacity=".64" />
        </>
      )}
      {index === "04" && (
        <>
          <path
            d="M17.5 5.7h2.3a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H8.2a3 3 0 0 1-3-3v-12a3 3 0 0 1 3-3h2.3"
            fill="var(--step-glyph-fill)"
          />
          <rect x="10.4" y="4" width="7.2" height="3.6" rx="1" fill="#fff" />
          <path d="m10.3 15.3 2.4 2.4 5-5.1" strokeWidth="1.85" />
        </>
      )}
    </svg>
  );
}

function Step({
  index,
  title,
  summary,
  children,
}: {
  index: StepIndex;
  title: string;
  summary: string;
  children: ReactNode;
}) {
  return (
    <li className="workbench-step" data-step={index}>
      <span className="step-index" aria-hidden="true">
        <span className="step-number">{index}</span>
        <span className="step-art" aria-hidden="true">
          <StepGlyph index={index} />
        </span>
      </span>
      <div className="step-copy">
        <h2>{title}</h2>
        <p>{summary}</p>
      </div>
      <div className="step-actions">{children}</div>
    </li>
  );
}

export function Workbench(p: Props) {
  const modeLabel = t(p.selectionRequired ? "選擇隊伍以編輯" : "唯讀模式");
  const blockedReason = t(
    p.selectionRequired
      ? "管理員請在左下方隊伍下拉選單選擇要編輯的隊伍。"
      : "僅供瀏覽，無法操作。",
  );
  function block() {
    window.dispatchEvent(
      new CustomEvent("workshop-api-issue", {
        detail: new QueueRequestError(
          p.selectionRequired
            ? "WORKSPACE_SELECTION_REQUIRED"
            : "READ_ONLY_WORKSPACE",
          "warning",
        ),
      }),
    );
  }
  function tool(action: () => void, disabled = false) {
    return p.readOnly
      ? {
          "aria-disabled": true,
          "data-blocked-reason": blockedReason,
          "aria-description": blockedReason,
          onClick: block,
        }
      : { onClick: action, disabled };
  }
  return (
    <>
      <div className="workbench-title">
        <div className="workbench-heading">
          <h1>{t("建立你的 3D 工作站")}</h1>
          <div className="workbench-heading-badges">
            {p.readOnly && (
              <span className="workbench-badge readonly-home-mode">
                <LockKeyhole size={14} aria-hidden="true" />
                {modeLabel}
              </span>
            )}
            <span className="workbench-badge workbench-step-count">
              {t("4 個步驟")}
            </span>
          </div>
        </div>
        {!p.readOnly && (
          <a
            className="workbench-demo-link"
            href={workshopHref(
              "/workshop-live-demo.html?demo=1&from=workbench",
            )}
          >
            <CirclePlay aria-hidden="true" />
            {t("播放操作示範")}
            <ChevronRight aria-hidden="true" />
          </a>
        )}
      </div>
      {!p.readOnly && p.recent && (
        <div className="workbench-status">
          <div>
            <small>{t("最近儲存的組裝")}</small>
            <h2>{p.recent}</h2>
          </div>
          <button onClick={p.onHistory}>{t("組裝模型")}</button>
        </div>
      )}
      {!p.readOnly && p.waiting > 0 && (
        <div className="workbench-status">
          <div>
            <strong>
              {p.waiting}
              {t("個產生結果等你確認")}
            </strong>
            <small>{t("先核對圖片，再決定是否入庫。")}</small>
          </div>
          <button onClick={p.onTasks}>{t("檢視結果")}</button>
        </div>
      )}
      <ol className="workbench-steps" aria-label={t("推薦流程")}>
        <Step
          index="01"
          title={t("先建立現場場景")}
          summary={t("從照片或影片還原現場，也可直接匯入已有模型。")}
        >
          <button className="primary" {...tool(p.onImage)}>
            {p.readOnly ? <LockKeyhole aria-hidden="true" /> : <Images />}
            Image/Video to CAD
          </button>
          <button {...tool(p.onImport, p.busy)}>
            {p.readOnly ? <LockKeyhole aria-hidden="true" /> : <Upload />}
            {t("匯入現場模型")}
          </button>
        </Step>
        <Step
          index="02"
          title={t("加入機械手臂及工具")}
          summary={t("標準件和自製件可以一起用，同類模型可重複加入。")}
        >
          <div
            className="workbench-tool-group"
            role="group"
            aria-label={t("機械手臂工具")}
          >
            <small aria-hidden="true">{t("機械手臂")}</small>
            <div>
              <button
                data-tool-tone="library"
                data-browse-entry={p.readOnly || undefined}
                onClick={() => p.onLibrary("arm")}
              >
                <Bot />
                Robot Library
              </button>
              <button
                data-tool-tone="generation"
                {...tool(() => p.onText("arm"))}
              >
                {p.readOnly ? (
                  <LockKeyhole aria-hidden="true" />
                ) : (
                  <TextCursorInput />
                )}
                Text to CAD
              </button>
            </div>
          </div>
          <div
            className="workbench-tool-group"
            role="group"
            aria-label={t("夾爪／治具工具")}
          >
            <small aria-hidden="true">{t("夾爪／治具")}</small>
            <div>
              <button
                data-tool-tone="library"
                data-browse-entry={p.readOnly || undefined}
                onClick={() => p.onLibrary("tool")}
              >
                <Bot />
                Robot Library
              </button>
              <button
                data-tool-tone="generation"
                {...tool(() => p.onText("tool"))}
              >
                {p.readOnly ? (
                  <LockKeyhole aria-hidden="true" />
                ) : (
                  <TextCursorInput />
                )}
                Text to CAD
              </button>
            </div>
          </div>
        </Step>
        <Step
          index="03"
          title={t("放進同一個場景")}
          summary={t("擺放模型，調整關節與安裝關係，儲存組裝。")}
        >
          <button className="primary" {...tool(p.onAssembly, p.busy)}>
            {p.readOnly ? <LockKeyhole aria-hidden="true" /> : <Move3d />}
            {t("開始組裝")}
          </button>
          <button
            data-browse-entry={p.readOnly || undefined}
            onClick={p.onHistory}
          >
            <Box />
            {t("我的模型")}
          </button>
        </Step>
        <Step
          index="04"
          title={t("組裝完成，前往參賽提交")}
          summary={t("儲存組裝後，前往參賽提交頁面。")}
        >
          {p.readOnly ? (
            <button
              className="workbench-registration-link"
              type="button"
              {...tool(() => {})}
            >
              <LockKeyhole aria-hidden="true" />
              {t("前往參賽提交")}
            </button>
          ) : p.canSubmitRegistration ? (
            <a
              className="workbench-registration-link"
              href={registrationDestination(
                p.registrationHref ??
                  document
                    .querySelector('meta[name="workshop-registration-url"]')
                    ?.getAttribute("content"),
                undefined,
                workshopHref("/registration"),
                p.teamId,
              )}
            >
              <ClipboardCheck aria-hidden="true" />
              {t("前往參賽提交")}
              <ArrowUpRight aria-hidden="true" />
            </a>
          ) : (
            <span className="workspace-registration-restricted" role="note">
              {t("僅隊伍成員可報名")}
            </span>
          )}
        </Step>
      </ol>
    </>
  );
}
