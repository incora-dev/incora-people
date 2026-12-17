"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { FileText, X } from "lucide-react";
import { useI18n } from "@/components/LocaleProvider";
import { formatCount } from "@/lib/i18n";
import { buttonClassName } from "../Button";
import { useFieldError } from "../Field";
import { FormError } from "../FormError";

export const DEFAULT_FILE_ACCEPT = ".pdf,.docx,.jpg,.jpeg,.png,.webp";

/**
 * Styled native file input. The real `<input type="file">` stays in the form
 * (so `FormData` picks it up) and keyboard-focusable; the visible control is a
 * label that activates it.
 */
export function FileField({
  name,
  label,
  accept = DEFAULT_FILE_ACCEPT,
  required = false,
  multiple = false,
  disabled = false,
  hint,
  optionalLabel,
  onFilesChange,
}: {
  name: string;
  /** Already translated field label. */
  label: string;
  accept?: string;
  required?: boolean;
  multiple?: boolean;
  disabled?: boolean;
  /** Helper text under the control, linked via `aria-describedby`. */
  hint?: ReactNode;
  /** Already translated muted marker on the right of the label row. */
  optionalLabel?: string;
  onFilesChange?: (files: File[]) => void;
}) {
  const { locale, t } = useI18n();
  const [files, setFiles] = useState<File[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const onFilesChangeRef = useRef(onFilesChange);
  const id = useId();
  const inputId = `${id}-input`;
  const hintId = `${id}-hint`;
  const { error, errorId, captureProps } = useFieldError();

  useEffect(() => {
    onFilesChangeRef.current = onFilesChange;
  }, [onFilesChange]);

  // Keep the visible file name in sync when the parent form is reset.
  useEffect(() => {
    const form = inputRef.current?.form;
    if (!form) return;
    const onReset = () => {
      setFiles([]);
      onFilesChangeRef.current?.([]);
    };
    form.addEventListener("reset", onReset);
    return () => form.removeEventListener("reset", onReset);
  }, []);

  function update(nextFiles: File[]) {
    setFiles(nextFiles);
    onFilesChange?.(nextFiles);
  }

  function clear() {
    const input = inputRef.current;
    if (!input) return;
    input.value = "";
    update([]);
    input.focus();
  }

  const summary =
    files.length === 0
      ? t("No file selected")
      : files.length === 1
        ? files[0].name
        : formatCount(
            locale,
            files.length,
            { one: "файл", few: "файли", many: "файлів" },
            { one: "file", many: "files" },
          );

  return (
    <div className="field file-field" {...captureProps}>
      <div className="file-field-label-row">
        <label className="field-label" htmlFor={inputId}>
          {label}
        </label>
        {optionalLabel && (
          <span className="file-field-optional">{optionalLabel}</span>
        )}
      </div>
      <div className="file-field-control" data-disabled={disabled || undefined}>
        <label className="file-field-picker" htmlFor={inputId}>
          <input
            id={inputId}
            ref={inputRef}
            className="file-field-input"
            name={name}
            type="file"
            accept={accept}
            required={required}
            multiple={multiple}
            disabled={disabled}
            aria-describedby={hint ? hintId : undefined}
            onChange={(event) =>
              update(Array.from(event.currentTarget.files ?? []))
            }
          />
          <span className={buttonClassName()} aria-hidden="true">
            <FileText size={15} /> {t("Choose file")}
          </span>
          <small
            title={
              files.length > 1
                ? files.map((file) => file.name).join(", ")
                : undefined
            }
          >
            {summary}
          </small>
        </label>
        {files.length > 0 && !disabled && (
          <button
            type="button"
            className="file-field-clear"
            aria-label={t(
              multiple ? "Clear selected files" : "Clear selected file",
            )}
            onClick={clear}
          >
            <X size={14} aria-hidden="true" />
          </button>
        )}
      </div>
      {hint && (
        <small id={hintId} className="file-field-hint">
          {hint}
        </small>
      )}
      {error && (
        <FormError id={errorId} role={undefined}>
          {error}
        </FormError>
      )}
    </div>
  );
}
