import {
  forwardRef,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
} from "react";
import { createPortal } from "react-dom";
import "./guided-button.css";

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  /** A disabled action stays keyboard discoverable and cannot execute. */
  reason?: string;
};

export const GuidedButton = forwardRef<HTMLButtonElement, Props>(
  function GuidedButton({ reason, disabled, onClick, ...props }, ref) {
    const blocked = !!disabled;
    const button = useRef<HTMLButtonElement | null>(null);
    const tip = useRef<HTMLSpanElement>(null);
    const [open, setOpen] = useState(false);
    const id = useId();
    const visible = blocked && !!reason && open;
    useLayoutEffect(() => {
      if (!visible) return;
      const place = () => {
        const target = button.current?.getBoundingClientRect();
        const tooltip = tip.current;
        if (!target || !tooltip) return;
        const { width, height } = tooltip.getBoundingClientRect();
        tooltip.style.left =
          Math.max(
            8,
            Math.min(
              innerWidth - width - 8,
              target.left + (target.width - width) / 2,
            ),
          ) + "px";
        tooltip.style.top =
          (target.bottom + height + 8 < innerHeight
            ? target.bottom + 8
            : Math.max(8, target.top - height - 8)) + "px";
        tooltip.style.visibility = "visible";
      };
      place();
      window.addEventListener("resize", place);
      window.addEventListener("scroll", place, true);
      return () => {
        window.removeEventListener("resize", place);
        window.removeEventListener("scroll", place, true);
      };
    }, [visible, reason]);
    return (
      <>
        <button
          {...props}
          ref={(node) => {
            button.current = node;
            if (typeof ref === "function") ref(node);
            else if (ref) ref.current = node;
          }}
          disabled={blocked && !reason}
          aria-disabled={blocked && reason ? true : undefined}
          aria-description={blocked ? reason : undefined}
          aria-describedby={visible ? id : props["aria-describedby"]}
          data-disabled-reason={blocked ? reason : undefined}
          title={blocked && reason ? undefined : props.title}
          onPointerEnter={() => setOpen(true)}
          onPointerLeave={() => setOpen(false)}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onKeyDown={(event) => {
            if (blocked && event.key === "Escape") setOpen(false);
            else props.onKeyDown?.(event);
          }}
          onClick={(event) => {
            if (blocked) {
              event.preventDefault();
              event.stopPropagation();
              setOpen(true);
              return;
            }
            onClick?.(event);
          }}
        />
        {visible &&
          createPortal(
            <span
              ref={tip}
              id={id}
              role="tooltip"
              className="guided-action-tooltip"
            >
              {reason}
            </span>,
            button.current?.closest("dialog") ??
              document.fullscreenElement ??
              document.body,
          )}
      </>
    );
  },
);
