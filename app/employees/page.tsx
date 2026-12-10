import type { Metadata } from "next";
import { Users } from "lucide-react";
import {
  getEmployeeDirectory,
  getOrgUnits,
  getReferenceValues,
} from "@/lib/data";
import { EmployeeDirectory } from "@/components/EmployeeDirectory";
import {
  getAccessPolicy,
  getCurrentUser,
  hasOrganizationScope,
} from "@/lib/auth";
import { getServerI18n } from "@/lib/i18n-server";
import { PageHeader } from "@/components/ui/PageHeader";
import { getEmployeeDefaults } from "@/modules/settings/system";
import { getDateContext } from "@/modules/shared/date";
import {
  canViewInactiveEmployees,
  canViewNotInvitedEmployees,
  canViewStaffingDetails,
  withStaffingAccess,
} from "@/modules/people/directory";
import { getEmployeeInvitationStates } from "@/modules/invitations/queries";
import { buildPeopleFilterGroups } from "@/modules/people/filters";

export const metadata: Metadata = { title: "People" };

export default async function EmployeesPage({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string | string[] }>;
}) {
  const { t } = await getServerI18n();
  const user = await getCurrentUser();
  const access = await getAccessPolicy(user);
  const canViewInactive = canViewInactiveEmployees(user.role);
  const canViewNotInvited = canViewNotInvitedEmployees(access);
  const [employees, invitationStates] = await Promise.all([
    getEmployeeDirectory({
      includeInactive: canViewInactive,
      includeNotInvited: canViewNotInvited,
    }),
    // Invitation state is for people managers only.
    canViewNotInvited ? getEmployeeInvitationStates() : Promise.resolve(null),
  ]);
  const visibleEmployees = employees.map((employee) =>
    withStaffingAccess(employee, user.role),
  );
  const directoryEmployees = visibleEmployees.map((employee) => ({
    id: employee.id,
    firstName: employee.firstName,
    lastName: employee.lastName,
    email: employee.email,
    jobTitle: employee.jobTitle,
    employmentType: employee.employmentType,
    level: employee.level,
    department: employee.department,
    division: employee.division,
    team: employee.team,
    location: employee.location,
    managerName: employee.managerName,
    startDate: employee.startDate,
    workMode: employee.workMode,
    status: employee.status,
    probationEnd: employee.probationEnd,
    lifecycleStatus: employee.lifecycleStatus,
    invitationState: invitationStates?.get(employee.id) ?? null,
    managerId: employee.managerId,
    technologies: employee.technologies,
    lastWorkingDay: canViewInactive ? employee.lastWorkingDay : null,
    photoFileId: employee.photoFileId,
  }));
  const { today } = getDateContext();
  const [orgUnits, referenceValues, defaults] = access.managePeople
    ? await Promise.all([
        getOrgUnits(),
        getReferenceValues(),
        getEmployeeDefaults(),
      ])
    : [[], [], null];

  return (
    <>
      <PageHeader icon={Users} title={t("People")} />
      {user.role === "super_admin" &&
        (await searchParams).notice === "employee-deleted" && (
          <p className="settings-toast" role="status">
            {t("Employee permanently deleted.")}
          </p>
        )}
      <EmployeeDirectory
        employees={directoryEmployees}
        // Built here so a role never gets filters it may not use.
        filterGroups={buildPeopleFilterGroups(user.role, directoryEmployees)}
        canViewInactive={canViewInactive}
        showStaffing={canViewStaffingDetails(user.role)}
        showInvitationState={invitationStates !== null}
        canCreate={access.managePeople}
        canExport={hasOrganizationScope(user)}
        orgUnits={orgUnits}
        referenceValues={referenceValues}
        probationMonths={defaults?.probationMonths ?? 3}
        today={today}
      />
    </>
  );
}
