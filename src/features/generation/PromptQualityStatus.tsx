import { RobotRunner } from "../../shared/RobotRunner";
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
          <RobotRunner running={checking} />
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
