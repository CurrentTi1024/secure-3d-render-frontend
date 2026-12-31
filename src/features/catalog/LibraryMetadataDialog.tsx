import { useState, useRef, useCallback, useEffect } from "react";
import { FileBox } from "lucide-react";
import { locale, t } from "../../i18n/locale";
import { libraryPurpose } from "../../i18n/library-purpose";
import { libraryMaintenanceMessages } from "../../i18n/library-maintenance";
import { ModelNameField } from "../../shared/ModelNameField";
import { displayNameProblem } from "../../shared/model-names";
import { Modal } from "../../shared/components";
import type { AssetSummary } from "../../shared/request";
import type { TaxonomyOption } from "../../shared/library-taxonomy";
import { type QueueRequestError } from "../../shared/stage-http";
import { QueueIssue } from "../generation/QueuePreview";
import { LibraryTaxonomyPicker } from "./LibraryTaxonomyPicker";
import {
  searchLibraryTaxonomy,
  createLibraryTaxonomy,
} from "./library-admin-taxonomy";
import { vendorLabels } from "./vendor-labels";
import { libraryReferenceLabels, safeReferenceUrl } from "./library-reference";
import type { LibraryTaxonomyKind } from "./library-admin-contract";
import "./library-admin.css";
export type LibraryMetadataFields = {
  name: string;
  vendorId: string;
  categoryId: string;
  referenceUrl: string | null;
};
export function LibraryMetadataDialog({
  model,
  vendorName,
  categoryName,
  busy,
  issue,
  onChange,
  verifyAdmin,
  onAccessLost,
  close,
  save,
}: {
  model: AssetSummary;
  vendorName?: string;
  categoryName?: string;
  busy: boolean;
  issue?: QueueRequestError;
  onChange: () => void;
  verifyAdmin: (signal: AbortSignal) => Promise<boolean>;
  onAccessLost: () => void;
  close: () => void;
  save: (fields: LibraryMetadataFields) => void;
}) {
  const copy = libraryMaintenanceMessages[locale];
  const refCopy = libraryReferenceLabels();
  const [name, setName] = useState(model.name);
  const [vendor, setVendor] = useState<TaxonomyOption | undefined>(
    model.vendorId
      ? { id: model.vendorId, name: vendorName ?? model.vendorId }
      : undefined,
  );
  const [category, setCategory] = useState<TaxonomyOption | undefined>(
    model.categoryId
      ? { id: model.categoryId, name: categoryName ?? model.categoryId }
      : undefined,
  );
  const [reference, setReference] = useState(model.referenceUrl ?? "");
  const [error, setError] = useState("");
  const [nameError, setNameError] = useState("");
  const nameInput = useRef<HTMLInputElement>(null);
  const duplicateName =
    issue?.code === 409 &&
    issue.message.includes("model name is already in use");
  useEffect(() => {
    if ((nameError || duplicateName) && !busy) nameInput.current?.focus();
  }, [nameError, duplicateName, busy]);
  const keys = useRef(new Map<string, string>());
  const vendorSearch = useCallback(
    (query: string, signal: AbortSignal) =>
      searchLibraryTaxonomy("vendor", query, signal),
    [],
  );
  const categorySearch = useCallback(
    (query: string, signal: AbortSignal) =>
      searchLibraryTaxonomy("category", query, signal),
    [],
  );
  async function create(
    kind: LibraryTaxonomyKind,
    value: string,
    signal: AbortSignal,
  ) {
    if (!(await verifyAdmin(signal))) {
      if (!signal.aborted) onAccessLost();
      throw Error("Unauthorized");
    }
    return createLibraryTaxonomy(kind, value, signal, keys.current);
  }
  const normalizedName = name.normalize("NFKC").trim(),
    normalizedReference = reference.trim();
  const changed =
    normalizedName !== model.name ||
    vendor?.id !== model.vendorId ||
    category?.id !== model.categoryId ||
    (normalizedReference || null) !== (model.referenceUrl ?? null);
  function fieldChanged() {
    setError("");
    setNameError("");
    onChange();
  }
  const valid = changed && !!vendor?.id && !!category?.id;
  return (
    <Modal
      title={copy[0]}
      close={close}
      closeDisabled={busy}
      className="library-metadata-modal"
    >
      <form
        noValidate
        className="library-metadata-form"
        data-testid="library-edit-dialog"
        onSubmit={(e) => {
          e.preventDefault();
          if (!valid || busy || !vendor || !category) return;
          const nameProblem = displayNameProblem(normalizedName, 256);
          if (nameProblem) {
            setNameError(
              nameProblem === "required"
                ? t("請填寫模型名稱。")
                : t("名稱不得包含不支援字元，且最多 {0} 個字元。", [256]),
            );
            return;
          }
          const url = normalizedReference
            ? safeReferenceUrl(normalizedReference)
            : null;
          if (normalizedReference && !url) {
            setError(refCopy.invalid);
            return;
          }
          setError("");
          save({
            name: normalizedName,
            vendorId: vendor.id,
            categoryId: category.id,
            referenceUrl: url ?? null,
          });
        }}
      >
        <div className="library-metadata-file">
          <FileBox size={20} aria-hidden="true" />
          <div>
            <strong>
              {model.format.toUpperCase()} ·{" "}
              {libraryPurpose(
                model.assetType === "fab_static" ? "fab" : "robot",
              )}
            </strong>
            <small>{copy[1]}</small>
          </div>
        </div>
        <div className="library-admin-fields">
          <div className="library-metadata-full">
            <ModelNameField
              value={name}
              disabled={busy}
              suffixLimit={256}
              inputRef={nameInput}
              data-testid="library-edit-name"
              aria-invalid={!!nameError || duplicateName}
              aria-describedby={
                nameError || duplicateName
                  ? "library-edit-name-error"
                  : undefined
              }
              onChange={(value) => {
                setName(value);
                fieldChanged();
              }}
            />
            {(nameError || duplicateName) && (
              <p
                id="library-edit-name-error"
                role="alert"
                className="model-name-error"
              >
                {nameError || t("此名稱已存在，請輸入其他名稱。")}
              </p>
            )}
          </div>
          <div data-testid="library-edit-vendor">
            <LibraryTaxonomyPicker
              label={vendorLabels().label}
              kind="vendor"
              searchByCode={true}
              selected={vendor}
              onSelect={(v) => {
                setVendor(v);
                fieldChanged();
              }}
              search={vendorSearch}
              create={(v, s) => create("vendor", v, s)}
              disabled={busy}
            />
          </div>
          <div data-testid="library-edit-category">
            <LibraryTaxonomyPicker
              label={t("模型類型")}
              kind="category"
              searchByCode={true}
              selected={category}
              onSelect={(v) => {
                setCategory(v);
                fieldChanged();
              }}
              search={categorySearch}
              create={(v, s) => create("category", v, s)}
              disabled={busy}
            />
          </div>
          <label className="library-metadata-full">
            {refCopy.label}
            <input
              data-testid="library-edit-reference"
              type="url"
              dir="ltr"
              placeholder="https://"
              maxLength={2048}
              disabled={busy}
              value={reference}
              onChange={(e) => {
                setReference(e.target.value);
                fieldChanged();
              }}
            />
          </label>
        </div>
        {error && <p role="alert">{error}</p>}
        <QueueIssue issue={duplicateName ? undefined : issue} />
        <div className="library-metadata-actions">
          <button type="button" disabled={busy} onClick={close}>
            {t("取消")}
          </button>
          <button
            type="submit"
            className="primary"
            data-testid="library-edit-save"
            disabled={!valid || busy}
          >
            {t("儲存")}
          </button>
        </div>
      </form>
    </Modal>
  );
}
