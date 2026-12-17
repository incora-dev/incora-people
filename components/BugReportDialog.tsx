"use client";

import { FormEvent, useRef, useState } from "react";
import { Bug, Camera, Check, X } from "lucide-react";
import { useI18n } from "@/components/LocaleProvider";
import {
  DialogActions,
  DialogBackdrop,
  DialogHeader,
  DialogBody,
} from "@/components/ui/Dialog";
import { Button } from "@/components/ui/Button";
import { Field, useFieldError } from "@/components/ui/Field";
import { FormError } from "@/components/ui/FormError";
import { validateBugScreenshot } from "@/modules/bugs/client-validation";

export function BugReportDialog({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  const fileRef = useRef<HTMLInputElement>(null);
  const submissionRef = useRef(false);
  const [description, setDescription] = useState("");
  const [fileName, setFileName] = useState("");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const screenshot = useFieldError();
  const [sent, setSent] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submissionRef.current) return;
    setMessage("");
    if (description.trim().length < 10) {
      setMessage(t("Describe the issue in at least 10 characters."));
      return;
    }
    const file = fileRef.current?.files?.[0];
    const fileError = validateBugScreenshot(file ?? null);
    if (fileError) {
      setMessage(t(fileError));
      return;
    }
    if (!file) return;

    submissionRef.current = true;
    setSubmitting(true);
    const form = new FormData();
    form.set("description", description);
    form.set("screenshot", file);
    try {
      const response = await fetch("/api/bug-reports", {
        method: "POST",
        body: form,
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) {
        setMessage(t(result.error ?? "Could not send the report."));
        return;
      }
      setSent(true);
      setMessage(t("Thank you. The report was sent to administrators."));
    } catch {
      setMessage(t("Could not send the report."));
    } finally {
      submissionRef.current = false;
      setSubmitting(false);
    }
  }

  function selectScreenshot(file: File | undefined) {
    setMessage("");
    const fileError = validateBugScreenshot(file ?? null);
    const input = fileRef.current;
    if (fileError) {
      // The reason shows under the upload, like any rejected field.
      if (input) {
        input.value = "";
        input.setCustomValidity(t(fileError));
        input.reportValidity();
      }
      setFileName("");
      return;
    }
    input?.setCustomValidity("");
    setFileName(file?.name ?? "");
  }

  function removeScreenshot() {
    if (fileRef.current) {
      fileRef.current.value = "";
      fileRef.current.setCustomValidity("");
    }
    setFileName("");
    setMessage("");
  }

  return (
    <DialogBackdrop onClose={onClose}>
      <section
        className="dialog bug-report-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="bug-report-title"
      >
        <DialogHeader
          icon={
            <span className="dialog-icon">
              <Bug size={18} aria-hidden="true" />
            </span>
          }
          title={t("Bug report")}
          titleId="bug-report-title"
          onClose={onClose}
        />
        {sent ? (
          <DialogBody>
            <div className="bug-report-success">
              <Check size={24} />
              <p>{message}</p>
              <Button variant="primary" onClick={onClose}>
                OK
              </Button>
            </div>
          </DialogBody>
        ) : (
          <form className="dialog-form" onSubmit={submit}>
            <DialogBody className="grid gap-4">
              <Field label={t("Describe what happened")}>
                <textarea
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  rows={5}
                  minLength={10}
                  maxLength={3000}
                  required
                />
              </Field>
              <div className="field" {...screenshot.captureProps}>
                <div className="bug-upload-row">
                  <label className="bug-upload">
                    <Camera size={18} aria-hidden="true" />
                    <span>
                      <strong>{t("Add a screenshot")}</strong>
                      <small>
                        {fileName || t("PNG, JPEG or WebP, up to 10 MB")}
                      </small>
                    </span>
                    <input
                      ref={fileRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      aria-label={t("Add a screenshot")}
                      onChange={(event) =>
                        selectScreenshot(event.target.files?.[0])
                      }
                      required
                    />
                  </label>
                  {fileName && (
                    <Button
                      type="button"
                      variant="icon"
                      className="bug-upload-remove"
                      onClick={removeScreenshot}
                      aria-label={t("Remove screenshot")}
                    >
                      <X size={16} aria-hidden="true" />
                    </Button>
                  )}
                </div>
                {screenshot.error && (
                  <FormError id={screenshot.errorId} role={undefined}>
                    {screenshot.error}
                  </FormError>
                )}
              </div>
              {message && <FormError>{message}</FormError>}
            </DialogBody>
            <DialogActions>
              <Button type="button" variant="ghost" onClick={onClose}>
                {t("Cancel")}
              </Button>
              <Button variant="primary" disabled={submitting}>
                {submitting ? t("Sending…") : t("Send report")}
              </Button>
            </DialogActions>
          </form>
        )}
      </section>
    </DialogBackdrop>
  );
}
