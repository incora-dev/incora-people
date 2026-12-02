import {
  invitationEligibilityCode,
  normalizeInvitationEmail,
  type InvitationEligibilityCode,
} from "./domain.ts";

/**
 * Pre-flight check for INVITATION_ACCESS_REQUIRED. Once the flag is on, an
 * account signs in only after accepting an invitation, and an invitation is
 * sent only when exactly one account cleanly matches an employee profile.
 * This lists the accounts that can sign in today but cannot be invited, so
 * their data can be fixed before they lose access.
 */

export type ReadinessAccount = {
  id: number;
  email: string;
  role: string;
  enabled: boolean;
  employeeId: number | null;
  /** Status of the employee linked by employeeId; null when unlinked. */
  employeeStatus: string | null;
  protectedAdmin: boolean;
  accessActivatedAt: string | null;
};

export type ReadinessEmployee = {
  id: number;
  firstName: string;
  lastName: string;
  email: string;
  status: string;
};

export type InvitationReadinessBlocker = {
  userId: number;
  email: string;
  role: string;
  employeeId: number | null;
  employeeName: string | null;
  reason: InvitationEligibilityCode;
};

export type InvitationReadiness = {
  /** Accounts that can sign in today. */
  admitted: number;
  /** Activated already, or never need an invitation. */
  activated: number;
  /** Not activated, but an invitation can be sent to them. */
  invitable: number;
  /** Not activated and no invitation can be sent: they would lose access. */
  blocked: InvitationReadinessBlocker[];
};

const LOGIN_ROLES = ["super_admin", "hr_admin", "manager", "employee"];

export function assessInvitationReadiness(
  accounts: readonly ReadinessAccount[],
  employees: readonly ReadinessEmployee[],
): InvitationReadiness {
  const employeesById = new Map(employees.map((item) => [item.id, item]));
  const result: InvitationReadiness = {
    admitted: 0,
    activated: 0,
    invitable: 0,
    blocked: [],
  };

  for (const account of accounts) {
    // Same rule as admission (isLoginAccountEligible + a known role).
    if (
      !account.enabled ||
      account.employeeStatus === "inactive" ||
      !LOGIN_ROLES.includes(account.role)
    ) {
      continue;
    }
    result.admitted += 1;
    if (
      account.accessActivatedAt !== null ||
      account.role === "super_admin" ||
      account.protectedAdmin
    ) {
      result.activated += 1;
      continue;
    }

    const accountEmail = normalizeInvitationEmail(account.email);
    let employee: ReadinessEmployee | null = null;
    let reason: InvitationEligibilityCode | null = null;
    if (account.employeeId !== null) {
      employee = employeesById.get(account.employeeId) ?? null;
      if (!employee) reason = "employee_missing";
    } else {
      const matches = employees.filter(
        (item) => normalizeInvitationEmail(item.email) === accountEmail,
      );
      if (matches.length === 1) employee = matches[0];
      else reason = matches.length ? "identity_ambiguous" : "employee_missing";
    }

    if (employee) {
      const employeeEmail = normalizeInvitationEmail(employee.email);
      const target = employee;
      // The same candidate set the send command uses for this employee.
      const candidates = accounts
        .filter(
          (item) =>
            item.employeeId === target.id ||
            normalizeInvitationEmail(item.email) === employeeEmail,
        )
        .map((item) => ({
          id: item.id,
          email: item.email,
          role: item.role,
          enabled: item.enabled,
          employeeId: item.employeeId,
          protectedAdmin: item.protectedAdmin,
        }));
      reason = invitationEligibilityCode({
        employee: {
          id: target.id,
          firstName: target.firstName,
          email: target.email,
          status: target.status,
        },
        accounts: candidates,
      });
    }

    if (reason === null) {
      result.invitable += 1;
      continue;
    }
    result.blocked.push({
      userId: account.id,
      email: account.email,
      role: account.role,
      employeeId: employee?.id ?? null,
      employeeName: employee
        ? `${employee.firstName} ${employee.lastName}`.trim()
        : null,
      reason,
    });
  }

  result.blocked.sort((left, right) => left.email.localeCompare(right.email));
  return result;
}
