/** The access-policy switches the leave rules depend on. */
export type LeaveAccess = {
  approveLeave: boolean;
  viewSensitiveData: boolean;
};

/**
 * Who may submit or withdraw a leave request for an employee: the employee
 * themself; HR administrators and Super Admins whose access policy lets
 * them see sensitive data; a direct manager whose policy lets them approve
 * leave. The role alone is not enough, so the configurable access policy and
 * the profile's Leave tab agree. Preview sessions are read-only.
 */
export function canCreateLeaveRequestFor(
  actor: {
    role: string;
    employeeId: number | null;
    isPreview?: boolean;
  },
  access: LeaveAccess,
  target: { id: number; managerId: number | null },
) {
  if (actor.isPreview) return false;
  if (actor.employeeId !== null && actor.employeeId === target.id) return true;
  if (actor.role === "super_admin" || actor.role === "hr_admin") {
    return access.viewSensitiveData;
  }
  return (
    actor.role === "manager" &&
    access.approveLeave &&
    actor.employeeId !== null &&
    target.managerId === actor.employeeId
  );
}

/**
 * Manual balance adjustments and deleting requests: HR administrators and
 * Super Admins with sensitive-data access, never in preview.
 */
export function canManageLeaveRecords(
  actor: { role: string; isPreview?: boolean },
  access: LeaveAccess,
) {
  return (
    !actor.isPreview &&
    (actor.role === "super_admin" || actor.role === "hr_admin") &&
    access.viewSensitiveData
  );
}
