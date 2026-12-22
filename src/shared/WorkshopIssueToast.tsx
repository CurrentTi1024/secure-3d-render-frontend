import { issueCopy } from "./issue-copy";
import { useEffect, useRef, useState } from "react";
import { t } from "../i18n/locale";
import { QueueRequestError } from "./stage-http";
export function WorkshopIssueToast() {
  const [issue, setIssue] = useState<QueueRequestError>();
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const last = useRef<{ key: string; at: number }>();
  useEffect(() => {
    const handle = (event: Event) => {
      const next = (event as CustomEvent<QueueRequestError>).detail;
      if (!(next instanceof QueueRequestError)) return;
      const key = `${next.severity}:${next.message}`;
      if (last.current?.key === key && Date.now() - last.current.at < 3000)
        return;
      last.current = { key, at: Date.now() };
      clearTimeout(timer.current);
      setIssue(next);
      timer.current = setTimeout(() => setIssue(undefined), 6000);
    };
    window.addEventListener("workshop-api-issue", handle);
    return () => {
      window.removeEventListener("workshop-api-issue", handle);
      clearTimeout(timer.current);
    };
  }, []);
  if (!issue) return null;
  return (
    <aside
      className={`workshop-api-toast ${issue.severity}`}
      role={issue.severity === "error" ? "alert" : "status"}
    >
      <span>{issueCopy(issue)}</span>
      <button
        type="button"
        aria-label={t("關閉")}
        onClick={() => setIssue(undefined)}
      >
        ×
      </button>
    </aside>
  );
}
