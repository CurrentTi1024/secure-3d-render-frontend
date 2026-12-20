import { isLengthUnit, lengthUnits, type LengthUnit } from "./length-units";
import "./length-units.css";
export function LengthUnitSelect({
  label,
  unit,
  change,
}: {
  label: string;
  unit: LengthUnit;
  change: (newUnit: LengthUnit) => void;
}) {
  return (
    <select
      aria-label={label}
      className="studio-length-unit"
      value={unit}
      onChange={(e) => {
        const next = e.currentTarget.value;
        if (isLengthUnit(next)) change(next);
      }}
    >
      {Object.keys(lengthUnits).map((key) => (
        <option key={key} value={key}>
          {key}
        </option>
      ))}
    </select>
  );
}
