"use client";

import { FormEvent, useEffect, useState } from "react";
import { useI18n } from "@/components/LocaleProvider";
import { Button } from "@/components/ui/Button";
import {
  DialogActions,
  DialogBackdrop,
  DialogHeader,
  DialogBody,
} from "@/components/ui/Dialog";
import { Field } from "@/components/ui/Field";
import { FormError } from "@/components/ui/FormError";
import type { TimeProjectDto } from "@/modules/time/types";

/**
 * Fills empty work days of a month up to today with the same entry: hours,
 * optional project and comment. Without employeeId it fills the signed-in
 * user's own timesheet.
 */
export function AutofillDialog({
  month,
  employeeId,
  onClose,
  onDone,
}: {
  month: string;
  employeeId?: number;
  onClose: () => void;
  onDone: (created: number) => void;
}) {
  const { t } = useI18n();
  const [projects, setProjects] = useState<TimeProjectDto[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const query = employeeId ? `?employeeId=${employeeId}` : "";
    fetch(`/api/time/autofill${query}`)
      .then(
        (response) =>
          response.json() as Promise<{ projects?: TimeProjectDto[] }>,
      )
      .then((result) => setProjects(result.projects ?? []))
      // Without the list the dialog still works with "No project".
      .catch(() => setProjects([]));
  }, [employeeId]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const [hours, minutes] = String(data.get("hours")).split(":").map(Number);
    // Same limit as the server's schema.
    if (hours * 60 + minutes < 1 || hours * 60 + minutes > 16 * 60) {
      setError(t("Worked hours must be from 00:01 to 16:00."));
      return;
    }
    setBusy(true);
    setError("");
    let result: { created?: number; error?: string } = {};
    try {
      const response = await fetch("/api/time/autofill", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          employeeId,
          month,
          minutes: hours * 60 + minutes,
          projectId: data.get("projectId")
            ? Number(data.get("projectId"))
            : null,
          note: data.get("note"),
        }),
      });
      result = (await response.json().catch(() => ({}))) as typeof result;
    } catch {
      // The generic error below.
    }
    setBusy(false);
    if (result.created === undefined) {
      setError(t(result.error ?? "Could not autofill time."));
      return;
    }
    onDone(result.created);
  }

  return (
    <DialogBackdrop onClose={onClose}>
      <div className="dialog small-dialog" role="dialog" aria-modal="true">
        <DialogHeader title={t("Autofill entries")} onClose={onClose} />
        <form className="dialog-form" onSubmit={submit}>
          <DialogBody className="form-grid">
            <p className="span-two">
              {t(
                "Adds the time below to every work day of this month up to today that has no entries. Approved leave, company holidays and days off by the work schedule are skipped.",
              )}
            </p>
            <Field label={t("Project")} className="span-two">
              <select name="projectId" defaultValue="">
                <option value="">{t("No project")}</option>
                {projects.map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t("Comment")} className="span-two">
              <textarea name="note" rows={3} maxLength={500} />
            </Field>
            <Field label={t("Worked hours")} className="span-two">
              <input
                name="hours"
                defaultValue="08:00"
                placeholder={t("HH:MM")}
                pattern="(0?\d|1[0-6]):[0-5]\d"
                title={t("HH:MM")}
                required
              />
            </Field>
            {error && <FormError className="span-two">{error}</FormError>}
          </DialogBody>
          <DialogActions>
            <Button type="button" variant="ghost" onClick={onClose}>
              {t("Cancel")}
            </Button>
            <Button variant="primary" disabled={busy}>
              {t("Apply")}
            </Button>
          </DialogActions>
        </form>
      </div>
    </DialogBackdrop>
  );
}
