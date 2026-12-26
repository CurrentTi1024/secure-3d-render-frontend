import {
  Boxes,
  Bot,
  ChevronRight,
  ListChecks,
  LockKeyhole,
} from "lucide-react";
import { t } from "../../i18n/locale";
import type { RouteBridge } from "../../shared/workshop-route";
export function ReadOnlyWorkbench({
  move,
  selectionRequired = false,
}: {
  move: RouteBridge["move"];
  selectionRequired?: boolean;
}) {
  const entries = [
    ["single", t("我的模型"), t("檢視已儲存的單體與組裝模型。"), Boxes],
    ["tasks", t("任務中心"), t("檢視任務狀態與生成結果。"), ListChecks],
    ["library", "Robot Library", t("檢視機器人資源庫的既有模型。"), Bot],
  ] as const;
  return (
    <div className="readonly-workbench" data-testid="workspace-readonly-home">
      <div className="readonly-workbench-title">
        <span className="readonly-hero-icon">
          <LockKeyhole size={25} aria-hidden="true" />
        </span>
        <div>
          <h1>{t(selectionRequired ? "選擇隊伍以編輯" : "唯讀瀏覽")}</h1>
          {selectionRequired && (
            <p>{t("管理員請在左下方隊伍下拉選單選擇要編輯的隊伍。")}</p>
          )}
        </div>
      </div>
      <div className="readonly-workbench-entries">
        {entries.map(([tab, label, description, Icon]) => (
          <button
            type="button"
            key={tab}
            onClick={() => move({ kind: "page", tab })}
          >
            <span className="readonly-entry-icon">
              <Icon size={23} aria-hidden="true" />
            </span>
            <span className="readonly-entry-copy">
              <strong>{label}</strong>
              {description && <small>{description}</small>}
            </span>
            <ChevronRight size={19} aria-hidden="true" />
          </button>
        ))}
      </div>
    </div>
  );
}
