import type { KeyboardEvent } from "react";
import "./segmented-control.css";

type Segment<Value extends string> = {
  value: Value;
  label: string;
  count?: number;
};

export function SegmentedControl<Value extends string>({
  label,
  options,
  value,
  onChange,
  className,
}: {
  label: string;
  options: readonly Segment<Value>[];
  value?: Value;
  onChange: (value: Value) => void;
  className?: string;
}) {
  function navigate(event: KeyboardEvent<HTMLDivElement>) {
    const buttons = Array.from(
      event.currentTarget.querySelectorAll<HTMLButtonElement>("button"),
    );
    const current = buttons.indexOf(event.target as HTMLButtonElement);
    if (current === -1 || event.altKey || event.ctrlKey || event.metaKey)
      return;
    const rtl = getComputedStyle(event.currentTarget).direction === "rtl";
    let next: number;
    switch (event.key) {
      case "Home":
        next = 0;
        break;
      case "End":
        next = options.length - 1;
        break;
      case "ArrowRight":
      case "ArrowLeft":
      case "ArrowDown":
      case "ArrowUp": {
        const forward =
          event.key === "ArrowDown" ||
          event.key === (rtl ? "ArrowLeft" : "ArrowRight");
        next = (current + (forward ? 1 : -1) + options.length) % options.length;
        break;
      }
      default:
        return;
    }
    event.preventDefault();
    buttons[next].focus();
    if (options[next].value !== value) onChange(options[next].value);
  }

  return (
    <div
      className={["segmented-control", className].filter(Boolean).join(" ")}
      role="radiogroup"
      aria-label={label}
      onKeyDown={navigate}
    >
      {options.map((option, index) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={option.value === value}
          tabIndex={option.value === value || (!value && index === 0) ? 0 : -1}
          onClick={() => {
            if (option.value !== value) onChange(option.value);
          }}
        >
          <span>{option.label}</span>
          {option.count !== undefined && (
            <span className="segmented-count">{option.count}</span>
          )}
        </button>
      ))}
    </div>
  );
}
