import { Upload } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { t } from "../../i18n/locale";
import {
  MODEL_FILE_ACCEPT,
  MODEL_FILE_FORMATS,
  modelDisplayName,
  modelFileIssue,
} from "../../shared/model-names";
import type {
  LibraryAdminAdapter,
  LibraryUpload,
} from "./library-admin-contract";
import { libraryAdminLabels } from "./library-admin-labels";
import { libraryCategories } from "../../shared/library-taxonomy";
import { libraryCategoryLabel } from "./library-category-labels";
import { vendorLabels } from "./vendor-labels";
import "./library-admin.css";

export function LibraryAdminUpload({
  adapter,
  onCancel,
  onUploaded,
  onAccessLost,
}: {
  adapter: LibraryAdminAdapter;
  onCancel: () => void;
  onUploaded: () => void;
  onAccessLost: () => void;
}) {
  const { title, offline } = libraryAdminLabels();
  const [name, setName] = useState("");
  const [manufacturer, setManufacturer] = useState("");
  const [category, setCategory] = useState<LibraryUpload["category"]>();
  const [file, setFile] = useState<File>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const request = useRef<AbortController>();
  const heading = useRef<HTMLHeadingElement>(null);
  const cleanName = modelDisplayName(name);
  const cleanManufacturer = manufacturer.trim();
  const valid = cleanName && cleanManufacturer && category && file;
  const connected = typeof adapter.upload === "function";

  useEffect(() => {
    heading.current?.focus();
    return () => request.current?.abort();
  }, []);

  return (
    <>
      <div className="workshop-page-head">
        <h1 ref={heading} tabIndex={-1}>
          {title}
        </h1>
      </div>
      <form
        className="workspace-panel library-admin-form"
        aria-busy={busy}
        onSubmit={async (event) => {
          event.preventDefault();
          if (request.current || !adapter.upload || !valid) return;
          const controller = new AbortController();
          request.current = controller;
          setBusy(true);
          setError("");
          try {
            let allowed = false;
            try {
              allowed = (await adapter.checkAccess(controller.signal)) === true;
            } catch {
              // No upload without a fresh affirmative permission decision.
            }
            if (controller.signal.aborted) return;
            if (!allowed) {
              onAccessLost();
              return;
            }
            // The host upload endpoint must independently enforce authorization.
            await adapter.upload(
              {
                name: cleanName,
                manufacturer: cleanManufacturer,
                category,
                file,
              },
              controller.signal,
            );
            if (!controller.signal.aborted) onUploaded();
          } catch {
            if (!controller.signal.aborted) setError(t("匯入失敗，請重試。"));
          } finally {
            if (request.current === controller) request.current = undefined;
            if (!controller.signal.aborted) setBusy(false);
          }
        }}
      >
        {!connected && (
          <p className="library-admin-offline" role="status">
            {offline}
          </p>
        )}
        <div className="library-admin-fields">
          <label>
            {t("模型名稱")}
            <input
              maxLength={64}
              required
              disabled={busy}
              value={name}
              onChange={(e) => setName(e.currentTarget.value)}
            />
          </label>
          <label>
            {vendorLabels().label}
            <input
              maxLength={100}
              required
              disabled={busy}
              value={manufacturer}
              onChange={(e) => setManufacturer(e.currentTarget.value)}
            />
          </label>
          <label>
            {t("模型類型")}
            <select
              required
              disabled={busy}
              value={category ?? ""}
              onChange={(e) =>
                setCategory(
                  libraryCategories.find((id) => id === e.currentTarget.value),
                )
              }
            >
              <option value="">—</option>
              {libraryCategories.map((id) => (
                <option key={id} value={id}>
                  {libraryCategoryLabel(id)}
                </option>
              ))}
            </select>
          </label>
          <label className="library-admin-file">
            {t("模型檔案")}
            <input
              type="file"
              accept={MODEL_FILE_ACCEPT}
              required
              disabled={busy}
              aria-describedby="library-file-size"
              onChange={(e) => {
                const next = e.currentTarget.files?.[0];
                const issue = next ? modelFileIssue(next) : "";
                setFile(issue ? undefined : next);
                setError(issue ? t(issue) : "");
                if (issue) e.currentTarget.value = "";
              }}
            />
            <small id="library-file-size">{t(MODEL_FILE_FORMATS)}</small>
          </label>
        </div>
        {error && (
          <p className="model-import-error" role="alert">
            {error}
          </p>
        )}
        <div className="library-admin-actions">
          <button type="button" onClick={onCancel} disabled={busy}>
            {t("取消")}
          </button>
          <button
            className="primary"
            type="submit"
            disabled={!connected || busy || !valid}
          >
            <Upload aria-hidden="true" />
            {busy ? t("正在匯入…") : title}
          </button>
        </div>
      </form>
    </>
  );
}
