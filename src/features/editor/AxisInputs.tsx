import type { ReactNode } from "react";
export function AxisInputs({
  title,
  values,
  change,
  control,
  precision = 4,
  disabled = false,
}: {
  title: string;
  values: number[];
  control?: ReactNode;
  precision?: number;
  disabled?: boolean;
  change: (next: number[], i: number) => void;
}) {
  return (
    <div>
      {control ? (
        <div className="axis-heading">
          <h4>{title}</h4>
          {control}
        </div>
      ) : (
        <h4>{title}</h4>
      )}
      <div className="axes">
        {values.map((v, i) => (
          <label key={i}>
            {"XYZ"[i]}
            <input
              type="number"
              disabled={disabled}
              step="any"
              key={v}
              defaultValue={+v.toFixed(precision)}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.currentTarget.blur();
              }}
              onBlur={(e) => {
                const n = e.target.valueAsNumber;
                if (Number.isFinite(n) && n !== +v.toFixed(precision))
                  change(
                    values.map((x, j) => (j === i ? n : x)),
                    i,
                  );
                e.target.value = String(+v.toFixed(precision));
              }}
            />
          </label>
        ))}
      </div>
    </div>
  );
}
