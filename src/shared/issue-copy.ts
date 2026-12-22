import { t } from "../i18n/locale";
import { QueueRequestError } from "./stage-http";

/** Translate only locally manufactured notices; never rewrite backend business or HTTP errors. */
export function issueCopy(error: QueueRequestError) {
  if (error.origin !== "client") return error.message;
  switch (error.message) {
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
