import { ModelNameField } from "../../shared/ModelNameField";
import { RobotLoading } from "../../shared/RobotRunner";
import { randomRequestId } from "../../shared/browser-crypto";
import { ArrowLeft, FileBox, Upload } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { t } from "../../i18n/locale";
import { libraryPurpose } from "../../i18n/library-purpose";
import type { LibraryAssetType } from "../../shared/request";
import {
  WorkshopApiError,
  isTerminalUploadFailure,
} from "../../shared/stage-http";

import {
  MODEL_FILE_ACCEPT,
  MODEL_FILE_FORMATS,
  modelDisplayName,
  displayNameProblem,
  modelFileIssue,
} from "../../shared/model-names";
import type {
  LibraryAdminAdapter,
  LibraryTaxonomyKind,
} from "./library-admin-contract";
import { libraryAdminLabels } from "./library-admin-labels";
import {
  libraryFilterCategory,
  type TaxonomyOption,
} from "../../shared/library-taxonomy";
import { LibraryTaxonomyPicker } from "./LibraryTaxonomyPicker";
import { libraryCategoryLabel } from "./library-category-labels";
import { vendorLabels } from "./vendor-labels";
import { libraryReferenceLabels, safeReferenceUrl } from "./library-reference";
import { libraryAdminLayoutLabels } from "./library-admin-layout-labels";
import "../../styles/model-import.css";
import "./library-admin.css";

export function LibraryAdminUpload({
  adapter,
  onCancel,
  onUploaded,
  onAccessLost,
  onBusyChange,
}: {
  adapter: LibraryAdminAdapter;
  onCancel: () => void;
  onUploaded: () => void;
  onAccessLost: () => void;
  onBusyChange?: (busy: boolean) => void;
}) {
  const { title, offline } = libraryAdminLabels();
  const { description, optional } = libraryAdminLayoutLabels();
  const formTitle = useId();
  const formatHint = useId();
  const optionalTip = useId();
  const [reference, setReference] = useState("");
  const referenceLabels = libraryReferenceLabels();
  const [name, setName] = useState("");
  const [nameError, setNameError] = useState("");
  const nameInput = useRef<HTMLInputElement>(null);
  const automaticName = useRef<string>();
  const [manufacturer, setManufacturer] = useState<TaxonomyOption>();
  const [category, setCategory] = useState<TaxonomyOption>();
  const [file, setFile] = useState<File>();
  const [assetType, setAssetType] = useState<LibraryAssetType>("robot");
  const fileField = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    onBusyChange?.(busy);
    return () => onBusyChange?.(false);
  }, [busy, onBusyChange]);
  const request = useRef<AbortController>();
  const attempt = useRef<{ file: File; signature: string; id: string }>();
  const heading = useRef<HTMLHeadingElement>(null);
  const cleanName = modelDisplayName(name).normalize("NFKC");
  const nameLimit = adapter.opaqueCategoryIds ? 256 : 64;
  const categoryId = adapter.opaqueCategoryIds
    ? category?.id
    : libraryFilterCategory(category?.id);
  const valid =
    manufacturer?.id && categoryId && categoryId !== "unclassified" && file;
  useEffect(() => {
    if (nameError && !busy) nameInput.current?.focus();
  }, [nameError, busy]);
  const connected =
    typeof adapter.upload === "function" &&
    typeof adapter.searchTaxonomy === "function";
  const verify = useCallback(
    async (signal: AbortSignal) => {
      let allowed = false;
      try {
        allowed = (await adapter.checkAccess(signal)) === true;
      } catch {
        // Treat an unavailable permission service as a denial.
      }
      if (signal.aborted) return false;
      if (!allowed) onAccessLost();
      return allowed;
    },
    [adapter, onAccessLost],
  );

  const vendorSearch = useCallback(
    (query: string, signal: AbortSignal) =>
      adapter.searchTaxonomy!("vendor", query, signal),
    [adapter],
  );
  const categorySearch = useCallback(
    async (query: string, signal: AbortSignal) => {
      const items = await adapter.searchTaxonomy!("category", query, signal);
      return adapter.opaqueCategoryIds
        ? items
        : items
            .filter(({ id }) => libraryFilterCategory(id) !== "unclassified")
            .map(({ id, name }) => ({
              id,
              name: libraryCategoryLabel(libraryFilterCategory(id), name),
            }));
    },
    [adapter],
  );

  async function createTaxonomy(
    kind: LibraryTaxonomyKind,
    name: string,
    signal: AbortSignal,
  ) {
    if (!adapter.createTaxonomy || !(await verify(signal)))
      throw new Error("Unauthorized");
    return adapter.createTaxonomy(kind, name, signal);
  }

  useEffect(() => {
    heading.current?.focus();
    return () => request.current?.abort();
  }, []);

  function choose(files: FileList | null) {
    if (!files?.length || request.current) return;
    const next = files[0];
    const issue =
      files.length > 1
        ? "每次只匯入一個檔案。URDF 的相依檔案請打包成一個 ZIP 或 7z。"
        : assetType === "fab_static" && !/\.glb$/i.test(next.name)
          ? libraryPurpose("glbOnly")
          : modelFileIssue(next);
    setFile(issue ? undefined : next);
    if (!issue) {
      const candidate = modelDisplayName(next.name).normalize("NFKC").trim();
      if (!name.trim() || name === automaticName.current) {
        setName(candidate);
        automaticName.current = candidate;
      }
    }
    setError(
      issue ? (issue === libraryPurpose("glbOnly") ? issue : t(issue)) : "",
    );
    if (fileField.current) fileField.current.value = "";
  }

  return (
    <>
      <div className="workshop-page-head model-page-head library-admin-heading">
        <div>
          <h1 id={formTitle} ref={heading} tabIndex={-1}>
            {title}
          </h1>
          <p>{description}</p>
        </div>
        <button
          type="button"
          className="library-admin-back"
          aria-label={t("返回") + " Robot Library"}
          onClick={onCancel}
          disabled={busy}
        >
          <ArrowLeft aria-hidden="true" />
          Robot Library
        </button>
      </div>
      <form
        noValidate
        className="workspace-panel library-admin-form"
        aria-labelledby={formTitle}
        aria-busy={busy}
        onSubmit={async (event) => {
          event.preventDefault();
          if (
            request.current ||
            !connected ||
            !adapter.upload ||
            !valid ||
            !manufacturer
          )
            return;
          const nameProblem = displayNameProblem(cleanName, nameLimit);
          if (nameProblem) {
            setNameError(
              nameProblem === "required"
                ? t("請填寫模型名稱。")
                : t("名稱不得包含不支援字元，且最多 {0} 個字元。", [nameLimit]),
            );
            return;
          }
          const referenceUrl = safeReferenceUrl(reference.trim());
          if (reference.trim() && !referenceUrl) {
            setError(referenceLabels.invalid);
            return;
          }
          const controller = new AbortController();
          request.current = controller;
          setBusy(true);
          setError("");
          const signature = JSON.stringify([
            cleanName,
            manufacturer.id,
            categoryId,
            referenceUrl,
            assetType,
          ]);
          if (
            attempt.current?.file !== file ||
            attempt.current.signature !== signature
          )
            attempt.current = { file, signature, id: randomRequestId() };
          try {
            if (!(await verify(controller.signal))) return;
            // The host upload endpoint must independently enforce authorization.
            await adapter.upload(
              {
                name: cleanName,
                manufacturer: manufacturer.name,
                vendorId: manufacturer.id,
                category: categoryId,
                file,
                ...(assetType === "fab_static" ? { assetType } : {}),
                requestId: attempt.current.id,
                ...(referenceUrl ? { referenceUrl } : {}),
              },
              controller.signal,
            );
            if (!controller.signal.aborted) onUploaded();
          } catch (e) {
            if (!controller.signal.aborted) {
              if (isTerminalUploadFailure(e)) attempt.current = undefined;
              if (
                e instanceof WorkshopApiError &&
                e.code === 409 &&
                e.message.includes("model name is already in use")
              ) {
                setNameError(t("此名稱已存在，請輸入其他名稱。"));
                return;
              }
              setError(
                e instanceof WorkshopApiError
                  ? e.message.slice(0, 240)
                  : t("匯入失敗，請重試。"),
              );
            }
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
        <div className="library-admin-details">
          <div className="library-admin-fields">
            <div>
              <ModelNameField
                value={name}
                disabled={busy}
                suffixLimit={adapter.opaqueCategoryIds ? 256 : 64}
                inputRef={nameInput}
                aria-invalid={!!nameError}
                aria-describedby={
                  nameError ? "library-upload-name-error" : undefined
                }
                onChange={(value) => {
                  automaticName.current = undefined;
                  setName(value);
                  setNameError("");
                }}
              />
              {nameError && (
                <p
                  id="library-upload-name-error"
                  role="alert"
                  className="model-name-error"
                >
                  {nameError}
                </p>
              )}
            </div>
            <LibraryTaxonomyPicker
              label={vendorLabels().label}
              kind="vendor"
              searchByCode={adapter.opaqueCategoryIds === true}
              selected={manufacturer}
              onSelect={setManufacturer}
              search={adapter.searchTaxonomy ? vendorSearch : undefined}
              create={
                adapter.createTaxonomy
                  ? (name, signal) => createTaxonomy("vendor", name, signal)
                  : undefined
              }
              disabled={busy}
            />
            <LibraryTaxonomyPicker
              label={t("模型類型")}
              kind="category"
              searchByCode={adapter.opaqueCategoryIds === true}
              selected={category}
              onSelect={setCategory}
              search={adapter.searchTaxonomy ? categorySearch : undefined}
              create={
                adapter.createTaxonomy
                  ? (name, signal) => createTaxonomy("category", name, signal)
                  : undefined
              }
              disabled={busy}
            />
            {adapter.assetPurposeSupported && (
              <label className="library-purpose-field">
                <span>{libraryPurpose("purpose")}</span>
                <select
                  data-testid="library-asset-purpose"
                  aria-label={libraryPurpose("purpose")}
                  value={assetType}
                  disabled={busy}
                  onChange={(event) => {
                    const next = event.currentTarget.value as LibraryAssetType;
                    setAssetType(next);
                    if (
                      next === "fab_static" &&
                      file &&
                      !/\.glb$/i.test(file.name)
                    ) {
                      setFile(undefined);
                      setError(libraryPurpose("glbOnly"));
                    } else setError("");
                  }}
                >
                  <option value="robot">{libraryPurpose("robot")}</option>
                  <option value="fab_static">{libraryPurpose("fab")}</option>
                </select>
                {assetType === "fab_static" && (
                  <small>{libraryPurpose("resizeHelp")}</small>
                )}
              </label>
            )}
            <label>
              <span>
                {referenceLabels.label}{" "}
                <small id={optionalTip}>{optional}</small>
              </span>
              <input
                aria-label={referenceLabels.label}
                aria-describedby={optionalTip}
                type="url"
                maxLength={2048}
                dir="ltr"
                placeholder="https://"
                disabled={busy}
                value={reference}
                onChange={(e) => setReference(e.currentTarget.value)}
              />
            </label>
          </div>
          <div
            className="library-admin-attachment"
            data-testid="library-upload-file"
          >
            <strong>{t("模型檔案")}</strong>
            <button
              type="button"
              disabled={busy}
              aria-describedby={formatHint}
              onClick={() => fileField.current?.click()}
              className="model-import-zone library-admin-file-zone"
              data-drag-over={dragging || undefined}
              onDragEnter={(event) => {
                if (Array.from(event.dataTransfer.types).includes("Files")) {
                  event.preventDefault();
                  if (!busy) setDragging(true);
                }
              }}
              onDragOver={(event) => {
                if (!Array.from(event.dataTransfer.types).includes("Files"))
                  return;
                event.preventDefault();
                event.dataTransfer.dropEffect = busy ? "none" : "copy";
                if (!busy) setDragging(true);
              }}
              onDragLeave={(event) => {
                if (
                  !(event.relatedTarget instanceof Node) ||
                  !event.currentTarget.contains(event.relatedTarget)
                )
                  setDragging(false);
              }}
              onDrop={(event) => {
                event.preventDefault();
                setDragging(false);
                choose(event.dataTransfer.files);
              }}
            >
              <span className="model-import-icon">
                {file ? (
                  <FileBox aria-hidden="true" />
                ) : (
                  <Upload aria-hidden="true" />
                )}
              </span>
              <span className="model-import-zone-copy">
                <strong dir="auto" title={file?.name}>
                  {file?.name ?? t("拖入一個模型檔案")}
                </strong>
                <small id={formatHint}>
                  {assetType === "fab_static"
                    ? "GLB · 32 MiB"
                    : t(MODEL_FILE_FORMATS)}
                </small>
              </span>
              <span className="library-file-pick">
                {file ? t("更換檔案") : t("選擇檔案")}
              </span>
            </button>
            <input
              ref={fileField}
              hidden
              type="file"
              accept={assetType === "fab_static" ? ".glb" : MODEL_FILE_ACCEPT}
              disabled={busy}
              aria-label={t("模型檔案")}
              onChange={(event) => choose(event.currentTarget.files)}
            />
          </div>
        </div>
        {error && (
          <p className="model-import-error" role="alert">
            {error}
          </p>
        )}
        {busy && <RobotLoading label={t("正在匯入…")} />}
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
