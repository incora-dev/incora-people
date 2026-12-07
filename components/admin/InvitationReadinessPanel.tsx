"use client";

import Link from "next/link";
import { useI18n } from "@/components/LocaleProvider";
import type { InvitationReadiness } from "@/modules/invitations/readiness";
import { Chip } from "@/components/ui/Chip";
import { PanelHeading } from "@/components/ui/PanelHeading";

const reasonLabels: Record<string, string> = {
  employee_missing: "No linked employee profile",
  account_missing: "No linked employee profile",
  identity_ambiguous: "Several accounts match one employee",
  email_mismatch: "Account email or link differs from the profile",
  invalid_email: "Invalid work email in the profile",
  system_account: "This role cannot receive invitations",
  employee_terminated: "The matching employee is terminated",
  account_disabled: "System access is disabled",
};

/**
 * Pre-flight check before turning on INVITATION_ACCESS_REQUIRED: accounts
 * that sign in today but cannot be invited would lose access.
 */
export function InvitationReadinessPanel({
  readiness,
  enforced,
  googleSignIn,
}: {
  readiness: InvitationReadiness;
  enforced: boolean;
  googleSignIn: boolean;
}) {
  const { t } = useI18n();
  const ready = readiness.blocked.length === 0 && googleSignIn;
  return (
    <article
      className="panel data-panel invitation-readiness"
      id="settings-invitation-readiness"
    >
      <PanelHeading
        title={t("Invitation access readiness")}
        description={
          enforced
            ? t("Sign-in requires an accepted invitation.")
            : t("Check before requiring an accepted invitation for sign-in.")
        }
        actions={
          <Chip status={ready ? "active" : "pending"}>
            {ready ? t("Ready") : t("Attention required")}
          </Chip>
        }
      />
      <div className="integrity-check-list">
        <div>
          <span>{t("Can sign in now")}</span>
          <strong>{readiness.admitted}</strong>
        </div>
        <div>
          <span>{t("Access activated")}</span>
          <strong>{readiness.activated}</strong>
        </div>
        <div>
          <span>{t("Waiting for an accepted invitation")}</span>
          <strong>{readiness.invitable}</strong>
        </div>
        <div>
          <span>{t("Cannot be invited")}</span>
          <strong>{readiness.blocked.length}</strong>
        </div>
      </div>
      {!googleSignIn && (
        <p className="invitation-readiness-note">
          {t(
            "Invitation links work only with Google sign-in. With another sign-in provider, only activated accounts could sign in.",
          )}
        </p>
      )}
      {readiness.blocked.length > 0 && (
        <>
          <p className="invitation-readiness-note">
            {t(
              "These accounts would lose access: fix their data, then send an invitation.",
            )}
          </p>
          <ul className="invitation-readiness-list">
            {readiness.blocked.map((item) => (
              <li key={item.userId}>
                <div>
                  <strong>{item.employeeName ?? item.email}</strong>
                  <small>
                    {item.employeeName ? `${item.email} · ` : ""}
                    {t(roleLabel(item.role))}
                  </small>
                </div>
                <span>{t(reasonLabels[item.reason] ?? item.reason)}</span>
                {item.employeeId !== null && (
                  <Link href={`/employees/${item.employeeId}`}>
                    {t("Open profile")}
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </article>
  );
}

function roleLabel(role: string) {
  if (role === "hr_admin") return "HR administrator";
  if (role === "manager") return "Manager";
  if (role === "employee") return "Employee";
  return role;
}
