import { locale, t } from "../i18n/locale";
import {
  interactiveBusyMessages,
  videoTrackingMessages,
} from "../i18n/video-tracking";
import { QueueRequestError } from "./stage-http";

/** Translate only locally manufactured notices; never rewrite backend business or HTTP errors. */
export function issueCopy(error: QueueRequestError) {
  if (error.origin !== "client") return error.message;
  switch (error.message) {
    case "IMAGE2CAD_BUSY_EXHAUSTED":
      return interactiveBusyMessages[locale];
    case "READ_ONLY_WORKSPACE":
      return t("僅供瀏覽，無法操作。");
    case "WORKSPACE_SELECTION_REQUIRED":
      return t("選擇隊伍以編輯");
    case "INSUFFICIENT_VALID_FRAMES":
      return videoTrackingMessages[locale][0];
    case "TRACKING_LOST":
      return videoTrackingMessages[locale][1];
    case "INSUFFICIENT_VIEW_COVERAGE":
      return videoTrackingMessages[locale][2];
    case "Invalid model name.":
      return t("請填寫模型名稱。");
    case "Invalid preview response.":
      return t("無法產生預覽");
    case "Video display timeline cannot be matched. Please transcode the video.":
      return t("影片方向或尺寸不符，請轉檔後重試。");
    case "Video tracking is incomplete. Adjust the target and try again.":
      return t("請重試同一筆分割要求，或重新選擇影片。");
    default:
      return t("操作失敗，請重試。");
  }
}
