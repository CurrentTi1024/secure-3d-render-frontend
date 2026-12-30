import { locale, t } from "../i18n/locale";
import {
  interactiveBusyMessages,
  videoTrackingMessages,
  videoInvalidFramesMessages,
} from "../i18n/video-tracking";
import { QueueRequestError, isWorkspaceNameConflict } from "./stage-http";

/** Translate only locally manufactured notices; never rewrite backend business or HTTP errors. */
export function issueCopy(error: QueueRequestError) {
  if (isWorkspaceNameConflict(error))
    return t("此名稱已存在，請輸入其他名稱。");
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
    case "MODEL_NAME_INVALID":
      return t("名稱不得包含不支援字元，且最多 {0} 個字元。", [128]);
    case "Invalid model name.":
      return t("請填寫模型名稱。");
    case "Unsupported media content.":
      return t("請選擇有效的 PNG、JPEG、MP4 或 WebM 檔案。");
    case "Invalid preview response.":
      return t("無法產生預覽");
    case "VIDEO_SEGMENT_RESPONSE_SCHEMA":
    case "VIDEO_SEGMENT_RESPONSE_DIMENSIONS":
    case "VIDEO_SEGMENT_RESPONSE_FRAME":
    case "VIDEO_SEGMENT_RESPONSE_MASK":
      return t("無法產生預覽") + " (" + error.message + ")";
    case "Video display timeline cannot be matched. Please transcode the video.":
      return t("影片方向或尺寸不符，請轉檔後重試。");
    case "VIDEO_TRACKING_INCOMPLETE":
    case "Invalid tracked frames.":
      return videoInvalidFramesMessages[locale];
    case "Video tracking is incomplete. Adjust the target and try again.":
      return t("請重試同一筆分割要求，或重新選擇影片。");
    default:
      return t("操作失敗，請重試。");
  }
}
