import { ExternalLink } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { t } from "../../i18n/locale";
import { WorkshopApiError } from "../../shared/request";
import type { Asset } from "../../shared/types";
import type { LibraryResourceLink } from "../../shared/request";
import type { LibraryAdminAdapter } from "./library-admin-contract";
import { libraryReferenceLabels, safeReferenceUrl } from "./library-reference";

export function LibraryReference({
  href,
  children,
  iconOnly = false,
}: {
  href?: string;
  children?: React.ReactNode;
  iconOnly?: boolean;
}) {
  const safe = safeReferenceUrl(href);
  return safe ? (
    <a
      className={
        "library-reference-link" + (iconOnly ? " library-card-reference" : "")
      }
      aria-label={iconOnly ? libraryReferenceLabels().label : undefined}
      data-tooltip={iconOnly ? libraryReferenceLabels().label : undefined}
      href={safe}
      target="_blank"
      rel="noopener noreferrer"
    >
      {!iconOnly && (children ?? libraryReferenceLabels().label)}
      <ExternalLink size={13} aria-hidden="true" />
    </a>
  ) : null;
}
export function ManufacturerLineups({
  links = [],
}: {
  links?: readonly LibraryResourceLink[];
}) {
  const { directory } = libraryReferenceLabels();
  const valid = Array.isArray(links)
    ? links.filter(
        (link) =>
          link &&
          typeof link.id === "string" &&
          typeof link.label === "string" &&
          typeof link.url === "string" &&
          link.label.trim() &&
          safeReferenceUrl(link.url),
      )
    : [];
  if (!valid.length) return null;
  return (
    <div
      className="library-reference-directory"
      role="group"
      aria-label={directory}
    >
      <div className="library-reference-title">
        <ExternalLink size={15} aria-hidden="true" />
        {directory}
      </div>
      <nav aria-label={directory}>
        {valid.map(({ id, label, url }) => (
          <LibraryReference key={id} href={url}>
            {label}
          </LibraryReference>
        ))}
      </nav>
    </div>
  );
}

export function LibraryReferenceEditor({
  adapter,
  asset,
  revision,
  onChange,
  onAccessLost,
}: {
  adapter: LibraryAdminAdapter;
  asset: Asset;
  revision: number;
  onChange: (referenceUrl?: string) => void;
  onAccessLost: () => void;
}) {
  const labels = libraryReferenceLabels();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(asset.referenceUrl ?? "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const request = useRef<AbortController>();
  const launch = useRef<HTMLButtonElement>(null);
  useEffect(() => () => request.current?.abort(), []);
  function close() {
    setError("");
    setOpen(false);
    requestAnimationFrame(() => launch.current?.focus());
  }
  return !open ? (
    <button
      type="button"
      ref={launch}
      onClick={() => {
        setValue(asset.referenceUrl ?? "");
        setOpen(true);
      }}
    >
      {labels.edit}
    </button>
  ) : (
    <form
      className="library-reference-editor"
      onSubmit={async (event) => {
        event.preventDefault();
        if (request.current || !adapter.setReference) return;
        const sanitized = safeReferenceUrl(value.trim());
        if (value.trim() && !sanitized) {
          setError(labels.invalid);
          return;
        }
        const controller = new AbortController();
        request.current = controller;
        setBusy(true);
        setError("");
        try {
          const allowed = await adapter
            .checkAccess(controller.signal)
            .catch(() => false);
          if (controller.signal.aborted) return;
          if (!allowed) return onAccessLost();
          const receipt = await adapter.setReference(
            asset.id,
            sanitized ?? null,
            revision,
            controller.signal,
          );
          if (controller.signal.aborted) return;
          onChange(safeReferenceUrl(receipt.referenceUrl));
          close();
        } catch (exception) {
          if (!controller.signal.aborted) {
            if (exception instanceof WorkshopApiError && exception.code === 403)
              return onAccessLost();
            setError(
              exception instanceof WorkshopApiError
                ? exception.message.slice(0, 240)
                : t("無法儲存，請重試。"),
            );
          }
        } finally {
          request.current = undefined;
          if (!controller.signal.aborted) setBusy(false);
        }
      }}
    >
      <label>
        {labels.label}
        <input
          autoFocus
          type="url"
          maxLength={2048}
          dir="ltr"
          placeholder="https://"
          disabled={busy}
          value={value}
          onChange={(event) => setValue(event.currentTarget.value)}
        />
      </label>
      {error && <span role="alert">{error}</span>}
      <div>
        <button type="button" disabled={busy} onClick={close}>
          {t("取消")}
        </button>
        <button
          type="submit"
          disabled={busy || (asset.referenceUrl ?? "") === value.trim()}
        >
          {t("儲存")}
        </button>
      </div>
    </form>
  );
}
