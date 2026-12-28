import type { WorkshopRoute } from "../shared/workshop-route";

const page = (tab: "home" | "image" | "text" | "assembly"): WorkshopRoute =>
  tab === "text"
    ? { kind: "page", tab, intent: "tool" }
    : { kind: "page", tab };
const task = (id: "demo-image" | "demo-text"): WorkshopRoute => ({
  kind: "task",
  id,
});
const model = (id: "demo-machine" | "demo-gripper"): WorkshopRoute => ({
  kind: "editor",
  mode: "model",
  id,
});
const assembly = (): WorkshopRoute => ({
  kind: "editor",
  mode: "assembly",
  id: "demo-assembly",
});
export const registrationQuery = new URLSearchParams({
  assemblyId: "demo-assembly",
  assemblyVersion: "1",
});

export type Checkpoint = {
  title: string;
  note: string;
  route: WorkshopRoute;
  focus?: string;
  hold?: number;
};
export const checkpoints: readonly Checkpoint[] = [
  {
    title: "準備播放",
    note: "歷史概念模擬（非目前正式操作介面）；使用合成資料，不會儲存到你的專案或送出報名。",
    route: page("home"),
  },
  {
    title: "先開啟 Image/Video to CAD",
    note: "上傳前，素材區保持空白。",
    route: page("image"),
    focus: ".photo-stage",
  },
  {
    title: "上傳照片、圈選機臺並送出",
    note: "載入潔淨室範例照片，標註設備，看完分割預覽再送出。",
    route: page("image"),
  },
  {
    title: "機臺多視角：放大正面，切換左側",
    note: "放大一張、切換一次，再關閉大圖。",
    route: task("demo-image"),
    focus: ".task-preview",
  },
  {
    title: "判斷機臺要儲存還是廢棄",
    note: "符合需求就儲存並校正尺寸；不符合就廢棄結果。",
    route: task("demo-image"),
    focus: ".result-decision .dialog-actions",
    hold: 2450,
  },
  {
    title: "驗收合格後儲存，校正機臺為 1200 mm",
    note: "本例驗收合格，直接到真實尺寸校正頁。",
    route: model("demo-machine"),
    focus: ".properties",
  },
  {
    title: "用文字定義 300 mm 晶圓邊緣夾爪",
    note: "填入夾爪範例，送出一次產生任務。",
    route: page("text"),
  },
  {
    title: "夾爪多視角：查看夾指與安裝面",
    note: "放大一張、切換一次，再回到總覽。",
    route: task("demo-text"),
    focus: ".task-preview",
  },
  {
    title: "判斷夾爪要儲存還是廢棄",
    note: "符合需求就儲存並校正尺寸；不符合就廢棄結果。",
    route: task("demo-text"),
    focus: ".result-decision .dialog-actions",
    hold: 2450,
  },
  {
    title: "驗收合格後儲存，校正夾爪為 325 mm",
    note: "本例合格，進入尺寸校正並保持等比。",
    route: model("demo-gripper"),
    focus: ".properties",
  },
  {
    title: "進入空白組裝畫布",
    note: "先從空場景開始，再挑選模型；預覽不會直接加入。",
    route: { kind: "editor", mode: "new" },
    focus: ".studio-empty",
  },
  {
    title: "選預覽再加入：機臺與標準機械手臂",
    note: "在模型庫分別挑選機臺與手臂，核對預覽後加入。",
    route: assembly(),
    focus: "#studio-tree",
  },
  {
    title: "加入已驗收的晶圓夾爪",
    note: "第三件物件加入畫布。選中手臂後可調整位置。",
    route: assembly(),
    focus: "#studio-tree",
  },
  {
    title: "移動並調整機械手臂朝向",
    note: "在同一個 3D 編輯器調整手臂的位置與角度。",
    route: assembly(),
    focus: ".viewport",
  },
  {
    title: "安裝夾爪到末端法蘭",
    note: "夾爪的安裝關係指向手臂末端。",
    route: assembly(),
    focus: ".viewport",
  },
  {
    title: "調整關節，驗證夾爪跟隨",
    note: "手臂關節改變姿勢，夾爪保持連接。",
    route: assembly(),
    focus: ".viewport",
  },
  {
    title: "預覽整站並返回編輯",
    note: "收起兩側面板檢查構圖，再回到編輯。",
    route: assembly(),
  },
  {
    title: "儲存為組裝草稿",
    note: "將機臺、手臂、夾爪儲存在同一份組裝作品。",
    route: assembly(),
  },
  {
    title: "挑選參賽作品並檢視報名頁",
    note: "帶入所選組裝版本。這只是檢視，不會送出報名。",
    route: { kind: "registration" },
  },
];
