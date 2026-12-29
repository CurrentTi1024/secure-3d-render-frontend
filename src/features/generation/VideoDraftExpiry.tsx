import { useEffect, useState } from "react";
import { Clock3, CheckCircle2, AlertTriangle } from "lucide-react";
import { locale } from "../../i18n/locale";
import { videoDraftMessages } from "../../i18n/video-tracking";

export function VideoDraftExpiry({
  expiresAt,
  ready,
  disabled,
  onRestart,
}: {
  expiresAt: string;
  ready: boolean;
  disabled: boolean;
  onRestart: () => void;
}) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (ready) return;
    const update = () => setNow(Date.now());
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [expiresAt, ready]);

  const messages = videoDraftMessages[locale];
  const milliseconds = Date.parse(expiresAt) - now;
  const minutes = Math.max(0, Math.ceil(milliseconds / 60_000));
  const state = ready
    ? "ready"
    : milliseconds <= 0
      ? "expired"
      : minutes <= 5
        ? "warning"
        : "active";
  const Icon = ready
    ? CheckCircle2
    : state === "active"
      ? Clock3
      : AlertTriangle;
  return (
    <aside
      className="video-draft-expiry"
      data-testid="video-draft-expiry"
      data-state={state}
    >
      <div role="status">
        <Icon aria-hidden="true" size={17} />
        <span>
          {ready
            ? messages[2]
            : state === "expired"
              ? messages[1]
              : messages[0].replace(
                  "{0}",
                  new Intl.NumberFormat(locale).format(minutes),
                )}
        </span>
      </div>
      {state === "expired" && (
        <button type="button" disabled={disabled} onClick={onRestart}>
          {messages[3]}
        </button>
      )}
    </aside>
  );
}
