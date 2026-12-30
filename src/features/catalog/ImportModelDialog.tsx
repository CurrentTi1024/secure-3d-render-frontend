import { RobotLoading } from "../../shared/RobotRunner";
import {
  QueueRequestError,
  isWorkspaceNameConflict,
} from "../../shared/stage-http";
import { t } from "../../i18n/locale";
import { FileBox, Upload } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { Modal } from "../../shared/components";
import { ModelNameField } from "../../shared/ModelNameField";
import {
  MODEL_FILE_ACCEPT,
  MODEL_FILE_FORMATS,
  normalizeWorkspaceName,
  workspaceNameFromFile,
  workspaceNameProblem,
  modelFileIssue,
} from "../../shared/model-names";
import "../../styles/model-import.css";

export type ImportKind = "single" | "assembly";

export function ImportModelDialog({
  close,
  upload,
  intoScene = false,
  hideFilename = false,
  initialKind = "single",
}: {
  close: () => void;
  upload: (file: File, name: string, kind: ImportKind) => Promise<void>;
  intoScene?: boolean;
  hideFilename?: boolean;
  initialKind?: ImportKind;
}) {
  const [file, selectFile] = useState<File>();
  const [name, setName] = useState("");
  const automaticName = useRef("");
  const [nameIssue, setNameIssue] = useState("");
  const nameIssueId = useId();
  const [kind, setKind] = useState<ImportKind>(initialKind);
  const [error, setError] = useState("");
  const [warning, setWarning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const locked = useRef(false);
  const assemblyTip = useId();
  const formatTip = useId();
  const fileField = useRef<HTMLInputElement>(null);
  const nameField = useRef<HTMLInputElement>(null);
  const prefix = kind === "assembly" ? "ASSEMBLY-" : "SINGLE-";
  useEffect(() => {
    if (nameIssue && !busy) nameField.current?.focus();
  }, [nameIssue, busy]);

  function choose(files: FileList | null) {
    if (!files?.length || locked.current) return;
    const next = files[0];
    const issue =
      files.length !== 1
        ? t("每次只匯入一個檔案。URDF 的相依檔案請打包成一個 ZIP 或 7z。")
        : modelFileIssue(next);
    if (fileField.current) fileField.current.value = "";
    selectFile(issue ? undefined : next);
    setWarning(false);
    setError(issue ? t(issue) : "");
    if (!issue) {
      const candidate = workspaceNameFromFile(next.name);
      if (!name.trim() || name === automaticName.current) {
        setName(candidate);
        automaticName.current = candidate;
      }
      setNameIssue("");
      nameField.current?.focus();
    }
  }

  return (
    <Modal
      title={intoScene ? t("匯入模型並加入到場景") : t("匯入模型")}
      className="model-import-modal"
      closeDisabled={busy}
      close={() => {
        if (!locked.current) close();
      }}
    >
      <form
        className="model-import-form"
        aria-busy={busy}
        noValidate
        onSubmit={async (event) => {
          event.preventDefault();
          if (locked.current || !file) return;
          const problem = workspaceNameProblem(name);
          if (problem) {
            setNameIssue(
              t(
                problem === "required"
                  ? "請填寫模型名稱。"
                  : "名稱不得包含不支援字元，且最多 {0} 個字元。",
                [128],
              ),
            );
            nameField.current?.focus();
            return;
          }
          const normalized = prefix + normalizeWorkspaceName(name);
          setNameIssue("");
          locked.current = true;
          setBusy(true);
          setWarning(false);
          setError("");
          try {
            await upload(file, normalized, kind);
            close();
          } catch (err) {
            if (isWorkspaceNameConflict(err)) {
              setNameIssue(t("此名稱已存在，請輸入其他名稱。"));
              return;
            }
            setWarning(
              err instanceof QueueRequestError && err.severity === "warning",
            );
            setError(
              err instanceof Error ? err.message : t("匯入失敗，請重試。"),
            );
          } finally {
            locked.current = false;
            setBusy(false);
          }
        }}
      >
        <div
          className="model-import-zone"
          data-drag-over={over || undefined}
          onDragOver={(event) => {
            event.preventDefault();
            if (!busy) setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(event) => {
            event.preventDefault();
            setOver(false);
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
          <div className="model-import-zone-copy">
            <strong title={hideFilename ? undefined : file?.name}>
              {file
                ? hideFilename
                  ? t("模型檔案")
                  : file.name
                : t("拖入一個模型檔案")}
            </strong>
            <small id={formatTip}>{t(MODEL_FILE_FORMATS)}</small>
          </div>
          <input
            ref={fileField}
            hidden
            aria-label={t("模型檔案")}
            type="file"
            accept={MODEL_FILE_ACCEPT}
            disabled={busy}
            onChange={(event) => choose(event.currentTarget.files)}
          />
          <button
            type="button"
            aria-describedby={formatTip}
            disabled={busy}
            onClick={() => fileField.current?.click()}
          >
            {file ? t("更換檔案") : t("選擇檔案")}
          </button>
        </div>
        <fieldset className="model-import-kinds" disabled={busy}>
          <legend>{t("模型類型")}</legend>
          {(["single", "assembly"] as const).map((type) => (
            <label key={type}>
              <input
                type="radio"
                name="model-import-kind"
                value={type}
                checked={kind === type}
                aria-describedby={
                  type === "assembly" && kind === type ? assemblyTip : undefined
                }
                onChange={() => setKind(type)}
              />
              {type === "single" ? t("單體模型") : t("組裝模型")}
            </label>
          ))}
          {kind === "assembly" && (
            <div className="model-import-kind-tip" id={assemblyTip}>
              <p>
                {t(
                  "請上傳包含多個模型的組裝檔，例如已組裝好的機械手臂與夾爪。",
                )}
              </p>
              <small>{t("以一個物件放進新的組裝，不會自動拆解原檔。")}</small>
            </div>
          )}
        </fieldset>
        <ModelNameField
          prefix={prefix}
          inputRef={nameField}
          value={name}
          onChange={(value) => {
            setName(value);
            setNameIssue("");
          }}
          aria-invalid={!!nameIssue}
          aria-describedby={nameIssue ? nameIssueId : undefined}
          suffixLimit={128}
          required
          disabled={busy}
          placeholder={
            file ? workspaceNameFromFile(file.name) : t("輸入模型名稱")
          }
        />
        {nameIssue && (
          <p id={nameIssueId} role="alert" className="model-import-error">
            {nameIssue}
          </p>
        )}
        <details className="model-import-help">
          <summary>{t("URDF 應該怎么打包？")}</summary>
          <p>
            {t(
              "不含外部相依檔案的 URDF 可直接上傳。若引用網格或貼圖，請將一個 URDF 和相依檔案依原目錄結構打包成未加密的 ZIP 或 7z。",
            )}
          </p>
        </details>
        {error && (
          <p
            className="model-import-error"
            role={warning ? "status" : "alert"}
            data-severity={warning ? "warning" : "error"}
          >
            {error}
          </p>
        )}
        {busy && <RobotLoading label={t("正在匯入…")} />}
        <footer className="dialog-actions model-import-actions">
          <button type="button" disabled={busy} onClick={close}>
            {t("取消")}
          </button>
          <button type="submit" className="primary" disabled={busy || !file}>
            {busy ? t("正在匯入…") : intoScene ? t("匯入並加入") : t("匯入")}
          </button>
        </footer>
      </form>
    </Modal>
  );
}
