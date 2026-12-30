import { t } from "../i18n/locale";
import type { InputHTMLAttributes, Ref } from "react";
import type { ModelPrefix } from "./model-names";
import "../styles/model-name.css";

type Props = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "onChange" | "value" | "maxLength"
> & {
  label?: string;
  prefix?: ModelPrefix;
  value: string;
  onChange: (value: string) => void;
  inputRef?: Ref<HTMLInputElement>;
  fieldClass?: string;
  suffixLimit?: number;
};

export function ModelNameField({
  label = t("模型名稱"),
  prefix,
  value,
  onChange,
  inputRef,
  fieldClass,
  suffixLimit,
  required = true,
  ...input
}: Props) {
  return (
    <label
      className={["model-name-field", fieldClass].filter(Boolean).join(" ")}
    >
      <span className="model-name-label">
        <span>{label}</span>
        {required && (
          <small className="model-name-required" aria-hidden="true">
            {t("必填")}
          </small>
        )}
      </span>
      <span
        className={
          prefix ? "model-name-control has-name-prefix" : "model-name-control"
        }
      >
        {prefix && (
          <span className="model-name-prefix" aria-hidden="true">
            {prefix}
          </span>
        )}
        <input
          {...input}
          required={required}
          aria-required={required}
          ref={inputRef}
          value={value}
          maxLength={
            suffixLimit === 128 || suffixLimit === 256
              ? undefined
              : (suffixLimit ?? 64 - (prefix?.length ?? 0))
          }
          onChange={(event) => onChange(event.target.value)}
        />
        {required && (
          <small className="model-name-required-inline" aria-hidden="true">
            {t("必填")}
          </small>
        )}
      </span>
    </label>
  );
}
