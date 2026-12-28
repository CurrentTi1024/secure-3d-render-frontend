import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  CirclePlay,
  Pause,
  Maximize2,
  X,
} from "lucide-react";
import { type AccessContext } from "../shared/request";
import { locale } from "../i18n/locale";
import { workshopPath } from "../shared/workshop-path";
import "./current-guide.css";

type GuideStep = {
  section: number;
  key: string;
  title: [string, string];
  note: [string, string];
  capability?:
    | "multi"
    | "cut"
    | "library"
    | "teams"
    | "superadmin"
    | "registration";
};
const chapters = [
  ["工作台", "Workbench"],
  ["圖片與影片", "Image & video"],
  ["文字建模", "Text to CAD"],
  ["任務與模型", "Jobs & models"],
  ["3D 編輯", "3D editor"],
  ["管理", "Administration"],
] as const;
const steps: readonly GuideStep[] = [
  {
    section: 0,
    key: "home",
    title: ["從工作台開始", "Start on the workbench"],
    note: [
      "依照四個步驟建立模型、組裝及檢視。這些畫面使用合成資料，不會建立任何真實任務。",
      "Follow the four steps to create, assemble and review. This guide uses synthetic examples and creates no live jobs.",
    ],
  },
  {
    section: 0,
    key: "team-switch",
    title: ["選擇隊伍空間", "Choose a team"],
    note: [
      "左下角選擇隊伍；高亮圓點代表目前空間。切換後只顯示該空間有權瀏覽的資料。",
      "Choose a team at the lower left. The highlighted dot indicates the active workspace.",
    ],
  },
  {
    section: 1,
    key: "modes",
    title: ["三種生成模式", "Three generation modes"],
    note: [
      "多角度照片適合同一設備的不同視角；單張照片快速建模，影片適合連續影格。以目前系統支援的模式為準。",
      "Use multiple angles of the same object, one photo for quick modeling, or a video for consecutive frames. Only enabled modes can be used.",
    ],
    capability: "multi",
  },
  {
    section: 1,
    key: "single",
    title: ["單張照片", "One photo"],
    note: [
      "選擇一張 JPG、JPEG 或 PNG；檔案大小以目前環境設定為準。",
      "Choose one JPG, JPEG or PNG; the current environment determines the file-size limit.",
    ],
  },
  {
    section: 1,
    key: "multi-upload",
    title: ["加入同一物體的多個角度", "Add multiple views"],
    note: [
      "點選或拖放多張照片。尾端加號追加、X 刪除；左右箭頭只捲動縮圖列。",
      "Choose or drop photos. Use + to add and X to remove; arrows scroll the thumbnail rail.",
    ],
    capability: "multi",
  },
  {
    section: 1,
    key: "multi-mark",
    title: ["獨立標記每張照片", "Mark each image independently"],
    note: [
      "點選目標的保留／排除點，再點分割預覽。清空標記只會影響該張。",
      "Mark include/exclude points and preview segmentation. Clearing affects only the selected photo.",
    ],
    capability: "multi",
  },
  {
    section: 1,
    key: "multi-mask",
    title: ["核對分割遮罩", "Review the mask"],
    note: [
      "右側顯示分割遮罩；確認後才會切換下一張。已確認的其他照片不受影響。",
      "Review the mask on the right. Confirm before moving to the next photo.",
    ],
    capability: "multi",
  },
  {
    section: 1,
    key: "multi-name",
    title: ["填寫名稱，確認後一起送出", "Name and submit together"],
    note: [
      "所有照片確認且名稱填妥後只建立一筆任務。未填名稱會顯示紅框及提示，保留已完成的遮罩。",
      "Submit one job after all masks are confirmed. Missing names are highlighted without losing the masks.",
    ],
    capability: "multi",
  },
  {
    section: 1,
    key: "video-upload",
    title: ["上傳一段影片", "Upload a video"],
    note: [
      "選擇 MP4 或 WebM；系統先檢查大小及影片秒數。超限不會呼叫生成服務。",
      "Choose one MP4 or WebM. File size and duration are checked before the provider receives a request.",
    ],
  },
  {
    section: 1,
    key: "video-segment",
    title: ["截取影格與分割", "Capture a frame and segment"],
    note: [
      "截取清楚的影格、標記設備、按分割預覽。必要時可增加其他影格的標記。",
      "Capture a clear frame, mark the object and preview segmentation. Add other marked frames if needed.",
    ],
  },
  {
    section: 1,
    key: "video-preview",
    title: ["追蹤影片並播放遮罩", "Track and play the mask preview"],
    note: [
      "核對分割後點追蹤影片。播放或拖曳進度確認遮罩；影格不足時不允許送出。畫面為測試素材，非真實 AI 結果。",
      "After segmentation, track the video and play or scrub the mask preview. Insufficient frames block generation. This is a synthetic test clip.",
    ],
  },
  {
    section: 2,
    key: "text-input",
    title: ["描述要生成的模型", "Describe the model"],
    note: [
      "可選範例快速開始，填寫模型名稱及完整需求。",
      "Choose an example to start, then enter a model name and the desired specification.",
    ],
  },
  {
    section: 2,
    key: "text-question",
    title: ["回答需求引導問題", "Answer guided questions"],
    note: [
      "選擇單選或多選答案，也可以直接輸入補充。等待時不要重新整理頁面。",
      "Select answers or provide free-text details. Do not refresh during the prompt check.",
    ],
  },
  {
    section: 2,
    key: "text-confirm",
    title: ["確認最終需求", "Confirm the final specification"],
    note: [
      "核對完整規格；確認通過才派送生成，需修改則繼續補充。",
      "Review the full specification. Generation only starts after confirmation passes; otherwise revise the details.",
    ],
  },
  {
    section: 3,
    key: "queue",
    title: ["追蹤任務進度", "Track jobs"],
    note: [
      "在任務中心依狀態、來源與名稱搜尋；結果待儲存後才可核對。",
      "Filter by status, source and model name. Review results once they are ready.",
    ],
  },
  {
    section: 3,
    key: "retry",
    title: ["失敗時重新提交", "Retry a failed job"],
    note: [
      "失敗且可重試的任務顯示重新提交。等待時按鈕暫停，避免連點。",
      "Retry eligible failed jobs. The button is disabled while the request is pending.",
    ],
  },
  {
    section: 3,
    key: "result",
    title: ["七視角驗收及儲存", "Review and save seven views"],
    note: [
      "預設等角 ISO，另外六個正視角可放大核對。確認後儲存並校正，或廢棄不符合的結果。",
      "Start with ISO and inspect the six orthographic views. Save and calibrate, or discard the unsuitable result.",
    ],
  },
  {
    section: 3,
    key: "import",
    title: ["匯入已有的模型", "Import an existing model"],
    note: [
      "從我的模型匯入 GLB 或 URDF 套件，檔名自動帶入且可修改。",
      "Import a GLB or URDF package in My Models. The filename is prefilled and editable.",
    ],
  },
  {
    section: 3,
    key: "library",
    title: ["搜尋 Robot Library", "Browse Robot Library"],
    note: [
      "使用類型、廠商與名稱搜尋，檢視模型及等角縮圖。一般成員只會看到已公開資產。",
      "Filter by category, vendor and name. Members see published assets and preview thumbnails.",
    ],
  },
  {
    section: 4,
    key: "editor-source",
    title: ["預覽後加入模型", "Preview before adding"],
    note: [
      "選擇現有 GLB 與 URDF 模型、核對預覽再加入同一畫布。",
      "Preview existing GLB and URDF assets before adding them to the same canvas.",
    ],
  },
  {
    section: 4,
    key: "editor-iso",
    title: ["固定展開七視角", "Keep the seven-view picker open"],
    note: [
      "左下方圓形按鈕預設收合。展開後 ISO 置首，切換視角不會收合；再次點圓形按鈕才收合。",
      "The circular picker starts collapsed. ISO appears first; switching views keeps it open until you click the circle again.",
    ],
  },
  {
    section: 4,
    key: "editor-measure",
    title: ["調整姿勢與量測", "Adjust poses and measure"],
    note: [
      "選中模型後使用移動、旋轉或尺寸控制；量測需選取兩點。圖層預覽保持後端渲染，不下載模型原檔。",
      "Select an object to move, rotate or resize; choose two points to measure. The browser receives rendered images, not model files.",
    ],
  },
  {
    section: 4,
    key: "editor-cut",
    title: ["移除 GLB 表面", "Trim a GLB surface"],
    note: [
      "在可裁切的單一 GLB 編輯器選取矩形、圓形／橢圓或多邊形，設定深度、先預覽再確認。",
      "For an eligible single GLB, select a rectangle, ellipse/circle or polygon, set depth, preview and confirm.",
    ],
    capability: "cut",
  },
  {
    section: 4,
    key: "editor-save",
    title: ["儲存組裝作品", "Save the assembly"],
    note: [
      "確認組裝名稱，名稱未填或重複時會提示並保留場景。儲存前可復原或重做。",
      "Enter the assembly name. Missing or duplicate names preserve the scene and show a warning. Undo/redo is available before saving.",
    ],
  },
  {
    section: 4,
    key: "assembly",
    title: ["挑選參賽組裝", "Select an assembly"],
    note: [
      "在我的組裝中挑選已儲存的作品；報名資格與凍結由正式流程決定。",
      "Choose a saved assembly. Eligibility and submission locking follow the official registration process.",
    ],
    capability: "registration",
  },
  {
    section: 5,
    key: "admin-library",
    title: ["管理 Robot Library", "Manage Robot Library"],
    note: [
      "管理員可上傳、發布、編輯、邏輯刪除及下載公開或未公開資產。",
      "Administrators can upload, publish, edit, soft-delete and download library assets.",
    ],
    capability: "library",
  },
  {
    section: 5,
    key: "admin-teams",
    title: ["查詢隊伍與唯讀設定", "Manage team read-only access"],
    note: [
      "管理員可搜尋隊伍、查看成員並切換唯讀；沒有新增或刪除隊伍操作。",
      "Administrators can search teams, view members and toggle read-only access; team creation and deletion are not provided.",
    ],
    capability: "teams",
  },
  {
    section: 5,
    key: "admin-roles",
    title: ["管理員角色", "Manage administrator roles"],
    note: [
      "僅超級管理員能管理普通管理員。角色變更由後端驗證。",
      "Only super administrators can manage ordinary administrators. Role changes are validated by the backend.",
    ],
    capability: "superadmin",
  },
];
export function CurrentGuide({ context }: { context: AccessContext }) {
  const zh = locale === "zh-TW";
  const copy = ([a, b]: readonly [string, string]) => (zh ? a : b);
  const available = steps.filter((s) => {
    switch (s.capability) {
      case "multi":
        return context.features?.multiImageGeneration === true;
      case "cut":
        return context.features?.surfaceCut === true;
      case "library":
        return context.libraryAdmin;
      case "teams":
        return context.isAdmin;
      case "superadmin":
        return context.isSuperAdmin === true || context.priority === 0;
      case "registration":
        return context.permissions.canSubmitRegistration;
      default:
        return (
          s.key !== "team-switch" ||
          context.isAdmin ||
          context.workspaces.length > 1
        );
    }
  });
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [zoom, setZoom] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const navRef = useRef<HTMLElement>(null);
  const stage = available[index] ?? available[0];
  const last = available.length - 1;
  const go = (next: number) => {
    setPlaying(false);
    setIndex(Math.max(0, Math.min(last, next)));
  };
  useEffect(() => {
    if (!playing) return;
    if (index === last) {
      setPlaying(false);
      return;
    }
    const timer = window.setTimeout(
      () => setIndex((i) => Math.min(last, i + 1)),
      5500,
    );
    return () => window.clearTimeout(timer);
  }, [playing, index, last]);
  useEffect(() => {
    if (zoom) dialog.current?.showModal();
    else dialog.current?.close();
  }, [zoom]);
  useEffect(() => {
    const upcoming = available[index + 1];
    if (upcoming) {
      const img = new Image();
      img.src = workshopPath("/demo/current-guide/" + upcoming.key + ".webp");
    }
  }, [index]);
  useEffect(() => {
    const nav = navRef.current;
    const active = nav?.querySelector<HTMLElement>('[aria-current="step"]');
    if (!nav || !active) return;
    const a = active.getBoundingClientRect(),
      b = nav.getBoundingClientRect();
    if (a.top < b.top) nav.scrollTop += a.top - b.top - 8;
    else if (a.bottom > b.bottom) nav.scrollTop += a.bottom - b.bottom + 8;
  }, [index]);
  const returnParams = new URLSearchParams(location.search);
  returnParams.delete("demo");
  returnParams.delete("from");
  returnParams.delete("concept");
  const back =
    import.meta.env.BASE_URL + (returnParams.size ? "?" + returnParams : "");
  const image = workshopPath("/demo/current-guide/" + stage.key + ".webp");
  const groups = chapters
    .map((label, section) => ({
      label,
      section,
      steps: available.filter((s) => s.section === section),
    }))
    .filter((c) => c.steps.length);
  return (
    <main
      className="current-guide"
      data-guide-step={index}
      data-guide-key={stage.key}
      data-guide-playing={playing}
      onKeyDown={(e) => {
        if (
          zoom ||
          ["BUTTON", "A", "INPUT"].includes((e.target as HTMLElement).tagName)
        )
          return;
        if (e.key === "ArrowRight") {
          e.preventDefault();
          go(index + (document.dir === "rtl" ? -1 : 1));
        } else if (e.key === "ArrowLeft") {
          e.preventDefault();
          go(index + (document.dir === "rtl" ? 1 : -1));
        }
      }}
    >
      <header className="current-guide-header">
        <a href={back} className="current-guide-return">
          <ArrowLeft size={17} aria-hidden="true" />
          {copy(["返回工作台", "Back to workbench"])}
        </a>
        <div>
          <span className="current-guide-kicker">Robotic 3D Workbench</span>
          <h1>{copy(["操作示範", "Product walkthrough"])}</h1>
        </div>
        <span className="current-guide-badge">
          {copy([
            "合成範例・不會送出真實任務",
            "Synthetic example · no real submission",
          ])}
        </span>
      </header>
      <div className="current-guide-layout">
        <nav
          className="current-guide-chapters"
          ref={navRef}
          aria-label={copy(["操作章節", "Guide chapters"])}
        >
          {groups.map((group) => (
            <div key={group.section}>
              <h2>{copy(group.label)}</h2>
              {group.steps.map((step) => {
                const n = available.indexOf(step);
                return (
                  <button
                    key={step.key}
                    type="button"
                    aria-current={n === index ? "step" : undefined}
                    onClick={() => go(n)}
                  >
                    <small>{String(n + 1).padStart(2, "0")}</small>
                    <span>{copy(step.title)}</span>
                  </button>
                );
              })}
            </div>
          ))}
        </nav>
        <article
          className="current-guide-card"
          tabIndex={0}
          aria-label={copy(stage.title)}
        >
          <div className="current-guide-step-head">
            <div>
              <small aria-live="polite">
                {index + 1} / {available.length} ·{" "}
                {copy(chapters[stage.section])}
              </small>
              <h2>{copy(stage.title)}</h2>
              <p>{copy(stage.note)}</p>
            </div>
            <button
              type="button"
              className="current-guide-expand"
              aria-label={copy(["放大畫面", "Enlarge screenshot"])}
              onClick={() => {
                setPlaying(false);
                setZoom(true);
              }}
            >
              <Maximize2 size={20} aria-hidden="true" />
            </button>
          </div>
          <footer className="current-guide-controls">
            <button
              type="button"
              disabled={index === 0}
              onClick={() => go(index - 1)}
            >
              <ArrowLeft size={17} aria-hidden="true" />
              {copy(["上一步", "Previous"])}
            </button>
            <button
              type="button"
              className="current-guide-play"
              onClick={() => {
                if (playing) {
                  setPlaying(false);
                  return;
                }
                if (index === last) setIndex(0);
                setPlaying(true);
              }}
            >
              {playing ? (
                <Pause size={19} aria-hidden="true" />
              ) : (
                <CirclePlay size={19} aria-hidden="true" />
              )}
              {playing
                ? copy(["暫停", "Pause"])
                : copy(["自動播放", "Auto play"])}
            </button>
            <button
              type="button"
              disabled={index === last}
              onClick={() => go(index + 1)}
            >
              {copy(["下一步", "Next"])}
              <ArrowRight size={17} aria-hidden="true" />
            </button>
          </footer>
          <progress
            aria-label={copy(["示範進度", "Guide progress"])}
            value={index + 1}
            max={available.length}
          />
          <figure className="current-guide-image">
            <img key={stage.key} src={image} alt={copy(stage.title)} />
          </figure>
          <p className="current-guide-caption">
            {copy([
              "實際工作台畫面擷取（測試素材、繁體中文）；圖片中的容量或資料僅供示範，以你的環境設定為準。",
              "Actual workbench capture using synthetic data (Traditional Chinese); sample limits and data may differ from your environment.",
            ])}
          </p>
        </article>
      </div>
      <dialog
        ref={dialog}
        className="current-guide-zoom"
        onCancel={() => setZoom(false)}
      >
        <button
          type="button"
          aria-label={copy(["關閉", "Close"])}
          onClick={() => setZoom(false)}
        >
          <X size={22} aria-hidden="true" />
        </button>
        <img src={zoom ? image : undefined} alt={copy(stage.title)} />
      </dialog>
    </main>
  );
}
