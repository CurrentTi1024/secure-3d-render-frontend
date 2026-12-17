export function AxisInputs({
  title,
  values,
  change,
}: {
  title: string;
  values: number[];
  change: (next: number[], i: number) => void;
}) {
  return (
    <div>
      <h4>{title}</h4>
      <div className="axes">
        {values.map((v, i) => (
          <label key={i}>
            {"XYZ"[i]}
            <input
              type="number"
              step="any"
              key={v}
              defaultValue={+v.toFixed(4)}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.currentTarget.blur();
              }}
              onBlur={(e) => {
                const n = e.target.valueAsNumber;
                if (Number.isFinite(n) && n !== +v.toFixed(4))
                  change(
                    values.map((x, j) => (j === i ? n : x)),
                    i,
                  );
                e.target.value = String(+v.toFixed(4));
              }}
            />
          </label>
        ))}
      </div>
    </div>
  );
}
