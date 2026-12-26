import { useEffect, useState } from "react";
import {
  Boxes,
  Bot,
  ChevronRight,
  ListChecks,
  LockKeyhole,
} from "lucide-react";
import { t } from "../../i18n/locale";
import { postWorkshop } from "../../shared/stage-http";
import type { AssetList, AssetSummary } from "../../shared/request";
import type { RouteBridge } from "../../shared/workshop-route";
export function ReadOnlyWorkbench({
  move,
  teamId,
  expectedWorkspaceId,
  selectionRequired = false,
}: {
  move: RouteBridge["move"];
  teamId?: string;
  expectedWorkspaceId?: string;
  selectionRequired?: boolean;
}) {
  const [recent, setRecent] = useState<AssetSummary>();
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    void postWorkshop<AssetList>(
      "asset/list",
      { scope: "assembly", page: 1, pageSize: 9 },
      { teamId, expectedWorkspaceId, signal: controller.signal },
    )
      .then((result) => {
        if (!controller.signal.aborted) {
          setRecent(result.items[0]);
          setLoaded(true);
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, [teamId, expectedWorkspaceId]);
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
          <p>
            {t(
              selectionRequired
                ? "管理員請在左下方隊伍下拉選單選擇要編輯的隊伍。"
                : "此隊伍的歷史成果仍可檢視。",
            )}
          </p>
        </div>
      </div>
      {loaded && (
        <div className="readonly-recent">
          <div>
            <small>{t("最近儲存的組裝")}</small>
            <h2>{recent?.name ?? t("尚無已儲存模型")}</h2>
          </div>
          {recent && (
            <button
              type="button"
              onClick={() => move({ kind: "page", tab: "assembly" })}
            >
              {t("檢視組裝歷史")}
              <ChevronRight aria-hidden="true" size={16} />
            </button>
          )}
        </div>
      )}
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
