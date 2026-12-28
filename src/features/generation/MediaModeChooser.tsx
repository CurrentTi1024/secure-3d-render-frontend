import { useState } from "react";
import { Image, Images, Film, Check, LockKeyhole } from "lucide-react";
import { t } from "../../i18n/locale";
import { mediaModeCopy as copy } from "../../i18n/media-modes";
import "./media-modes.css";

export type MediaMode = "single" | "multi" | "video";
export function MediaModeChooser({
  mode,
  multiEnabled,
  hasDraft,
  disabled,
  onSelect,
}: {
  mode: MediaMode;
  multiEnabled: boolean;
  hasDraft: boolean;
  disabled?: boolean;
  onSelect: (mode: MediaMode) => void;
}) {
  const [pending, setPending] = useState<MediaMode>();
  const modes = [
    ["multi", Images, copy("multi"), copy("multiHelp")],
    ["single", Image, copy("single"), copy("singleHelp")],
    ["video", Film, copy("video"), copy("videoHelp")],
  ] as const;
  return (
    <>
      <h2 className="media-mode-heading">
        {multiEnabled ? copy("supportModes") : copy("title")}
      </h2>
      <div
        className="media-mode-chooser"
        role="group"
        aria-label={copy("title")}
      >
        {modes.map(([id, Icon, label, description]) => {
          const unavailable = id === "multi" && !multiEnabled;
          return (
            <button
              type="button"
              key={id}
              data-testid={"media-mode-" + id}
              aria-pressed={mode === id}
              disabled={disabled || unavailable}
              title={unavailable ? copy("unavailable") : undefined}
              onClick={() => {
                if (id === mode) {
                  setPending(undefined);
                  return;
                }
                if (hasDraft) setPending(id);
                else {
                  setPending(undefined);
                  onSelect(id);
                }
              }}
            >
              <span className="media-mode-icon">
                <Icon aria-hidden="true" size={22} />
              </span>
              <span className="media-mode-label">
                <strong>{label}</strong>
                <small>{unavailable ? copy("unavailable") : description}</small>
              </span>
              {id === "multi" && !unavailable && (
                <span className="media-mode-recommended">
                  {copy("recommended")}
                </span>
              )}
              {unavailable ? (
                <LockKeyhole size={15} aria-hidden="true" />
              ) : mode === id ? (
                <Check size={17} aria-hidden="true" />
              ) : null}
            </button>
          );
        })}
      </div>
      {pending && pending !== mode && (
        <div className="media-mode-confirm" role="alert">
          <span>{copy("discard")}</span>
          <div>
            <button
              type="button"
              disabled={disabled}
              onClick={() => setPending(undefined)}
            >
              {t("取消")}
            </button>
            <button
              type="button"
              className="primary"
              disabled={disabled}
              onClick={() => {
                onSelect(pending);
                setPending(undefined);
              }}
            >
              {copy("switch")}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
