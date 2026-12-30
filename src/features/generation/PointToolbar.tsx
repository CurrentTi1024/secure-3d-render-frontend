import { Eraser, Redo2, Undo2 } from "lucide-react";
import { t } from "../../i18n/locale";
import { annotationCopy } from "../../i18n/annotation";
import type { PointHistory } from "./point-history";

export type PointTool = "keep" | "exclude" | "erase";

export function PointToolbar({
  tool,
  onTool,
  history,
  onUndo,
  onRedo,
  disabled,
}: {
  tool: PointTool;
  onTool: (tool: PointTool) => void;
  history: PointHistory;
  onUndo: () => void;
  onRedo: () => void;
  disabled?: boolean;
}) {
  return (
    <div className="generation-point-tools generation-controls">
      <button
        type="button"
        disabled={disabled}
        aria-pressed={tool === "keep"}
        onClick={() => onTool("keep")}
      >
        {t("＋ 保留")}
      </button>
      <button
        type="button"
        disabled={disabled}
        aria-pressed={tool === "exclude"}
        onClick={() => onTool("exclude")}
      >
        {t("− 排除")}
      </button>
      <button
        type="button"
        disabled={disabled}
        aria-pressed={tool === "erase"}
        onClick={() => onTool("erase")}
        title={annotationCopy(0)}
      >
        <Eraser aria-hidden="true" />
        {annotationCopy(0)}
      </button>
      <button
        type="button"
        disabled={disabled || !history.past.length}
        onClick={onUndo}
        aria-label={t("復原")}
        title={t("復原")}
        data-testid="point-undo"
      >
        <Undo2 aria-hidden="true" />
      </button>
      <button
        type="button"
        disabled={disabled || !history.future.length}
        onClick={onRedo}
        aria-label={t("重做")}
        title={t("重做")}
        data-testid="point-redo"
      >
        <Redo2 aria-hidden="true" />
      </button>
    </div>
  );
}
