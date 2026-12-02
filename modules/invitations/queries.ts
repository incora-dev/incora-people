import { and, desc, eq, or, sql } from "drizzle-orm";
import { getD1, getDb } from "@/db";
import {
  employeeInvitationAttempts,
  employees,
  protectedAdminAccounts,
  users,
} from "@/db/schema";
import { getEmployeeInvitationConfig } from "@/lib/runtime-config";
import {
  getInvitationState,
  invitationEligibilityCode,
  invitationExpiresAt,
  isLegacyInvitationPayload,
  normalizeInvitationEmail,
  type InvitationAccount,
  type InvitationEmployee,
  type InvitationState,
} from "@/modules/invitations/domain";
import { employeeInvitationStateSql } from "@/modules/invitations/state-sql";
import { assessInvitationReadiness } from "@/modules/invitations/readiness";

export type EmployeeInvitationAttemptSummary = {
  id: string;
  status: "sending" | "sent" | "failed" | "uncertain";
  requestedAt: string;
  updatedAt: string;
  acceptedAt: string | null;
  failureCode: string | null;
  staleSending: boolean;
  retrySafe: boolean;
};

export type EmployeeInvitationSummary = {
  employeeExists: boolean;
  eligible: boolean;
  eligibilityCode: string | null;
  deliveryConfigured: boolean;
  loginActivity: "logged_in" | "not_logged_in" | "unknown";
  lastLoginAt: string | null;
  /** Separate from employment status and from the enabled access switch. */
  invitationState: InvitationState;
  accessActivatedAt: string | null;
  latestSentAt: string | null;
  expiresAt: string | null;
  redeemedAt: string | null;
  recentAttempts: EmployeeInvitationAttemptSummary[];
};

export async function loadEmployeeInvitationTarget(employeeId: number) {
  const db = getDb();
  const [employeeRow] = await db
    .select({
      id: employees.id,
      firstName: employees.firstName,
      email: employees.email,
      status: employees.status,
    })
    .from(employees)
    .where(eq(employees.id, employeeId))
    .limit(1);
  const employee = (employeeRow ?? null) as InvitationEmployee | null;
  if (!employee) {
    return {
      employee: null,
      accounts: [] as InvitationAccount[],
      accountLocale: "uk",
      accountCreatedAt: null as string | null,
      lastLoginAt: null as string | null,
      accountUserId: null as number | null,
      accessActivated: false,
      accessActivatedAt: null as string | null,
      eligibilityCode: "employee_missing" as const,
    };
  }

  const candidateAccounts = await db
    .select({
      id: users.id,
      email: users.email,
      role: users.role,
      enabled: users.enabled,
      employeeId: users.employeeId,
      protectedAdminId: protectedAdminAccounts.userId,
      locale: users.locale,
      accountCreatedAt: users.createdAt,
      lastLoginAt: users.lastLoginAt,
      accessActivatedAt: users.accessActivatedAt,
    })
    .from(users)
    .leftJoin(
      protectedAdminAccounts,
      eq(protectedAdminAccounts.userId, users.id),
    )
    .where(
      or(
        eq(users.employeeId, employee.id),
        sql`lower(trim(${users.email})) = ${normalizeInvitationEmail(employee.email)}`,
      ),
    );
  const accounts: InvitationAccount[] = candidateAccounts.map((account) => ({
    id: account.id,
    email: account.email,
    role: account.role,
    enabled: account.enabled,
    employeeId: account.employeeId,
    protectedAdmin: account.protectedAdminId !== null,
  }));
  const account = candidateAccounts.length === 1 ? candidateAccounts[0] : null;

  return {
    employee,
    accounts,
    accountLocale: account?.locale ?? "uk",
    accountCreatedAt: account?.accountCreatedAt ?? null,
    lastLoginAt: account?.lastLoginAt ?? null,
    accountUserId: account?.id ?? null,
    accessActivated: Boolean(
      account &&
      (account.accessActivatedAt ||
        account.role === "super_admin" ||
        account.protectedAdminId !== null),
    ),
    accessActivatedAt: account?.accessActivatedAt ?? null,
    eligibilityCode: invitationEligibilityCode({ employee, accounts }),
  };
}

/**
 * Invitation state for every employee, for people managers only. Kept out of
 * the shared directory query so client APIs never receive it.
 */
export async function getEmployeeInvitationStates() {
  const { results } = await getD1()
    .prepare(
      `SELECT employees.id AS id, ${employeeInvitationStateSql("employees.id")} AS state
         FROM employees`,
    )
    .all<{ id: number; state: InvitationState }>();
  return new Map(results.map((row) => [row.id, row.state]));
}

/** The newest invitation the provider accepted for this account. */
export async function loadLatestSentInvitation(accountUserId: number | null) {
  if (accountUserId === null) return null;
  const [row] = await getDb()
    .select({
      id: employeeInvitationAttempts.id,
      sentAt: employeeInvitationAttempts.acceptedAt,
      redeemedAt: employeeInvitationAttempts.redeemedAt,
      payloadJson: employeeInvitationAttempts.payloadJson,
    })
    .from(employeeInvitationAttempts)
    .where(
      and(
        eq(employeeInvitationAttempts.accountUserId, accountUserId),
        eq(employeeInvitationAttempts.status, "sent"),
      ),
    )
    .orderBy(
      desc(employeeInvitationAttempts.requestedAt),
      desc(employeeInvitationAttempts.id),
    )
    .limit(1);
  return row?.sentAt
    ? {
        id: row.id,
        sentAt: row.sentAt,
        redeemedAt: row.redeemedAt,
        legacy: isLegacyInvitationPayload(row.payloadJson),
      }
    : null;
}

export async function getEmployeeInvitationSummary(
  employeeId: number,
): Promise<EmployeeInvitationSummary> {
  const target = await loadEmployeeInvitationTarget(employeeId);
  const latestAttempts = target.employee
    ? await getDb()
        .select({
          id: employeeInvitationAttempts.id,
          status: employeeInvitationAttempts.status,
          requestedAt: employeeInvitationAttempts.requestedAt,
          updatedAt: employeeInvitationAttempts.updatedAt,
          acceptedAt: employeeInvitationAttempts.acceptedAt,
          failureCode: employeeInvitationAttempts.failureCode,
        })
        .from(employeeInvitationAttempts)
        .where(eq(employeeInvitationAttempts.employeeId, employeeId))
        .orderBy(
          desc(employeeInvitationAttempts.requestedAt),
          desc(employeeInvitationAttempts.id),
        )
        .limit(5)
    : [];
  const latestSent = target.employee
    ? await loadLatestSentInvitation(target.accountUserId)
    : null;
  const loginActivity = target.lastLoginAt
    ? "logged_in"
    : target.accountCreatedAt
      ? "not_logged_in"
      : "unknown";
  return {
    employeeExists: Boolean(target.employee),
    eligible: Boolean(target.employee && target.eligibilityCode === null),
    eligibilityCode: target.eligibilityCode,
    deliveryConfigured: getEmployeeInvitationConfig().enabled,
    loginActivity,
    lastLoginAt: target.lastLoginAt,
    invitationState: getInvitationState({
      latestSent,
      accessActivated: target.accessActivated,
    }),
    accessActivatedAt: target.accessActivatedAt,
    latestSentAt: latestSent?.sentAt ?? null,
    expiresAt:
      latestSent && !latestSent.legacy
        ? invitationExpiresAt(latestSent.sentAt)
        : null,
    redeemedAt: latestSent?.redeemedAt ?? null,
    recentAttempts: latestAttempts.map((attempt) => {
      const age = Date.now() - new Date(attempt.requestedAt).getTime();
      return {
        ...attempt,
        status: attempt.status as EmployeeInvitationAttemptSummary["status"],
        staleSending:
          attempt.status === "sending" &&
          Date.now() - new Date(attempt.updatedAt).getTime() >= 90_000,
        retrySafe:
          age >= 0 &&
          age < 23 * 60 * 60 * 1000 &&
          (attempt.status === "uncertain" ||
            (attempt.status === "sending" &&
              Date.now() - new Date(attempt.updatedAt).getTime() >= 90_000)),
      };
    }),
  };
}

/** Accounts that would lose access if INVITATION_ACCESS_REQUIRED were on. */
export async function getInvitationReadiness() {
  const db = getDb();
  const [accountRows, employeeRows] = await Promise.all([
    db
      .select({
        id: users.id,
        email: users.email,
        role: users.role,
        enabled: users.enabled,
        employeeId: users.employeeId,
        employeeStatus: employees.status,
        protectedAdminId: protectedAdminAccounts.userId,
        accessActivatedAt: users.accessActivatedAt,
      })
      .from(users)
      .leftJoin(employees, eq(users.employeeId, employees.id))
      .leftJoin(
        protectedAdminAccounts,
        eq(protectedAdminAccounts.userId, users.id),
      ),
    db
      .select({
        id: employees.id,
        firstName: employees.firstName,
        lastName: employees.lastName,
        email: employees.email,
        status: employees.status,
      })
      .from(employees),
  ]);
  return assessInvitationReadiness(
    accountRows.map(({ protectedAdminId, ...account }) => ({
      ...account,
      employeeStatus: account.employeeStatus ?? null,
      protectedAdmin: protectedAdminId !== null,
    })),
    employeeRows,
  );
}
