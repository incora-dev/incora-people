import { PageHeader } from "@/components/ui/PageHeader";
import type { Metadata } from "next";
import { ShieldAlert } from "lucide-react";
import { AdminSettings } from "@/components/AdminSettings";
import { canManageProjects, getAccessPolicy, getCurrentUser } from "@/lib/auth";
import {
  getAdminSettingsData,
  getAuditEvents,
  getEmployeeDirectory,
} from "@/lib/data";
import {
  canGrantAnnouncementManagers,
  getAnnouncementManagerGrants,
} from "@/modules/announcements/managers";
import { canViewNotInvitedEmployees } from "@/modules/people/directory";
import {
  getAuthProvider,
  getIdentityConfiguration,
  isInvitationAccessRequired,
} from "@/lib/runtime-config";
import { getInvitationReadiness } from "@/modules/invitations/queries";
import { getServerI18n } from "@/lib/i18n-server";

export const metadata: Metadata = { title: "Admin settings" };
export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const { t } = await getServerI18n();
  const user = await getCurrentUser();
  const access = await getAccessPolicy(user);
  if (!access.manageSettings) {
    return (
      <section className="panel forbidden-panel p-5">
        <PageHeader
          className="mb-0!"
          icon={ShieldAlert}
          title={t("Admin access required")}
          description={t("Your access group cannot change workspace policies.")}
        />
      </section>
    );
  }
  // The readiness check lists accounts across the company: Super Admin only.
  const grantManagers = canGrantAnnouncementManagers(user.role);
  const [
    data,
    auditEvents,
    invitationReadiness,
    manageProjects,
    managerGrants,
    directory,
  ] = await Promise.all([
    getAdminSettingsData(),
    access.viewAudit ? getAuditEvents() : Promise.resolve([]),
    user.role === "super_admin"
      ? getInvitationReadiness()
      : Promise.resolve(null),
    canManageProjects(user),
    grantManagers ? getAnnouncementManagerGrants() : Promise.resolve([]),
    grantManagers
      ? getEmployeeDirectory({
          includeInactive: false,
          includeNotInvited: canViewNotInvitedEmployees(access),
        })
      : Promise.resolve([]),
  ]);
  return (
    <AdminSettings
      {...data}
      auditEvents={auditEvents}
      currentUserRole={user.role}
      canViewAudit={access.viewAudit}
      canManageProjects={manageProjects}
      announcementManagers={
        grantManagers
          ? {
              grants: managerGrants,
              people: directory.map((person) => ({
                id: person.id,
                firstName: person.firstName,
                lastName: person.lastName,
                jobTitle: person.jobTitle ?? "",
              })),
            }
          : undefined
      }
      identity={getIdentityConfiguration()}
      invitationReadiness={
        invitationReadiness && {
          readiness: invitationReadiness,
          enforced: isInvitationAccessRequired(),
          googleSignIn: getAuthProvider() === "google",
        }
      }
    />
  );
}
