import { t } from "../../i18n/locale";
import { SegmentedControl } from "../../shared/SegmentedControl";
import type { TextFormat } from "./text-prompt";

export function TextFormatField({
  format,
  onChange,
}: {
  format: TextFormat;
  onChange: (format: TextFormat) => void;
}) {
  return (
    <div className="generation-field generation-format-field">
      <span>{t("模型格式")}</span>
      <SegmentedControl
        label={t("模型格式")}
        options={[
          { value: "glb", label: "GLB" },
          { value: "urdf", label: "URDF" },
        ]}
        value={format}
        onChange={onChange}
      />
      <small>
        {t(
          format === "glb"
            ? "GLB：適合固定機臺、零件，可調整尺寸。"
            : "URDF：適合機械手臂、夾爪，可調整關節。",
        )}
      </small>
    </div>
  );
}
