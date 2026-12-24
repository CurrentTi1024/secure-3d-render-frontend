import { useEffect, useState } from "react";
import { Check, AlertCircle } from "lucide-react";
import { locale } from "../../i18n/locale";
import { promptCheckMessages } from "../../i18n/prompt-check";
import "./prompt-check.css";

export type PromptQuality =
  | { phase: "checking" | "accepted" | "unavailable" }
  | { phase: "rejected"; prompt: string; feedback: string[] };
export function PromptQualityStatus({ status }: { status: PromptQuality }) {
  const copy = promptCheckMessages[locale];
  const [long, setLong] = useState(false);
  useEffect(() => {
    setLong(false);
    if (status.phase !== "checking") return;
    const timer = setTimeout(() => setLong(true), 15000);
    const confirmLeave = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", confirmLeave);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("beforeunload", confirmLeave);
    };
  }, [status.phase]);
  const checking = status.phase === "checking";
  const accepted = status.phase === "accepted";
  return (
    <div
      className="prompt-quality"
      data-phase={status.phase}
      role="status"
      aria-live="polite"
      aria-atomic="true"
    >
      {checking || accepted ? (
        <div className="prompt-quality-motion" aria-hidden="true">
          <svg viewBox="0 0 190 58" fill="none" role="presentation">
            <path
              d="M14 47H176"
              stroke="#c4d7f0"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeDasharray="3 5"
            />
            <g className="prompt-check-cube">
              <path
                d="m126 17 15-8 15 8v17l-15 8-15-8z"
                fill="#6ca6ef"
                stroke="#3174c6"
                strokeWidth="1.8"
                strokeLinejoin="round"
              />
              <path
                d="m126 17 15 9 15-9M141 26v16"
                stroke="#dcecff"
                strokeWidth="1.5"
              />
              <circle cx="157" cy="10" r="2" fill="#84b6ff" />
            </g>
            <g
              className="prompt-check-bot"
              stroke="#3e729e"
              strokeWidth="2"
              strokeLinecap="round"
            >
              <path d="M39 12V8m0 0h4" />
              <rect x="25" y="14" width="31" height="23" rx="8" fill="#fff" />
              <rect
                x="31"
                y="19"
                width="19"
                height="13"
                rx="5"
                fill="#d2e8ff"
                stroke="none"
              />
              <circle cx="37" cy="25" r="1.5" fill="#2b6097" stroke="none" />
              <circle cx="45" cy="25" r="1.5" fill="#2b6097" stroke="none" />
              <path d="M25 25h-5m36 0h5" />
              <path className="prompt-check-leg-a" d="M31 37l-3 7" />
              <path className="prompt-check-leg-b" d="M49 37l4 7" />
              <path d="M12 31h7M9 36h9" stroke="#a9c8e9" strokeWidth="1.5" />
            </g>
          </svg>
          {accepted && <Check className="prompt-check-mark" size={20} />}
        </div>
      ) : (
        <AlertCircle
          className="prompt-quality-alert"
          size={19}
          aria-hidden="true"
        />
      )}
      <div className="prompt-quality-copy">
        <strong>
          {checking
            ? copy[1]
            : accepted
              ? copy[3]
              : status.phase === "rejected"
                ? copy[4]
                : copy[6]}
        </strong>
        {checking && (
          <p
            data-testid="prompt-check-no-refresh"
            className="prompt-quality-stay"
          >
            {copy[7]}
          </p>
        )}
        {checking && long && <p>{copy[2]}</p>}
        {status.phase === "rejected" && (
          <>
            <ul>
              {status.feedback.map((line, i) => (
                <li key={i}>{line}</li>
              ))}
            </ul>
            <p>{copy[5]}</p>
          </>
        )}
      </div>
    </div>
  );
}
