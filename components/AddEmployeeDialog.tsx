"use client";

import { FormEvent, useEffect, useState } from "react";
import { useI18n } from "@/components/LocaleProvider";
import { OrgPlacementFields } from "@/components/OrgPlacementFields";
import { Button } from "@/components/ui/Button";
import { DateField } from "@/components/ui/DateField";
import {
  DialogActions,
  DialogBackdrop,
  DialogBody,
  DialogHeader,
} from "@/components/ui/Dialog";
import { Field } from "@/components/ui/Field";
import { FormError } from "@/components/ui/FormError";
import type { OrgUnitDto, ReferenceValueDto } from "@/modules/admin/types";
import { addCalendarMonths } from "@/modules/people/dates";

type AddEmployeeOptions = {
  orgUnits: OrgUnitDto[];
  referenceValues: ReferenceValueDto[];
  probationMonths: number;
};

/**
 * "Add a person" from anywhere in the app (header quick menu): loads the
 * form options on demand and opens the dialog without leaving the page.
 */
export function GlobalAddEmployeeDialog({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  const [options, setOptions] = useState<AddEmployeeOptions | null>(null);
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/employees/form-options", { signal: controller.signal })
      .then(async (response) => {
        const result = (await response.json().catch(() => ({}))) as
          AddEmployeeOptions | { error?: string };
        if (!response.ok || !("orgUnits" in result)) {
          setLoadError(
            t(
              ("error" in result && result.error) ||
                "Could not load the form options.",
            ),
          );
          return;
        }
        setOptions(result);
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setLoadError(t("Could not load the form options."));
      });
    return () => controller.abort();
  }, [t]);

  if (options) return <AddEmployeeDialog {...options} onClose={onClose} />;

  return (
    <DialogBackdrop onClose={onClose}>
      <div
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-person-title"
      >
        <DialogHeader
          title={t("Add employee")}
          titleId="add-person-title"
          onClose={onClose}
        />
        <DialogBody>
          {loadError ? (
            <FormError>{loadError}</FormError>
          ) : (
            <p role="status">{t("Loading…")}</p>
          )}
        </DialogBody>
      </div>
    </DialogBackdrop>
  );
}

export function AddEmployeeDialog({
  onClose,
  orgUnits,
  referenceValues,
  probationMonths,
}: {
  onClose: () => void;
  orgUnits: OrgUnitDto[];
  referenceValues: ReferenceValueDto[];
  probationMonths: number;
}) {
  const { t } = useI18n();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [createdEmployee, setCreatedEmployee] = useState<{
    id: number;
    firstName: string;
    lastName: string;
  } | null>(null);
  const [invitationBusy, setInvitationBusy] = useState(false);
  const [invitationError, setInvitationError] = useState("");
  const [invitationStatus, setInvitationStatus] = useState<
    "sent" | "failed" | "sending" | "uncertain" | null
  >(null);
  const [invitationAttemptId, setInvitationAttemptId] = useState<string | null>(
    null,
  );
  const [invitationRetrySafe, setInvitationRetrySafe] = useState(true);
  const [startDate, setStartDate] = useState("");
  const [probationEnd, setProbationEnd] = useState("");
  const [probationManuallySet, setProbationManuallySet] = useState(false);
  const [probationResetToken, setProbationResetToken] = useState(0);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    const form = new FormData(event.currentTarget);
    const payload = Object.fromEntries(form.entries());
    const response = await fetch("/api/employees", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
    const result = (await response.json()) as {
      error?: string;
      employee?: { id: number; firstName: string; lastName: string };
    };
    if (!response.ok) {
      setError(result.error ?? "Could not add this person.");
      setSubmitting(false);
      return;
    }
    if (!result.employee?.id) {
      setError("Employee was created, but its profile could not be opened.");
      setSubmitting(false);
      return;
    }
    setCreatedEmployee(result.employee);
    setSubmitting(false);
  }

  function closeDialog() {
    onClose();
    if (createdEmployee) window.location.reload();
  }

  async function sendCreatedEmployeeInvitation() {
    if (!createdEmployee || invitationBusy || invitationStatus === "sent") {
      return;
    }
    if (invitationStatus === "uncertain" && !invitationRetrySafe) {
      setInvitationError(
        t("Check the email provider before creating another attempt."),
      );
      return;
    }
    if (
      invitationStatus === "uncertain" &&
      !window.confirm(
        t(
          "The provider may have accepted this email. Check the result safely using the same request?",
        ),
      )
    ) {
      return;
    }
    const attemptId = invitationAttemptId ?? crypto.randomUUID();
    setInvitationAttemptId(attemptId);
    setInvitationRetrySafe(true);
    setInvitationBusy(true);
    setInvitationError("");
    setInvitationStatus("sending");
    try {
      const response = await fetch(
        `/api/employees/${createdEmployee.id}/invitation`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ attemptId }),
        },
      );
      const result = (await response.json()) as {
        error?: string;
        result?: {
          status: "sent" | "failed" | "sending" | "uncertain";
          retrySafe: boolean;
        };
      };
      if (result.result?.status) setInvitationStatus(result.result.status);
      if (result.result) setInvitationRetrySafe(result.result.retrySafe);
      else if (!response.ok) setInvitationStatus(null);
      if (result.result?.status === "failed") setInvitationAttemptId(null);
      if (!response.ok) {
        setInvitationError(t(result.error ?? "Could not send the invitation."));
      } else if (
        result.result?.status === "uncertain" &&
        !result.result.retrySafe
      ) {
        setInvitationError(
          t("Check the email provider before creating another attempt."),
        );
      }
    } catch {
      setInvitationStatus("uncertain");
      setInvitationRetrySafe(true);
      setInvitationError(
        t(
          "The connection was interrupted. Check the invitation status before retrying.",
        ),
      );
    } finally {
      setInvitationBusy(false);
    }
  }

  return (
    <DialogBackdrop onClose={closeDialog}>
      <div
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-person-title"
      >
        <DialogHeader
          title={createdEmployee ? t("Employee created") : t("Add employee")}
          titleId="add-person-title"
          onClose={closeDialog}
        />
        {createdEmployee ? (
          <>
            <DialogBody className="employee-invitation-created">
              <p>
                <strong>
                  {createdEmployee.firstName} {createdEmployee.lastName}
                </strong>{" "}
                {t("and the employee account were created successfully.")}
              </p>
              <p>
                {t(
                  "Email invitation is optional; the employee signs in with Google using the registered work email.",
                )}
              </p>
              {invitationStatus === "sent" && (
                <p className="form-success" role="status">
                  {t("The email provider accepted the invitation for sending.")}
                </p>
              )}
              {invitationError && <FormError>{invitationError}</FormError>}
            </DialogBody>
            <DialogActions>
              {invitationStatus !== "sent" && (
                <Button
                  type="button"
                  variant="primary"
                  disabled={
                    invitationBusy ||
                    invitationStatus === "sending" ||
                    (invitationStatus === "uncertain" && !invitationRetrySafe)
                  }
                  onClick={() => void sendCreatedEmployeeInvitation()}
                >
                  {invitationBusy
                    ? t("Sending invitation…")
                    : invitationStatus === "uncertain"
                      ? t("Check invitation status")
                      : invitationStatus === "failed"
                        ? t("Retry invitation")
                        : t("Send invitation by email")}
                </Button>
              )}
              <Button type="button" variant="ghost" onClick={closeDialog}>
                {t(invitationStatus === "sent" ? "Done" : "Skip invitation")}
              </Button>
            </DialogActions>
          </>
        ) : (
          <form onSubmit={submit} className="dialog-form">
            <DialogBody className="form-grid">
              <Field label={t("First name")}>
                <input name="firstName" required autoFocus />
              </Field>
              <Field label={t("Last name")}>
                <input name="lastName" required />
              </Field>
              <Field label={t("Work email")} className="span-two">
                <input name="email" type="email" required />
              </Field>
              <Field label={t("Job title")}>
                <select name="jobTitle" required defaultValue="">
                  <option value="" disabled>
                    {t("Select value")}
                  </option>
                  {referenceValues
                    .filter((item) => item.kind === "position" && item.active)
                    .map((item) => (
                      <option key={item.id}>{item.label}</option>
                    ))}
                </select>
              </Field>
              <OrgPlacementFields units={orgUnits} />
              <Field label={t("Level")}>
                <select name="level" defaultValue="">
                  <option value="">{t("Not specified")}</option>
                  {referenceValues
                    .filter((item) => item.kind === "level" && item.active)
                    .map((item) => (
                      <option key={item.id}>{item.label}</option>
                    ))}
                </select>
              </Field>
              <DateField
                name="startDate"
                label={t("Start date")}
                value={startDate}
                required
                onValueChange={(value) => {
                  setStartDate(value);
                  if (!probationManuallySet) {
                    setProbationEnd(addCalendarMonths(value, probationMonths));
                    setProbationResetToken((token) => token + 1);
                  }
                }}
              />
              <DateField
                name="probationEnd"
                label={t("Probation end")}
                value={probationEnd}
                key={probationResetToken}
                onValueChange={(value) => {
                  setProbationEnd(value);
                  setProbationManuallySet(true);
                }}
              />
              {error && <FormError className="span-two">{error}</FormError>}
            </DialogBody>
            <DialogActions>
              <Button type="button" variant="ghost" onClick={onClose}>
                {t("Cancel")}
              </Button>
              <Button variant="primary" disabled={submitting}>
                {submitting ? t("Adding…") : t("Add employee")}
              </Button>
            </DialogActions>
          </form>
        )}
      </div>
    </DialogBackdrop>
  );
}
