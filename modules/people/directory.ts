import { isImportedPlaceholderEmail } from "./imported-email";

type DirectoryEmployee = {
  id: number;
  firstName: string;
  lastName: string;
  email: string;
  jobTitle: string;
  startDate: string;
  status: string;
  lastWorkingDay?: string | null;
  lifecycleStatus: EmployeeLifecycleStage;
  invitationState?: EmployeeDirectoryInvitationState | null;
};

export type EmployeeDirectoryInvitationState =
  "not_sent" | "pending" | "expired" | "accepted";
export type EmployeeDirectoryInvitationFilter =
  "all" | EmployeeDirectoryInvitationState;

/** Employment status only; it never depends on the invitation state. */
export type EmployeeLifecycleStage =
  "working" | "probation" | "terminated" | "on_leave";

export type EmployeeDirectoryLifecycleFilter =
  "active" | "inactive" | "terminated" | "all";

/** Inactive employee records are visible in people discovery only to Super Admin. */
export function canViewInactiveEmployees(role: string) {
  return role === "super_admin";
}

export function getEmployeeLifecycleStage(
  status: string,
  probationEnd: string | null | undefined,
  today: string,
): DirectoryEmployee["lifecycleStatus"] {
  if (status === "inactive") return "terminated";
  if (status === "on_leave") return "on_leave";
  if (probationEnd && probationEnd >= today) return "probation";
  return "working";
}

/** Active means still employed, whether or not an invitation was sent. */
export function isActiveLifecycleStage(stage: EmployeeLifecycleStage) {
  return stage !== "terminated";
}

/**
 * The "Active" quick filter: still employed and accepted the invitation (or
 * never needs one). Without a loaded invitation state (people who cannot
 * manage invitations only see invited colleagues) employment decides.
 */
export function isActiveDirectoryEmployee(employee: {
  lifecycleStatus: EmployeeLifecycleStage;
  invitationState?: EmployeeDirectoryInvitationState | null;
}) {
  return (
    isActiveLifecycleStage(employee.lifecycleStatus) &&
    (employee.invitationState == null ||
      employee.invitationState === "accepted")
  );
}

/** The "Inactive" quick filter: still employed, invitation not accepted. */
export function isInactiveDirectoryEmployee(employee: {
  lifecycleStatus: EmployeeLifecycleStage;
  invitationState?: EmployeeDirectoryInvitationState | null;
}) {
  return (
    isActiveLifecycleStage(employee.lifecycleStatus) &&
    employee.invitationState != null &&
    employee.invitationState !== "accepted"
  );
}

/**
 * People who were added but not invited yet are visible only to those who
 * manage people (HR and Super Admin). Everyone else sees them only after the
 * invitation, except the person's own profile.
 */
export function canViewNotInvitedEmployees(access: { managePeople: boolean }) {
  return access.managePeople;
}

/** Staffing, probation and termination details are hidden from the Employee role only. */
export function canViewStaffingDetails(role: string) {
  return role !== "employee";
}

/** The Employee role opening someone else's profile. */
export function isColleagueView(
  viewer: { role: string; employeeId: number | null },
  employeeId: number,
) {
  return (
    !canViewStaffingDetails(viewer.role) && viewer.employeeId !== employeeId
  );
}

export function withStaffingAccess<
  T extends {
    level: string | null;
    team: string | null;
    technologies: string | null;
    probationEnd: string | null;
    lifecycleStatus: EmployeeLifecycleStage;
    lastWorkingDay: string | null;
    terminationType: string | null;
    terminationReasons: string | null;
    rehireEligible: boolean | null;
  },
>(employee: T, role: string): T {
  return canViewStaffingDetails(role)
    ? employee
    : {
        ...employee,
        level: null,
        team: null,
        technologies: null,
        probationEnd: null,
        lifecycleStatus:
          employee.lifecycleStatus === "probation"
            ? "working"
            : employee.lifecycleStatus,
        lastWorkingDay: null,
        terminationType: null,
        terminationReasons: null,
        rehireEligible: null,
      };
}

/** The only fields the client API returns in the colleague view. */
export function toColleagueProfile(employee: {
  id: number;
  firstName: string;
  lastName: string;
  email: string;
  workPhone: string | null;
  jobTitle: string;
  employmentType: string;
  level: string | null;
  department: string;
  division: string;
  location: string;
  managerId: number | null;
  managerName: string | null;
  startDate: string;
  status: string;
  photoFileId: string | null;
}) {
  return {
    id: employee.id,
    firstName: employee.firstName,
    lastName: employee.lastName,
    email: employee.email,
    workPhone: employee.workPhone,
    jobTitle: employee.jobTitle,
    employmentType: employee.employmentType,
    level: employee.level,
    department: employee.department,
    division: employee.division,
    location: employee.location,
    managerId: employee.managerId,
    managerName: employee.managerName,
    startDate: employee.startDate,
    status: employee.status,
    photoFileId: employee.photoFileId,
  };
}

export type EmployeeDirectorySort =
  "name-asc" | "name-desc" | "tenure-desc" | "tenure-asc";

export function filterEmployeeDirectoryItems<T extends DirectoryEmployee>(
  employees: T[],
  options: {
    query?: string;
    lifecycle?: EmployeeDirectoryLifecycleFilter;
    invitation?: EmployeeDirectoryInvitationFilter;
    locale: "uk" | "en";
  },
) {
  const query = options.query
    ?.trim()
    .toLocaleLowerCase(localeTag(options.locale));
  return employees.filter((employee) => {
    if (
      options.lifecycle === "active" &&
      !isActiveDirectoryEmployee(employee)
    ) {
      return false;
    }
    if (
      options.invitation &&
      options.invitation !== "all" &&
      employee.invitationState !== options.invitation
    ) {
      return false;
    }
    if (
      options.lifecycle === "inactive" &&
      !isInactiveDirectoryEmployee(employee)
    ) {
      return false;
    }
    if (
      options.lifecycle === "terminated" &&
      employee.lifecycleStatus !== "terminated"
    ) {
      return false;
    }
    if (!query) return true;
    const searchable = [
      employee.firstName,
      employee.lastName,
      isImportedPlaceholderEmail(employee.email) ? "" : employee.email,
      employee.jobTitle,
    ]
      .filter(Boolean)
      .join(" ")
      .toLocaleLowerCase(localeTag(options.locale));
    return searchable.includes(query);
  });
}

export function sortEmployeeDirectoryItems<T extends DirectoryEmployee>(
  employees: T[],
  sort: EmployeeDirectorySort,
  locale: "uk" | "en",
  today: string,
  calculateTenure: (
    employee: Pick<
      DirectoryEmployee,
      "startDate" | "status" | "lastWorkingDay"
    >,
    today: string,
  ) => number,
): T[] {
  const collator = new Intl.Collator(localeTag(locale), {
    sensitivity: "base",
    numeric: true,
  });
  return [...employees].sort((left, right) => {
    if (sort === "name-asc" || sort === "name-desc") {
      const comparison = collator.compare(
        displayName(left),
        displayName(right),
      );
      if (comparison !== 0)
        return sort === "name-asc" ? comparison : -comparison;
      return left.id - right.id;
    }

    const leftTenure = calculateTenure(left, today);
    const rightTenure = calculateTenure(right, today);
    const leftKnown = leftTenure >= 0;
    const rightKnown = rightTenure >= 0;
    if (leftKnown !== rightKnown) return leftKnown ? -1 : 1;
    if (leftKnown && rightKnown && leftTenure !== rightTenure) {
      return sort === "tenure-desc"
        ? rightTenure - leftTenure
        : leftTenure - rightTenure;
    }
    const nameComparison = collator.compare(
      displayName(left),
      displayName(right),
    );
    return nameComparison || left.id - right.id;
  });
}

function displayName(employee: DirectoryEmployee) {
  return `${employee.firstName} ${employee.lastName}`.trim();
}

function localeTag(locale: "uk" | "en") {
  return locale === "uk" ? "uk-UA" : "en-GB";
}
