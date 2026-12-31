import type { WorkshopRoute } from "../shared/workshop-route";
import { demoIds } from "./competition-transport";
const page = (tab: "home" | "image" | "text" | "assembly"): WorkshopRoute => ({
  kind: "page",
  tab,
  ...(tab === "text" ? { intent: "tool" as const } : {}),
});
const task = (id: "demo-image" | "demo-text"): WorkshopRoute => ({
  kind: "task",
  id,
});
const model = (id: string): WorkshopRoute => ({
  kind: "editor",
  mode: "model",
  id,
});
const openAssembly: WorkshopRoute = { kind: "editor", mode: "new" };
export type Checkpoint = {
  stage: 0 | 1 | 2 | 3 | 4;
  title: string;
  note: string;
  route: WorkshopRoute;
  hold?: number;
};
export const checkpoints: readonly Checkpoint[] = [
  {
    stage: 0,
    title: "準備播放",
    note: "以 12 吋晶圓自動上料工作站為例，從設備、夾爪到組裝及報名預覽。",
    route: page("home"),
  },
  {
    stage: 1,
    title: "開啟多視角圖片生成",
    note: "同一台設備，不同角度。依上限上傳不同照片，本例取三張。",
    route: page("image"),
  },
  {
    stage: 1,
    title: "上傳多張照片，逐張打點和確認 Mask",
    note: "每張照片獨立標註，確認所有遮罩後命名並送出一次生成任務。",
    route: page("image"),
  },
  {
    stage: 1,
    title: "ISO 優先，核對設備七個視角",
    note: "查閱同一設備各角度的生成結果。",
    route: task("demo-image"),
  },
  {
    stage: 1,
    title: "驗收設備",
    note: "結果不符可廢棄；本例驗收合格，選擇儲存並校正。",
    route: task("demo-image"),
  },
  {
    stage: 1,
    title: "校正設備尺寸至 1200 mm",
    note: "將生成設備的尺寸校正並儲存至我的模型。",
    route: task("demo-image"),
  },
  {
    stage: 1,
    title: "設備表面預覽與清理",
    note: "可裁切時示範圈選、深度和前後比較；本例只預覽、不改動設備。",
    route: model(demoIds.machine),
  },
  {
    stage: 2,
    title: "用文字定義晶圓邊緣夾爪",
    note: "模型名稱、需求描述、兩輪 PromptCheck、最後確認才提交生成 URDF。",
    route: page("text"),
  },
  {
    stage: 2,
    title: "核對夾爪七個視角",
    note: "ISO 優先，核對夾指和安裝面。",
    route: task("demo-text"),
  },
  {
    stage: 2,
    title: "儲存夾爪並校正尺寸",
    note: "確認合格後校正至 325 mm，保持 URDF 關節比例。",
    route: task("demo-text"),
  },
  {
    stage: 3,
    title: "進入空白組裝畫布",
    note: "開始組裝全新的參賽作品。",
    route: openAssembly,
  },
  {
    stage: 3,
    title: "加入設備與標準機械手臂",
    note: "分別在模型庫檢視 ISO／可用視角，確認後加入場景。",
    route: openAssembly,
  },
  {
    stage: 3,
    title: "加入已驗收的晶圓夾爪",
    note: "同一場景中同時組裝 GLB 與 URDF 模型。",
    route: openAssembly,
  },
  {
    stage: 3,
    title: "移動機械手臂並調整朝向",
    note: "以 XYZ 位置及旋轉調整工作站。",
    route: openAssembly,
  },
  {
    stage: 3,
    title: "安裝夾爪至手臂末端法蘭",
    note: "選擇夾爪後按「安裝到模型」，預覽末端法蘭並確認安裝。",
    route: openAssembly,
  },
  {
    stage: 3,
    title: "調整關節，確認夾爪跟隨",
    note: "調整 J1、J2，查看整合後的姿態。",
    route: openAssembly,
  },
  {
    stage: 3,
    title: "ISO 視角切換與整站預覽",
    note: "七視角保持展開；核對整站各角度。",
    route: openAssembly,
  },
  {
    stage: 3,
    title: "命名並儲存參賽組裝",
    note: "保存目前設備、手臂與夾爪的完整組裝。",
    route: openAssembly,
  },
  {
    stage: 4,
    title: "挑選作品並檢視參賽提交",
    note: "帶入剛儲存的組裝與版本；這只預覽，不會提交報名。",
    route: page("assembly"),
  },
];
