"use client";

import { FormEvent, useEffect, useRef, useState, type ReactNode } from "react";
import {
  ChevronDown,
  Download,
  Eye,
  Mail,
  MessageCircle,
  Pencil,
  Trash2,
  UserMinus,
} from "lucide-react";
import { useI18n } from "@/components/LocaleProvider";
import type {
  EmployeeManagerOption,
  EmployeeEditDto,
} from "@/modules/people/types";
import type { OrgUnitDto, ReferenceValueDto } from "@/modules/admin/types";
import {
  DialogActions,
  DialogBackdrop,
  DialogHeader,
  DialogBody,
} from "@/components/ui/Dialog";
import {
  SearchableSelect,
  employeeSelectOptions,
} from "@/components/ui/SearchableSelect";
import { DateField } from "@/components/ui/DateField";
import { Checkbox } from "@/components/ui/Checkbox";
import {
  Button,
  buttonClassName as buttonStyles,
} from "@/components/ui/Button";
import { LinkButton } from "@/components/ui/LinkButton";
import { Chip } from "@/components/ui/Chip";
import { Field } from "@/components/ui/Field";
import { FormError } from "@/components/ui/FormError";
import { OrgPlacementFields } from "@/components/OrgPlacementFields";
import { localDateKey } from "@/modules/shared/date";
import type { EmployeeInvitationSummary } from "@/modules/invitations/queries";
import {
  isEmployeeDeletionConfirmed,
  type EmployeeDeletionBlockingRecord,
  type EmployeeDeletionOutcome,
} from "@/modules/people/deletion-policy";
import { Tooltip } from "@/components/ui/Tooltip";
import { isImportedPlaceholderEmail } from "@/modules/people/imported-email";

type EmployeeDeletionPreview = {
  deletable: boolean;
  error: string | null;
  blockingRecords: EmployeeDeletionBlockingRecord[];
  removals: EmployeeDeletionOutcome[];
  retained: EmployeeDeletionOutcome[];
};

type EditablePrivateDetails = {
  taxCode: string | null;
  contractEndDate: string | null;
  passportNumber: string | null;
  passportDate: string | null;
  passportAuthority: string | null;
  legalEntityValueId: number | null;
};

export function EmployeeProfileActions({
  employee,
  editableEmployee,
  privateDetails,
  canEditSensitive = false,
  managerOptions,
  orgUnits,
  referenceValues,
  technologies,
  canTerminate = false,
  terminationReasons = [],
  accountAccess,
  canManageAccountAccess = false,
  canExportCsv = false,
  canViewAsEmployee = false,
  canDeleteEmployee = false,
  canManageInvitations = false,
  invitationSummary = null,
}: {
  employee: Pick<EmployeeEditDto, "id" | "email" | "firstName" | "lastName">;
  editableEmployee?: EmployeeEditDto;
  privateDetails?: EditablePrivateDetails | null;
  canEditSensitive?: boolean;
  managerOptions: EmployeeManagerOption[];
  orgUnits: OrgUnitDto[];
  referenceValues: ReferenceValueDto[];
  technologies: string[];
  canTerminate?: boolean;
  terminationReasons?: readonly { code: string; label: string }[];
  accountAccess?: { userId: number; enabled: boolean } | null;
  canManageAccountAccess?: boolean;
  canExportCsv?: boolean;
  canViewAsEmployee?: boolean;
  canDeleteEmployee?: boolean;
  canManageInvitations?: boolean;
  invitationSummary?: EmployeeInvitationSummary | null;
}) {
  const { t } = useI18n();
  const [terminating, setTerminating] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [editingProfile, setEditingProfile] = useState(false);
  const [accountBusy, setAccountBusy] = useState(false);
  const [accountError, setAccountError] = useState("");
  const [invitationBusy, setInvitationBusy] = useState(false);
  const [invitationError, setInvitationError] = useState("");
  const [invitationSummaryState, setInvitationSummaryState] =
    useState(invitationSummary);
  const [invitationRequestId, setInvitationRequestId] = useState<string | null>(
    null,
  );
  const [previewBusy, setPreviewBusy] = useState(false);
  const [previewError, setPreviewError] = useState("");
  const [deletingEmployee, setDeletingEmployee] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [deleteConfirmationName, setDeleteConfirmationName] = useState("");
  const [confirmsErroneousTestRecord, setConfirmsErroneousTestRecord] =
    useState(false);
  const [deletionRequestId, setDeletionRequestId] = useState("");
  const [deletionPreview, setDeletionPreview] =
    useState<EmployeeDeletionPreview | null>(null);
  const [deletionPreviewLoading, setDeletionPreviewLoading] = useState(false);
  const [deletionPreviewFailed, setDeletionPreviewFailed] = useState(false);
  // Only the latest preview request may update the dialog.
  const deletionPreviewRequest = useRef(0);
  const menuRoot = useRef<HTMLDivElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const menuPanel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const firstItem = menuPanel.current?.querySelector<HTMLElement>(
      '[role="menuitem"]:not([disabled])',
    );
    firstItem?.focus();
    function onPointerDown(event: PointerEvent) {
      if (!menuRoot.current?.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        setMenuOpen(false);
        menuButton.current?.focus();
        return;
      }
      if (
        !["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key) ||
        !menuPanel.current
      ) {
        return;
      }
      const items = Array.from(
        menuPanel.current.querySelectorAll<HTMLElement>(
          '[role="menuitem"]:not([disabled])',
        ),
      );
      if (!items.length) return;
      event.preventDefault();
      const index = items.indexOf(document.activeElement as HTMLElement);
      const next =
        event.key === "Home"
          ? 0
          : event.key === "End"
            ? items.length - 1
            : (index + (event.key === "ArrowDown" ? 1 : -1) + items.length) %
              items.length;
      items[next]?.focus();
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen]);

  async function changeAccountAccess() {
    if (!accountAccess || !canManageAccountAccess) return;
    setAccountBusy(true);
    setAccountError("");
    const response = await fetch(
      `/api/employees/${employee.id}/account-access`,
      {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ enabled: !accountAccess.enabled }),
      },
    );
    const result = (await response.json()) as { error?: string };
    if (!response.ok) {
      setAccountError(t(result.error ?? "Could not update system access."));
      setAccountBusy(false);
      return;
    }
    window.location.reload();
  }

  async function startEmployeePreview() {
    if (!canViewAsEmployee || previewBusy) return;
    setPreviewBusy(true);
    setPreviewError("");
    try {
      const response = await fetch("/api/view-as", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ employeeId: employee.id }),
      });
      const result = (await response.json()) as {
        returnPath?: string;
        error?: string;
      };
      if (!response.ok) {
        setPreviewError(
          t(result.error ?? "Could not sign in as this employee."),
        );
        setPreviewBusy(false);
        return;
      }
      window.location.assign(result.returnPath ?? `/employees/${employee.id}`);
    } catch {
      setPreviewError(t("Could not sign in as this employee."));
      setPreviewBusy(false);
    }
  }

  const employeeName = `${employee.firstName} ${employee.lastName}`.trim();
  const deleteConfirmed = isEmployeeDeletionConfirmed(
    deleteConfirmationName,
    employeeName,
    confirmsErroneousTestRecord,
  );

  const latestInvitation = invitationSummaryState?.recentAttempts[0] ?? null;
  const staleSending = latestInvitation?.staleSending ?? false;
  const invitationSendable = Boolean(
    invitationSummaryState &&
    !invitationBusy &&
    invitationSummaryState.eligible &&
    invitationSummaryState.deliveryConfigured &&
    !(latestInvitation?.status === "sending" && !staleSending) &&
    !(
      (latestInvitation?.status === "uncertain" || staleSending) &&
      !latestInvitation?.retrySafe
    ),
  );

  async function sendInvitation() {
    const summary = invitationSummaryState;
    if (
      !canManageInvitations ||
      invitationBusy ||
      !summary?.eligible ||
      !summary.deliveryConfigured
    ) {
      return;
    }
    const currentAttempt = summary.recentAttempts[0] ?? null;
    const unresolvedAttempt =
      currentAttempt?.status === "uncertain" ||
      currentAttempt?.status === "sending";
    if (currentAttempt && unresolvedAttempt && !currentAttempt.retrySafe) {
      setInvitationError(
        t("Check the email provider before creating another attempt."),
      );
      return;
    }
    if (
      currentAttempt?.status === "sending" &&
      Date.now() - new Date(currentAttempt.updatedAt).getTime() < 90_000
    ) {
      return;
    }
    if (currentAttempt?.status === "uncertain" || staleSending) {
      const confirmed = window.confirm(
        t(
          "The provider may have accepted this email. Retry the same request safely with its idempotency key?",
        ),
      );
      if (!confirmed) return;
    }
    const attemptId =
      currentAttempt && unresolvedAttempt
        ? currentAttempt.id
        : (invitationRequestId ?? crypto.randomUUID());
    setInvitationRequestId(attemptId);
    setInvitationBusy(true);
    setInvitationError("");
    try {
      const response = await fetch(`/api/employees/${employee.id}/invitation`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          attemptId,
        }),
      });
      const result = (await response.json()) as EmployeeInvitationSummary & {
        error?: string;
        code?: string;
        limit?: string;
        maxAttempts?: number | null;
        retryAfterSeconds?: number;
        result?: { attemptId: string; status: string; retrySafe: boolean };
      };
      if (Array.isArray(result.recentAttempts)) {
        setInvitationSummaryState(result);
      }
      if (
        result.result?.status === "sent" ||
        result.result?.status === "failed"
      ) {
        setInvitationRequestId(null);
      }
      if (!response.ok) {
        setInvitationError(
          result.code === "invitation_rate_limited" &&
            typeof result.retryAfterSeconds === "number"
            ? invitationRateLimitMessage(t, result)
            : t(result.error ?? "Could not send the invitation."),
        );
      } else if (result.result?.status === "sent") {
        setInvitationError("");
      } else if (result.result?.status === "uncertain") {
        setInvitationError(
          t(
            "The provider result is uncertain. Check the status before resending.",
          ),
        );
      }
    } catch {
      setInvitationError(
        t(
          "The connection was interrupted. Check the invitation status before retrying.",
        ),
      );
    } finally {
      setInvitationBusy(false);
    }
  }

  function closeDeleteDialog() {
    deletionPreviewRequest.current += 1;
    setDeletingEmployee(false);
  }

  async function loadDeletionPreview() {
    const request = ++deletionPreviewRequest.current;
    const current = () => request === deletionPreviewRequest.current;
    setDeletionPreview(null);
    setDeletionPreviewFailed(false);
    setDeletionPreviewLoading(true);
    try {
      const response = await fetch(`/api/employees/${employee.id}/deletion`, {
        cache: "no-store",
      });
      const result = (await response.json()) as Partial<
        EmployeeDeletionPreview & { error: string }
      >;
      if (!current()) return;
      if (!response.ok) {
        setDeletionPreviewFailed(true);
        setDeleteError(
          t(result.error ?? "Could not verify employee dependencies."),
        );
        return;
      }
      setDeletionPreview({
        deletable: result.deletable === true,
        error: result.error ?? null,
        blockingRecords: result.blockingRecords ?? [],
        removals: result.removals ?? [],
        retained: result.retained ?? [],
      });
    } catch {
      if (!current()) return;
      setDeletionPreviewFailed(true);
      setDeleteError(t("Could not verify employee dependencies."));
    } finally {
      if (current()) setDeletionPreviewLoading(false);
    }
  }

  async function deleteErroneousEmployee(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (
      !canDeleteEmployee ||
      deleteBusy ||
      !deleteConfirmed ||
      !deletionPreview?.deletable
    )
      return;
    setDeleteBusy(true);
    setDeleteError("");
    try {
      const response = await fetch(`/api/employees/${employee.id}`, {
        method: "DELETE",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          requestId: deletionRequestId,
          confirmationName: deleteConfirmationName,
          confirmsErroneousTestRecord,
        }),
      });
      const result = (await response.json()) as {
        ok?: boolean;
        error?: string;
        blockingRecords?: EmployeeDeletionBlockingRecord[];
      };
      if (!response.ok || result.ok !== true) {
        const blockingRecords = result.blockingRecords;
        if (blockingRecords?.length) {
          setDeletionPreview((current) =>
            current
              ? {
                  ...current,
                  deletable: false,
                  error: result.error ?? null,
                  blockingRecords,
                }
              : current,
          );
        } else {
          setDeleteError(
            t(result.error ?? "Could not safely remove the employee."),
          );
          // Something changed since the dialog opened: refresh what it shows,
          // unless only the typed name is missing.
          if (response.status !== 400) {
            void loadDeletionPreview();
          }
        }
        setDeleteBusy(false);
        return;
      }
      setDeletingEmployee(false);
      window.location.replace("/employees?notice=employee-deleted");
    } catch {
      setDeleteError(t("Could not safely remove the employee."));
      setDeleteBusy(false);
    }
  }

  // The danger group's separator needs an item above it.
  const hasItemsAboveDanger = Boolean(
    canViewAsEmployee ||
    editableEmployee ||
    canExportCsv ||
    (canManageAccountAccess && accountAccess) ||
    (canManageInvitations && invitationSummaryState),
  );

  return (
    <div className="profile-actions">
      {!isImportedPlaceholderEmail(employee.email) && (
        <LinkButton
          native
          variant="ghost"
          href={`https://chat.google.com/u/0/#search/${encodeURIComponent(employee.email)}`}
        >
          <MessageCircle size={17} /> {t("Write in Google Chat")}
        </LinkButton>
      )}
      {(editableEmployee ||
        canTerminate ||
        canExportCsv ||
        canViewAsEmployee ||
        canDeleteEmployee ||
        canManageInvitations) && (
        <div className="profile-actions-menu" ref={menuRoot}>
          <Button
            ref={menuButton}
            type="button"
            variant="ghost"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            aria-controls="employee-actions-menu"
            onClick={() => setMenuOpen((open) => !open)}
          >
            {t("Actions")} <ChevronDown size={16} aria-hidden="true" />
          </Button>
          {menuOpen && (
            <div
              ref={menuPanel}
              id="employee-actions-menu"
              className="profile-actions-menu-panel"
              role="menu"
              aria-label={t("Employee actions")}
            >
              {canViewAsEmployee && (
                <button
                  type="button"
                  className="profile-actions-menu-item"
                  role="menuitem"
                  onClick={() => void startEmployeePreview()}
                  disabled={previewBusy}
                >
                  <Eye size={15} aria-hidden="true" />
                  {previewBusy
                    ? t("Signing in…")
                    : `${t("Log in as")} ${employeeName}`}
                </button>
              )}
              {editableEmployee && (
                <button
                  type="button"
                  className="profile-actions-menu-item"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    setEditingProfile(true);
                  }}
                >
                  <Pencil size={15} aria-hidden="true" />
                  {t("Edit profile")}
                </button>
              )}
              {canExportCsv && (
                <a
                  className="profile-actions-menu-item"
                  role="menuitem"
                  href={`/api/employees/export?employeeId=${employee.id}`}
                >
                  <Download size={15} aria-hidden="true" />
                  {t("Export CSV")}
                </a>
              )}
              {(canExportCsv || editableEmployee) && canManageAccountAccess && (
                <div
                  className="profile-actions-menu-separator"
                  role="separator"
                />
              )}
              {canManageAccountAccess && accountAccess && (
                <button
                  type="button"
                  className="profile-actions-menu-item"
                  role="menuitem"
                  onClick={() => void changeAccountAccess()}
                  disabled={accountBusy}
                >
                  {t(
                    accountAccess.enabled
                      ? "Disable system access"
                      : "Enable system access",
                  )}
                </button>
              )}
              {canManageInvitations && invitationSummaryState && (
                <div
                  className="profile-invitation-summary"
                  role="group"
                  aria-label={t("Employee invitation status")}
                >
                  <div className="profile-invitation-summary-heading">
                    <strong>{t("Invitation")}</strong>
                    <Chip
                      status={invitationStatusClass(
                        latestInvitation?.status,
                        invitationSummaryState.invitationState,
                      )}
                    >
                      {t(
                        invitationStatusLabel(
                          latestInvitation?.status,
                          invitationSummaryState.invitationState,
                        ),
                      )}
                    </Chip>
                  </div>
                  {invitationSummaryState.invitationState === "pending" &&
                    invitationSummaryState.expiresAt && (
                      <small>
                        {t("Link valid until")}:{" "}
                        {formatInvitationDate(invitationSummaryState.expiresAt)}
                      </small>
                    )}
                  {invitationSummaryState.redeemedAt && (
                    <small>
                      {t("Accepted")}:{" "}
                      {formatInvitationDate(invitationSummaryState.redeemedAt)}
                    </small>
                  )}
                  {latestInvitation && (
                    <small>
                      {t("Last attempt")}:{" "}
                      {formatInvitationDate(latestInvitation.requestedAt)}
                    </small>
                  )}
                  <small>
                    {t("Access")}:{" "}
                    {t(
                      invitationLoginLabel(
                        invitationSummaryState.loginActivity,
                      ),
                    )}
                    {invitationSummaryState.lastLoginAt
                      ? ` · ${formatInvitationDate(invitationSummaryState.lastLoginAt)}`
                      : ""}
                  </small>
                </div>
              )}
              {canManageInvitations &&
                invitationSummaryState &&
                invitationSummaryState.invitationState !== "accepted" && (
                  <Tooltip
                    className="grid"
                    text={
                      !invitationSummaryState.deliveryConfigured
                        ? t("No invitation delivery is configured.")
                        : !invitationSummaryState.eligible
                          ? t(
                              invitationEligibilityLabel(
                                invitationSummaryState.eligibilityCode,
                              ),
                            )
                          : undefined
                    }
                  >
                    <button
                      type="button"
                      className="profile-actions-menu-item"
                      role="menuitem"
                      // aria-disabled, not disabled: the reason tooltip still
                      // shows on hover and reaches screen readers.
                      aria-disabled={!invitationSendable || undefined}
                      onClick={() => {
                        if (invitationSendable) void sendInvitation();
                      }}
                    >
                      <Mail size={15} aria-hidden="true" />
                      {t(
                        invitationActionLabel({
                          busy: invitationBusy,
                          latestStatus: latestInvitation?.status,
                          invitationState:
                            invitationSummaryState.invitationState,
                          retrySafe: latestInvitation?.retrySafe ?? false,
                          staleSending,
                        }),
                      )}
                    </button>
                  </Tooltip>
                )}
              {hasItemsAboveDanger &&
                (canDeleteEmployee || (canTerminate && editableEmployee)) && (
                  <div
                    className="profile-actions-menu-separator"
                    role="separator"
                  />
                )}
              {canDeleteEmployee && (
                <button
                  type="button"
                  className="profile-actions-menu-item profile-actions-menu-danger"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    setDeleteError("");
                    setDeleteConfirmationName("");
                    setConfirmsErroneousTestRecord(false);
                    setDeletionRequestId(crypto.randomUUID());
                    setDeletingEmployee(true);
                    void loadDeletionPreview();
                  }}
                >
                  <Trash2 size={15} aria-hidden="true" />
                  {t("Delete employee")}
                </button>
              )}
              {canTerminate && editableEmployee && (
                <button
                  type="button"
                  className="profile-actions-menu-item profile-actions-menu-danger"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    setTerminating(true);
                  }}
                >
                  <UserMinus size={15} aria-hidden="true" />
                  {t("End employment")}
                </button>
              )}
              {accountError && (
                <FormError className="profile-actions-menu-error">
                  {accountError}
                </FormError>
              )}
              {invitationError && (
                <FormError className="profile-actions-menu-error">
                  {t(invitationError)}
                </FormError>
              )}
              {previewError && (
                <FormError className="profile-actions-menu-error">
                  {previewError}
                </FormError>
              )}
            </div>
          )}
        </div>
      )}
      {editingProfile && editableEmployee && (
        <EditEmployeeDialog
          employee={editableEmployee}
          privateDetails={privateDetails}
          canEditSensitive={canEditSensitive}
          managerOptions={managerOptions}
          orgUnits={orgUnits}
          referenceValues={referenceValues}
          technologies={technologies}
          mode="profile"
          onClose={() => setEditingProfile(false)}
        />
      )}
      {terminating && editableEmployee && (
        <TerminateEmployeeDialog
          employee={editableEmployee}
          managerOptions={managerOptions}
          catalogReasons={terminationReasons}
          onClose={() => setTerminating(false)}
        />
      )}
      {deletingEmployee && (
        <DialogBackdrop
          onClose={() => {
            if (deleteBusy) return;
            closeDeleteDialog();
          }}
        >
          <form
            className="dialog compact-dialog employee-delete-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-employee-title"
            onSubmit={deleteErroneousEmployee}
          >
            <DialogHeader
              title={t("Delete employee permanently")}
              titleId="delete-employee-title"
            />
            <DialogBody>
              <p>
                {t("You are about to permanently remove")}{" "}
                <strong>{employeeName}</strong>.{" "}
                {t("This action cannot be undone.")}
              </p>
              <p>
                {t(
                  "This is not termination or disabling system access. The employee and linked account will be removed only if no protected HR or shared business records exist.",
                )}
              </p>
              {deletionPreviewLoading && (
                <p className="employee-delete-loading" role="status">
                  {t("Checking linked records…")}
                </p>
              )}
              {deletionPreviewFailed && !deletionPreviewLoading && (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    setDeleteError("");
                    void loadDeletionPreview();
                  }}
                >
                  {t("Try again")}
                </Button>
              )}
              {deletionPreview && !deletionPreview.deletable && (
                <section
                  className="employee-delete-blockers"
                  aria-labelledby="delete-employee-blockers"
                >
                  <h3 id="delete-employee-blockers">
                    {t("Deletion is blocked")}
                  </h3>
                  {deletionPreview.error && (
                    <p role="alert">{t(deletionPreview.error)}</p>
                  )}
                  {deletionPreview.blockingRecords.length > 0 && (
                    <ul>
                      {deletionPreview.blockingRecords.map((record) => (
                        <li key={record.category}>
                          {t(record.category)}
                          <span>{record.count}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              )}
              {deletionPreview?.deletable && (
                <div className="employee-delete-outcome">
                  <section aria-labelledby="delete-employee-removed">
                    <h3 id="delete-employee-removed">{t("Will be deleted")}</h3>
                    <ul>
                      {deletionPreview.removals.map((item) => (
                        <li key={item.label}>
                          {t(item.label)}
                          <span>{item.count}</span>
                        </li>
                      ))}
                    </ul>
                  </section>
                  <section aria-labelledby="delete-employee-retained">
                    <h3 id="delete-employee-retained">{t("Will be kept")}</h3>
                    <ul>
                      {deletionPreview.retained.map((item) => (
                        <li key={item.label}>
                          {t(item.label)}
                          <span>{item.count}</span>
                        </li>
                      ))}
                    </ul>
                  </section>
                </div>
              )}
              <div className="form-grid">
                <Field
                  label={t("Type the employee name to confirm")}
                  className="employee-delete-confirmation span-two"
                >
                  <input
                    type="text"
                    autoComplete="off"
                    placeholder={employeeName}
                    maxLength={240}
                    value={deleteConfirmationName}
                    disabled={deleteBusy}
                    onChange={(event) =>
                      setDeleteConfirmationName(event.target.value)
                    }
                    required
                  />
                </Field>
              </div>
              <Checkbox
                className="employee-delete-attestation"
                required
                disabled={deleteBusy}
                checked={confirmsErroneousTestRecord}
                onChange={(event) =>
                  setConfirmsErroneousTestRecord(event.target.checked)
                }
              >
                <span>
                  {t(
                    "I confirm this employee was created by mistake or for testing.",
                  )}
                </span>
              </Checkbox>
              {deleteError && <FormError>{deleteError}</FormError>}
            </DialogBody>
            <DialogActions>
              <Button
                type="button"
                variant="ghost"
                disabled={deleteBusy}
                onClick={closeDeleteDialog}
              >
                {t("Cancel")}
              </Button>
              <Button
                variant="danger"
                type="submit"
                disabled={
                  deleteBusy || !deleteConfirmed || !deletionPreview?.deletable
                }
                aria-busy={deleteBusy}
              >
                {deleteBusy ? t("Removing…") : t("Delete permanently")}
              </Button>
            </DialogActions>
          </form>
        </DialogBackdrop>
      )}
    </div>
  );
}

export function EmployeeProfileEditButton({
  employee,
  privateDetails,
  canEditSensitive = false,
  managerOptions,
  orgUnits,
  referenceValues,
  technologies,
  buttonLabel,
  buttonClassName = buttonStyles({ variant: "primary" }),
  icon,
  mode = "profile",
  ariaLabel,
  iconOnly = false,
  dialogTitle,
  onActivate,
}: {
  employee: EmployeeEditDto;
  privateDetails?: EditablePrivateDetails | null;
  canEditSensitive?: boolean;
  managerOptions: EmployeeManagerOption[];
  orgUnits: OrgUnitDto[];
  referenceValues: ReferenceValueDto[];
  technologies: string[];
  buttonLabel: string;
  buttonClassName?: string;
  icon?: ReactNode;
  mode?: "profile" | "employment-change" | "employment-edit" | "contacts";
  ariaLabel?: string;
  iconOnly?: boolean;
  /** Translation key; replaces the title the mode gives the dialog. */
  dialogTitle?: string;
  onActivate?: () => void;
}) {
  const { t } = useI18n();
  const [editing, setEditing] = useState(false);
  return (
    <>
      <Tooltip text={iconOnly ? t(ariaLabel ?? buttonLabel) : undefined}>
        <button
          type="button"
          className={buttonClassName}
          role={
            buttonClassName.includes("profile-actions-menu-item")
              ? "menuitem"
              : undefined
          }
          aria-label={ariaLabel ? t(ariaLabel) : undefined}
          onClick={() => {
            onActivate?.();
            setEditing(true);
          }}
        >
          {icon ?? <Pencil size={17} />}
          {iconOnly ? (
            <span className="sr-only">{t(buttonLabel)}</span>
          ) : (
            t(buttonLabel)
          )}
        </button>
      </Tooltip>
      {editing && (
        <EditEmployeeDialog
          employee={employee}
          privateDetails={privateDetails}
          canEditSensitive={canEditSensitive}
          managerOptions={managerOptions}
          orgUnits={orgUnits}
          referenceValues={referenceValues}
          technologies={technologies}
          mode={mode}
          title={dialogTitle}
          onClose={() => setEditing(false)}
        />
      )}
    </>
  );
}

const terminationReasons = [
  ["workload", "Велике навантаження"],
  ["another_company", "Інша компанія"],
  ["career_change", "Зміна напряму"],
  ["stress", "Високий рівень стресу"],
  ["no_growth", "Немає карʼєрного зростання"],
  ["no_recognition", "Немає визнання"],
  ["management_communication", "Комунікація з керівництвом"],
  ["team_conflict", "Конфлікти в колективі"],
  ["role_mismatch", "Невідповідність посаді"],
  ["low_salary", "Недостатня зарплата"],
  ["performance", "Незадовільний перформанс"],
  ["commute", "Незручна дорога"],
  ["expectations", "Очікування не справдилися"],
  ["relocation", "Переїзд"],
  ["project_closed", "Закриття проєкту"],
  ["low_productivity", "Низька продуктивність"],
] as const;

function TerminateEmployeeDialog({
  employee,
  managerOptions,
  catalogReasons,
  onClose,
}: {
  employee: EmployeeEditDto;
  managerOptions: EmployeeManagerOption[];
  catalogReasons: readonly { code: string; label: string }[];
  onClose: () => void;
}) {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [reviewing, setReviewing] = useState(false);
  const [lastWorkingDay, setLastWorkingDay] = useState(localDateKey());
  const [terminationType, setTerminationType] = useState("resignation");
  const [selectedReasons, setSelectedReasons] = useState<string[]>([]);
  const [description, setDescription] = useState("");
  const reviewHeadingRef = useRef<HTMLHeadingElement>(null);
  const [pendingPayload, setPendingPayload] = useState<{
    lastWorkingDay: string;
    terminationType: string;
    reasonCodes: string[];
    description: string;
    rehireEligible: boolean;
    taskTransferEmployeeId: string | null;
  } | null>(null);
  const today = localDateKey();

  useEffect(() => {
    if (!reviewing) return;
    const frame = window.requestAnimationFrame(() => {
      reviewHeadingRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [reviewing]);

  const reasons = catalogReasons.length ? catalogReasons : terminationReasons;
  async function confirmTermination() {
    if (!pendingPayload) return;
    setBusy(true);
    setError("");
    const response = await fetch(`/api/employees/${employee.id}/terminate`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(pendingPayload),
    });
    const result = (await response.json()) as { error?: string };
    if (!response.ok) {
      const serverError = result.error ?? "";
      setError(
        serverError === "Check the submitted fields."
          ? t("Please correct the highlighted fields.")
          : serverError || t("Could not end employment."),
      );
      setBusy(false);
      setReviewing(false);
      return;
    }
    window.location.reload();
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (!lastWorkingDay || lastWorkingDay > today) {
      setError(t("Choose a valid last working day."));
      return;
    }
    if (selectedReasons.length === 0) {
      setError(t("Select at least one termination reason."));
      document.getElementById("termination-reasons")?.focus();
      return;
    }
    const form = new FormData(event.currentTarget);
    setPendingPayload({
      lastWorkingDay,
      terminationType,
      reasonCodes: selectedReasons,
      description: description.trim(),
      rehireEligible: form.get("rehireEligible") === "on",
      taskTransferEmployeeId:
        String(form.get("taskTransferEmployeeId") || "") || null,
    });
    setReviewing(true);
  }
  return (
    <DialogBackdrop onClose={onClose} confirmWhenDirty>
      <div
        className="dialog termination-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="termination-dialog-title"
      >
        <DialogHeader
          title={t("End employment")}
          titleId="termination-dialog-title"
          onClose={onClose}
        />
        {reviewing && pendingPayload ? (
          <>
            <DialogBody>
              <div
                className="termination-review"
                aria-live="polite"
                aria-labelledby="termination-review-title"
              >
                <h3
                  id="termination-review-title"
                  ref={reviewHeadingRef}
                  tabIndex={-1}
                >
                  {t("Confirm employment end")}
                </h3>
                <p>
                  {employee.firstName} {employee.lastName} ·{" "}
                  {t("Last working day")}:{" "}
                  <strong>{pendingPayload.lastWorkingDay}</strong>
                </p>
                <p>
                  {t(
                    "Pending leave, reimbursement, correction and task workflows will be closed or transferred.",
                  )}
                </p>
              </div>
            </DialogBody>
            <DialogActions>
              <Button
                type="button"
                variant="ghost"
                onClick={() => setReviewing(false)}
                disabled={busy}
              >
                {t("Continue editing")}
              </Button>
              <Button
                type="button"
                variant="danger"
                onClick={() => void confirmTermination()}
                disabled={busy}
              >
                {busy ? t("Saving…") : t("Confirm and end employment")}
              </Button>
            </DialogActions>
          </>
        ) : (
          <form className="dialog-form" onSubmit={submit}>
            <DialogBody className="form-grid">
              <DateField
                name="lastWorkingDay"
                label={t("Last working day")}
                value={lastWorkingDay}
                max={today}
                required
                onValueChange={setLastWorkingDay}
              />
              <Field label={t("Termination type")}>
                <select
                  name="terminationType"
                  value={terminationType}
                  onChange={(event) => setTerminationType(event.target.value)}
                >
                  <option value="resignation">{t("Resignation")}</option>
                  <option value="mutual_agreement">
                    {t("Mutual agreement")}
                  </option>
                  <option value="involuntary">{t("Involuntary")}</option>
                  <option value="project_completion">
                    {t("Project completion")}
                  </option>
                </select>
              </Field>
              <fieldset
                className="span-two managed-multi-select"
                id="termination-reasons"
                tabIndex={-1}
                aria-describedby={error ? "termination-error" : undefined}
                aria-invalid={selectedReasons.length === 0 && Boolean(error)}
              >
                <legend>{t("Termination reasons")}</legend>
                <div>
                  {reasons.map((item) => {
                    const [code, label] =
                      "code" in item ? [item.code, item.label] : item;
                    return (
                      <Checkbox
                        key={code}
                        name="reasonCodes"
                        value={code}
                        checked={selectedReasons.includes(code)}
                        onChange={(event) =>
                          setSelectedReasons((current) =>
                            event.target.checked
                              ? [...current, code]
                              : current.filter((item) => item !== code),
                          )
                        }
                      >
                        <span>{label}</span>
                      </Checkbox>
                    );
                  })}
                </div>
              </fieldset>
              <Field label={t("Additional description")} className="span-two">
                <textarea
                  name="description"
                  rows={3}
                  maxLength={2000}
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                />
              </Field>
              <Field label={t("Transfer open tasks to")} className="span-two">
                <SearchableSelect
                  name="taskTransferEmployeeId"
                  defaultValue={employee.managerId ?? ""}
                  options={employeeSelectOptions(
                    managerOptions.filter((item) => item.id !== employee.id),
                  )}
                  placeholder={t("Leave unassigned")}
                  searchPlaceholder={t("Search by name or position")}
                  emptyLabel={t("No employees found.")}
                />
              </Field>
              <Checkbox className="span-two" name="rehireEligible">
                {t("Eligible for rehire")}
              </Checkbox>
              {error && (
                <FormError className="span-two" id="termination-error">
                  {error}
                </FormError>
              )}
            </DialogBody>
            <DialogActions>
              <Button type="button" variant="ghost" onClick={onClose}>
                {t("Cancel")}
              </Button>
              <Button
                type="submit"
                variant="danger"
                disabled={
                  busy || !lastWorkingDay || selectedReasons.length === 0
                }
              >
                {busy ? t("Saving…") : t("End employment")}
              </Button>
            </DialogActions>
          </form>
        )}
      </div>
    </DialogBackdrop>
  );
}

function EditEmployeeDialog({
  employee,
  privateDetails,
  canEditSensitive = false,
  managerOptions,
  orgUnits,
  referenceValues,
  technologies,
  mode,
  title,
  onClose,
}: {
  employee: EmployeeEditDto;
  privateDetails?: EditablePrivateDetails | null;
  canEditSensitive?: boolean;
  managerOptions: EmployeeManagerOption[];
  orgUnits: OrgUnitDto[];
  referenceValues: ReferenceValueDto[];
  technologies: string[];
  mode: "profile" | "employment-change" | "employment-edit" | "contacts";
  title?: string;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const form = new FormData(event.currentTarget);
    const values = Object.fromEntries(form.entries());
    // A blank field keeps an imported former employee's hidden placeholder.
    if (form.has("email") && !values.email) values.email = employee.email;
    const employmentFields = {
      jobTitle: values.jobTitle,
      division: values.division,
      department: values.department,
      team: values.team,
      divisionUnitId: values.divisionUnitId,
      departmentUnitId: values.departmentUnitId,
      teamUnitId: values.teamUnitId,
      level: values.level,
      location: values.location,
      employmentType: values.employmentType,
      managerId: values.managerId,
    };
    const payload =
      mode === "employment-change"
        ? {
            ...employmentFields,
            changeReason: values.changeReason,
            effectiveDate: values.effectiveDate,
            employmentChange: true,
          }
        : mode === "employment-edit"
          ? { ...employmentFields, employmentEdit: true }
          : mode === "contacts"
            ? { ...values, contactsEdit: true }
            : {
                ...values,
                technologies: form.getAll("technologies").map(String),
              };
    const response = await fetch(`/api/employees/${employee.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
    const result = (await response.json()) as { error?: string };
    if (!response.ok) {
      setError(t(result.error ?? "Could not update this profile."));
      setBusy(false);
      return;
    }
    window.location.reload();
  }

  return (
    <DialogBackdrop onClose={onClose}>
      <div
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="edit-profile-title"
      >
        <DialogHeader
          title={t(
            title ??
              (mode === "employment-change"
                ? "Add position"
                : mode === "employment-edit"
                  ? "Edit position"
                  : mode === "contacts"
                    ? "Edit contacts"
                    : "Edit employee profile"),
          )}
          titleId="edit-profile-title"
          onClose={onClose}
        />
        <form className="dialog-form" onSubmit={submit}>
          <DialogBody className="form-grid">
            {mode === "profile" && (
              <>
                <div className="form-section-title span-two">
                  {t("Personal details")}
                </div>
                <Field label={t("First name")}>
                  <input
                    name="firstName"
                    defaultValue={employee.firstName}
                    required
                  />
                </Field>
                <Field label={t("Last name")}>
                  <input
                    name="lastName"
                    defaultValue={employee.lastName}
                    required
                  />
                </Field>
                <Field label={t("Full name in Ukrainian")} className="span-two">
                  <input
                    name="ukrainianName"
                    defaultValue={employee.ukrainianName ?? ""}
                  />
                </Field>
                <Field label={t("Work email")} className="span-two">
                  <input
                    name="email"
                    type="email"
                    defaultValue={
                      isImportedPlaceholderEmail(employee.email)
                        ? ""
                        : employee.email
                    }
                    required={!isImportedPlaceholderEmail(employee.email)}
                  />
                </Field>
                {canEditSensitive && (
                  <>
                    <Field label={t("Personal email")}>
                      <input
                        name="personalEmail"
                        type="email"
                        defaultValue={employee.personalEmail ?? ""}
                      />
                    </Field>
                    <DateField
                      name="birthDate"
                      label={t("Birth date")}
                      value={employee.birthDate ?? ""}
                    />
                    <Field label={t("Gender")}>
                      <select
                        name="gender"
                        defaultValue={employee.gender ?? ""}
                      >
                        <option value="">{t("Not specified")}</option>
                        <option value="Female">{t("Female")}</option>
                        <option value="Male">{t("Male")}</option>
                        <option value="Non-binary">{t("Non-binary")}</option>
                      </select>
                    </Field>
                    <div className="form-section-title span-two">
                      {t("Sensitive HR information")}
                    </div>
                    <Field label={t("Tax Code")}>
                      <input
                        name="taxCode"
                        defaultValue={privateDetails?.taxCode ?? ""}
                        maxLength={40}
                      />
                    </Field>
                    <DateField
                      name="contractEndDate"
                      label={t("Contract End Date")}
                      value={privateDetails?.contractEndDate ?? ""}
                    />
                    <Field label={t("Passport Number")}>
                      <input
                        name="passportNumber"
                        defaultValue={privateDetails?.passportNumber ?? ""}
                        maxLength={80}
                      />
                    </Field>
                    <DateField
                      name="passportDate"
                      label={t("Passport Date")}
                      value={privateDetails?.passportDate ?? ""}
                    />
                    <Field label={t("Passport Authority")}>
                      <input
                        name="passportAuthority"
                        defaultValue={privateDetails?.passportAuthority ?? ""}
                        maxLength={200}
                      />
                    </Field>
                    <Field label={t("Legal Entity")}>
                      <select
                        name="legalEntityValueId"
                        defaultValue={privateDetails?.legalEntityValueId ?? ""}
                      >
                        <option value="">{t("Not specified")}</option>
                        {referenceValues
                          .filter(
                            (item) =>
                              item.kind === "legal_entity" && item.active,
                          )
                          .map((item) => (
                            <option key={item.id} value={item.id}>
                              {item.label}
                            </option>
                          ))}
                      </select>
                    </Field>
                  </>
                )}
              </>
            )}
            {mode === "contacts" ? (
              <>
                <Field
                  label={t("Work phone")}
                  className={canEditSensitive ? undefined : "span-two"}
                >
                  <input
                    name="workPhone"
                    type="tel"
                    maxLength={50}
                    defaultValue={employee.workPhone ?? ""}
                  />
                </Field>
                {canEditSensitive && (
                  <>
                    <Field label={t("Mobile phone")}>
                      <input
                        name="phone"
                        type="tel"
                        maxLength={50}
                        defaultValue={employee.phone ?? ""}
                      />
                    </Field>
                    <Field label={t("Address")} className="span-two">
                      <input
                        name="address"
                        maxLength={500}
                        defaultValue={employee.address ?? ""}
                      />
                    </Field>
                  </>
                )}
              </>
            ) : (
              <>
                {/* The position dialogs have only this section: no heading. */}
                {mode === "profile" && (
                  <div className="form-section-title span-two">
                    {t("Employment")}
                  </div>
                )}
                {mode === "profile" && (
                  <Field label={t("Employee ID")}>
                    <input
                      name="employeeCode"
                      defaultValue={employee.employeeCode ?? ""}
                    />
                  </Field>
                )}
                <Field label={t("Job title")}>
                  <select
                    name="jobTitle"
                    defaultValue={employee.jobTitle}
                    required
                  >
                    {optionsWithCurrent(
                      referenceValues,
                      "position",
                      employee.jobTitle,
                    ).map((value) => (
                      <option key={value}>{value}</option>
                    ))}
                  </select>
                </Field>
                <OrgPlacementFields
                  units={orgUnits}
                  initialDivisionId={employee.divisionUnitId}
                  initialDepartmentId={employee.departmentUnitId}
                  initialTeamId={employee.teamUnitId}
                  division={employee.division}
                  department={employee.department}
                  team={employee.team ?? ""}
                />
                <Field label={t("Level")}>
                  <select name="level" defaultValue={employee.level ?? ""}>
                    <option value="">{t("Not specified")}</option>
                    {optionsWithCurrent(
                      referenceValues,
                      "level",
                      employee.level,
                    )
                      .filter(Boolean)
                      .map((value) => (
                        <option key={value}>{value}</option>
                      ))}
                  </select>
                </Field>
                <Field label={t("Location")}>
                  <input name="location" defaultValue={employee.location} />
                </Field>
                {mode === "profile" && (
                  <fieldset className="span-two managed-multi-select">
                    <legend>{t("Technologies")}</legend>
                    <p>
                      {t(
                        "Select values maintained in admin profile dictionaries.",
                      )}
                    </p>
                    <div>
                      {referenceValues
                        .filter(
                          (item) => item.kind === "technology" && item.active,
                        )
                        .map((item) => (
                          <Checkbox
                            key={item.id}
                            name="technologies"
                            value={item.label}
                            defaultChecked={technologies.includes(item.label)}
                          >
                            <span>{item.label}</span>
                          </Checkbox>
                        ))}
                    </div>
                  </fieldset>
                )}
                <Field label={t("Employment")}>
                  <select
                    name="employmentType"
                    defaultValue={employee.employmentType}
                  >
                    {optionsWithCurrent(
                      referenceValues,
                      "employment_type",
                      employee.employmentType,
                    ).map((value) => (
                      <option key={value}>{value}</option>
                    ))}
                  </select>
                </Field>
                <Field label={t("Manager")}>
                  <SearchableSelect
                    name="managerId"
                    defaultValue={employee.managerId ?? ""}
                    options={employeeSelectOptions(
                      managerOptions.filter(
                        (person) => person.id !== employee.id,
                      ),
                    )}
                    placeholder={t("Not assigned")}
                    searchPlaceholder={t("Search by name or position")}
                    emptyLabel={t("No employees found.")}
                  />
                </Field>
                {mode === "profile" ? (
                  <>
                    <Field label={t("Status")}>
                      <select name="status" defaultValue={employee.status}>
                        <option value="active">{t("Active")}</option>
                        <option value="on_leave">{t("On leave")}</option>
                        <option value="inactive">{t("Inactive")}</option>
                      </select>
                    </Field>
                    <DateField
                      name="startDate"
                      label={t("Start date")}
                      value={employee.startDate}
                      required
                      readOnly
                    />
                    <DateField
                      name="probationEnd"
                      label={t("Probation end")}
                      value={employee.probationEnd ?? ""}
                    />
                  </>
                ) : mode === "employment-change" ? (
                  <DateField
                    name="effectiveDate"
                    label={t("Effective date")}
                    value={localDateKey()}
                    required
                  />
                ) : null}
                {mode === "employment-change" && (
                  <Field label={t("Reason for change")} className="span-two">
                    <input
                      name="changeReason"
                      placeholder={t(
                        "Promotion, transfer, profile correction…",
                      )}
                      required
                    />
                  </Field>
                )}
              </>
            )}
            {error && <FormError className="span-two">{error}</FormError>}
          </DialogBody>
          <DialogActions>
            <Button type="button" variant="ghost" onClick={onClose}>
              {t("Cancel")}
            </Button>
            <Button variant="primary" disabled={busy}>
              {busy ? t("Saving…") : t("Save changes")}
            </Button>
          </DialogActions>
        </form>
      </div>
    </DialogBackdrop>
  );
}

function optionsWithCurrent(
  values: ReferenceValueDto[],
  kind: ReferenceValueDto["kind"],
  current?: string | null,
) {
  return [
    ...new Set([
      ...(current ? [current] : []),
      ...values
        .filter((value) => value.kind === kind && value.active)
        .map((value) => value.label),
    ]),
  ];
}

/** Says which sending limit applies and when the next invitation can go. */
function invitationRateLimitMessage(
  t: (key: string) => string,
  input: {
    limit?: string;
    maxAttempts?: number | null;
    retryAfterSeconds?: number;
  },
) {
  const seconds = Math.max(1, Math.ceil(input.retryAfterSeconds ?? 60));
  const wait =
    seconds < 60
      ? t("{count} s").replace("{count}", String(seconds))
      : t("{count} min").replace("{count}", String(Math.ceil(seconds / 60)));
  const template =
    input.limit === "employee_hourly"
      ? "This employee already received {max} invitations in the last hour. You can send the next one in {wait}."
      : input.limit === "actor_hourly"
        ? "You have sent {max} invitations in the last hour. You can send the next one in {wait}."
        : "An invitation was just sent to this employee. You can send another one in {wait}.";
  return t(template)
    .replace("{max}", String(input.maxAttempts ?? ""))
    .replace("{wait}", wait);
}

function invitationEligibilityLabel(code: string | null) {
  const labels: Record<string, string> = {
    employee_missing: "Employee not found.",
    account_missing: "This employee does not have a linked system account.",
    identity_ambiguous:
      "The employee and account relationship is ambiguous; the invitation was not sent.",
    email_mismatch:
      "The employee work email and linked account email do not match.",
    invalid_email: "The employee does not have a valid work email.",
    account_disabled:
      "System access is disabled. Enable access before sending an invitation.",
    employee_terminated:
      "Terminated employees cannot receive a system invitation.",
    system_account:
      "Invitations cannot be sent to protected or non-employee system accounts.",
  };
  return labels[code ?? ""] ?? "Employee invitation is unavailable.";
}

type InvitationAttemptStatus = "sending" | "sent" | "failed" | "uncertain";
type InvitationState = EmployeeInvitationSummary["invitationState"];

/** Delivery problems come first; otherwise show the employee's state. */
function invitationStatusLabel(
  status: InvitationAttemptStatus | undefined,
  state: InvitationState,
) {
  switch (status) {
    case "sending":
      return "Sending invitation…";
    case "failed":
      // A failed reminder or resend matters even if an older link still works.
      if (state !== "accepted") return "Invitation sending failed";
      break;
    case "uncertain":
      return "Invitation result is uncertain";
  }
  switch (state) {
    case "pending":
      return "Invitation sent";
    case "expired":
      return "Invitation expired";
    case "accepted":
      return "Accepted";
    default:
      return "Not sent";
  }
}

function invitationStatusClass(
  status: InvitationAttemptStatus | undefined,
  state: InvitationState,
) {
  if (status === "failed" && state !== "accepted") return "rejected";
  if (status === "sending" || status === "uncertain") return "pending";
  if (state === "accepted") return "approved";
  if (state === "expired") return "rejected";
  return "pending";
}

function invitationLoginLabel(
  activity: "logged_in" | "not_logged_in" | "unknown",
) {
  if (activity === "logged_in") return "Already signed in";
  if (activity === "not_logged_in") return "Has not signed in yet";
  return "Sign-in history unavailable";
}

function invitationActionLabel(input: {
  busy: boolean;
  latestStatus?: InvitationAttemptStatus;
  invitationState: InvitationState;
  retrySafe: boolean;
  staleSending: boolean;
}) {
  if (input.busy) return "Sending invitation…";
  if (
    input.latestStatus === "uncertain" ||
    (input.latestStatus === "sending" && input.staleSending)
  ) {
    return input.retrySafe
      ? "Safely check invitation status"
      : "Check provider status before retrying";
  }
  if (input.latestStatus === "sending") return "Sending invitation…";
  if (input.invitationState === "pending") return "Send invitation reminder";
  if (input.invitationState === "expired") return "Resend invitation";
  return "Send system invitation";
}

function formatInvitationDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}
