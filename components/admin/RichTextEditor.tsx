"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  Bold,
  Italic,
  ImagePlus,
  Link2,
  List,
  ListOrdered,
  Quote,
  Underline,
} from "lucide-react";
import { useI18n } from "@/components/LocaleProvider";
import { FormError } from "@/components/ui/FormError";
import { isFirstInvalid } from "@/components/ui/Field";

export function RichTextEditor({
  name,
  initialValue = "",
  label,
  placeholder,
  required = false,
  onUploadImage,
}: {
  name: string;
  initialValue?: string;
  /** Field name above the editor, like Field; a required editor adds a red asterisk. */
  label?: string;
  placeholder?: string;
  /** Blocks submitting until the text has at least 2 characters or an image. */
  required?: boolean;
  onUploadImage?: (file: File) => Promise<string>;
}) {
  const { t } = useI18n();
  const editor = useRef<HTMLDivElement>(null);
  const hidden = useRef<HTMLInputElement>(null);
  const imageInput = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  // Only the required check marks the editor red; an upload error does not.
  const [invalid, setInvalid] = useState(false);
  const labelId = useId();
  const errorId = `${labelId}-error`;
  useEffect(() => {
    if (editor.current) editor.current.innerHTML = initialValue;
    sync();
  }, [initialValue]); // eslint-disable-line react-hooks/exhaustive-deps
  function run(command: string, value?: string) {
    editor.current?.focus();
    document.execCommand(command, false, value);
    sync();
  }
  function sync() {
    const field = editor.current;
    const input = hidden.current;
    if (!field || !input) return;
    // Same rule as the server: at least 2 characters of text, or an image.
    // A required editor below it submits nothing, so `required` blocks it.
    const filled =
      (field.textContent ?? "").trim().length >= 2 ||
      Boolean(field.querySelector("img"));
    input.value = required && !filled ? "" : field.innerHTML;
    if (filled || !required) {
      setError("");
      setInvalid(false);
    }
  }
  // The value depends on `required`, so a change of it re-syncs.
  useEffect(sync, [required]);
  async function uploadImage(file: File) {
    if (!onUploadImage) return;
    setUploading(true);
    setError("");
    try {
      const url = await onUploadImage(file);
      run("insertImage", url);
    } catch (uploadError) {
      setError(
        uploadError instanceof Error
          ? uploadError.message
          : t("Could not upload this image."),
      );
    } finally {
      setUploading(false);
      if (imageInput.current) imageInput.current.value = "";
    }
  }
  const editorBox = (
    <div className="rich-editor">
      <div className="rich-editor-toolbar" aria-label={t("Text formatting")}>
        <button
          type="button"
          onClick={() => run("bold")}
          aria-label={t("Bold")}
        >
          <Bold size={16} />
        </button>
        <button
          type="button"
          onClick={() => run("italic")}
          aria-label={t("Italic")}
        >
          <Italic size={16} />
        </button>
        <button
          type="button"
          onClick={() => run("underline")}
          aria-label={t("Underline")}
        >
          <Underline size={16} />
        </button>
        <button type="button" onClick={() => run("formatBlock", "h2")}>
          H2
        </button>
        <button type="button" onClick={() => run("formatBlock", "h3")}>
          H3
        </button>
        <button
          type="button"
          onClick={() => run("insertUnorderedList")}
          aria-label={t("Bulleted list")}
        >
          <List size={16} />
        </button>
        <button
          type="button"
          onClick={() => run("insertOrderedList")}
          aria-label={t("Numbered list")}
        >
          <ListOrdered size={16} />
        </button>
        <button
          type="button"
          onClick={() => run("formatBlock", "blockquote")}
          aria-label={t("Quote")}
        >
          <Quote size={16} />
        </button>
        <button
          type="button"
          onClick={() => {
            const url = window.prompt(t("Link URL"));
            if (url) run("createLink", url);
          }}
          aria-label={t("Link")}
        >
          <Link2 size={16} />
        </button>
        {onUploadImage && (
          <>
            <button
              type="button"
              onClick={() => imageInput.current?.click()}
              aria-label={t("Insert image")}
              disabled={uploading}
            >
              <ImagePlus size={16} />
            </button>
            <input
              ref={imageInput}
              className="sr-only!"
              type="file"
              accept=".jpg,.jpeg,.png,.webp"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void uploadImage(file);
              }}
            />
          </>
        )}
      </div>
      <div
        ref={editor}
        className="rich-editor-field"
        contentEditable
        role="textbox"
        aria-multiline="true"
        aria-labelledby={label ? labelId : undefined}
        aria-required={required || undefined}
        aria-invalid={invalid || undefined}
        aria-describedby={error ? errorId : undefined}
        data-placeholder={placeholder ?? t("Announcement text")}
        onInput={sync}
      />
      {/* A hidden-type input is never validated, so a visually hidden text
          input carries the value and the required check. */}
      <input
        ref={hidden}
        name={name}
        type="text"
        className="sr-only!"
        tabIndex={-1}
        aria-hidden="true"
        required={required}
        onInvalid={(event) => {
          event.preventDefault();
          setError(t("Required field."));
          setInvalid(true);
          if (isFirstInvalid(event.currentTarget)) editor.current?.focus();
        }}
      />
    </div>
  );
  // The error sits under the box, as in every Field.
  return (
    <div className="field">
      {label && (
        <span id={labelId} className="field-label">
          {label}
        </span>
      )}
      {editorBox}
      {error && (
        <FormError id={errorId} role={undefined}>
          {error}
        </FormError>
      )}
    </div>
  );
}
