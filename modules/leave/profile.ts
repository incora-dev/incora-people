import { and, desc, eq, inArray } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import { getDb } from "@/db";
import {
  auditEvents,
  employees,
  leaveBalanceAdjustments,
  leaveBalances,
  leaveLedger,
  leaveRequests,
  leaveTypes,
} from "@/db/schema";
import {
  buildLeaveForecast,
  type LeaveForecast,
} from "@/modules/leave/forecast";
import {
  buildLeaveHistory,
  parseBalanceAuditDetails,
  type LeaveHistory,
} from "@/modules/leave/history";

/** Leave types shown as balance cards in the profile, in display order. */
export const PROFILE_LEAVE_TYPE_CODES = ["vacation", "sick", "unpaid"] as const;
export type ProfileLeaveTypeCode = (typeof PROFILE_LEAVE_TYPE_CODES)[number];

export type ProfileLeaveType = {
  id: number;
  code: string;
  name: string;
  color: string;
  defaultAllowance: number;
};

export type ProfileLeaveBalance = {
  id: number;
  leaveTypeId: number;
  code: string;
  name: string;
  year: number;
  allowance: number;
  used: number;
  adjustment: number;
};

export type ProfileLeaveRequest = {
  id: number;
  leaveTypeId: number;
  typeCode: string;
  typeName: string;
  startDate: string;
  endDate: string;
  days: number;
  status: string;
  /** Display name of whoever approved, rejected or withdrew it. */
  reviewerName: string | null;
  reviewedAt: string | null;
  createdAt: string;
  /** Never changed a balance, so it can be deleted outright. */
  deletable: boolean;
};

export type EmployeeLeaveProfile = {
  currentYear: number;
  today: string;
  types: ProfileLeaveType[];
  balances: ProfileLeaveBalance[];
  requests: ProfileLeaveRequest[];
  /** Keyed by `${year}:${leaveTypeId}`. */
  history: Record<string, LeaveHistory>;
  years: number[];
  /** Projected balance per leave type id (types that keep a balance). */
  forecasts: Record<number, LeaveForecast>;
};

/**
 * Everything the profile's Leave tab shows for one employee. The caller
 * must already have checked that the viewer may see this employee's leave.
 */
export async function getEmployeeLeaveProfile(
  employeeId: number,
  today: string,
): Promise<EmployeeLeaveProfile> {
  const currentYear = Number(today.slice(0, 4));
  const db = getDb();
  const reviewer = alias(employees, "reviewer");
  const [employee] = await db
    .select({ startDate: employees.startDate })
    .from(employees)
    .where(eq(employees.id, employeeId))
    .limit(1);
  const [types, balanceRows, requestRows, ledgerRows, adjustmentRows] =
    await Promise.all([
      db
        .select({
          id: leaveTypes.id,
          code: leaveTypes.code,
          name: leaveTypes.name,
          color: leaveTypes.color,
          defaultAllowance: leaveTypes.defaultAllowance,
        })
        .from(leaveTypes)
        .orderBy(leaveTypes.id),
      db
        .select({
          id: leaveBalances.id,
          leaveTypeId: leaveBalances.leaveTypeId,
          code: leaveTypes.code,
          name: leaveTypes.name,
          year: leaveBalances.year,
          allowance: leaveBalances.allowance,
          used: leaveBalances.used,
          adjustment: leaveBalances.adjustment,
          updatedAt: leaveBalances.updatedAt,
        })
        .from(leaveBalances)
        .innerJoin(leaveTypes, eq(leaveBalances.leaveTypeId, leaveTypes.id))
        .where(eq(leaveBalances.employeeId, employeeId)),
      db
        .select({
          id: leaveRequests.id,
          leaveTypeId: leaveRequests.leaveTypeId,
          typeCode: leaveTypes.code,
          typeName: leaveTypes.name,
          startDate: leaveRequests.startDate,
          endDate: leaveRequests.endDate,
          days: leaveRequests.days,
          status: leaveRequests.status,
          reviewerFirstName: reviewer.firstName,
          reviewerLastName: reviewer.lastName,
          reviewedAt: leaveRequests.reviewedAt,
          createdAt: leaveRequests.createdAt,
        })
        .from(leaveRequests)
        .innerJoin(leaveTypes, eq(leaveRequests.leaveTypeId, leaveTypes.id))
        .leftJoin(reviewer, eq(reviewer.email, leaveRequests.reviewerEmail))
        .where(eq(leaveRequests.employeeId, employeeId))
        .orderBy(desc(leaveRequests.startDate), desc(leaveRequests.id)),
      db
        .select({
          id: leaveLedger.id,
          leaveTypeId: leaveLedger.leaveTypeId,
          year: leaveLedger.year,
          delta: leaveLedger.delta,
          eventType: leaveLedger.eventType,
          createdAt: leaveLedger.createdAt,
          sourceRequestId: leaveLedger.sourceRequestId,
        })
        .from(leaveLedger)
        .where(eq(leaveLedger.employeeId, employeeId)),
      db
        .select({
          id: leaveBalanceAdjustments.id,
          leaveTypeId: leaveBalanceAdjustments.leaveTypeId,
          year: leaveBalanceAdjustments.year,
          amount: leaveBalanceAdjustments.amount,
          effectiveDate: leaveBalanceAdjustments.effectiveDate,
          comment: leaveBalanceAdjustments.comment,
          attachmentFileId: leaveBalanceAdjustments.attachmentFileId,
          createdAt: leaveBalanceAdjustments.createdAt,
        })
        .from(leaveBalanceAdjustments)
        .where(eq(leaveBalanceAdjustments.employeeId, employeeId)),
    ]);
  const balanceIds = balanceRows.map((balance) => String(balance.id));
  const auditRows = balanceIds.length
    ? await db
        .select({
          id: auditEvents.id,
          entityId: auditEvents.entityId,
          details: auditEvents.details,
          createdAt: auditEvents.createdAt,
        })
        .from(auditEvents)
        .where(
          and(
            eq(auditEvents.entityType, "leave_balance"),
            eq(auditEvents.action, "settings.leave_balance_updated"),
            inArray(auditEvents.entityId, balanceIds),
          ),
        )
    : [];

  const ledgerRequestIds = new Set(
    ledgerRows.map((entry) => entry.sourceRequestId),
  );
  const requests: ProfileLeaveRequest[] = requestRows.map((row) => ({
    id: row.id,
    leaveTypeId: row.leaveTypeId,
    typeCode: row.typeCode,
    typeName: row.typeName,
    startDate: row.startDate,
    endDate: row.endDate,
    days: row.days,
    status: row.status,
    reviewerName: row.reviewerFirstName
      ? `${row.reviewerFirstName} ${row.reviewerLastName ?? ""}`.trim()
      : null,
    reviewedAt: row.reviewedAt,
    createdAt: row.createdAt,
    deletable: row.status !== "approved" && !ledgerRequestIds.has(row.id),
  }));

  const years = [
    ...new Set([
      currentYear,
      ...balanceRows.map((balance) => balance.year),
      ...requests.map((request) => Number(request.startDate.slice(0, 4))),
    ]),
  ]
    .filter((year) => Number.isInteger(year) && year > 1900)
    .sort((a, b) => a - b);

  const history: Record<string, LeaveHistory> = {};
  for (const year of years) {
    for (const type of types) {
      const balance = balanceRows.find(
        (item) => item.year === year && item.leaveTypeId === type.id,
      );
      const startDate = employee?.startDate ?? "";
      history[`${year}:${type.id}`] = buildLeaveHistory({
        year,
        tracksBalance: type.code !== "unpaid",
        balance: balance ?? null,
        accrualDate: startDate.startsWith(`${year}-`)
          ? startDate
          : `${year}-01-01`,
        ledger: ledgerRows.filter(
          (entry) => entry.year === year && entry.leaveTypeId === type.id,
        ),
        audits: balance
          ? auditRows.flatMap((audit) => {
              if (audit.entityId !== String(balance.id)) return [];
              const state = parseBalanceAuditDetails(audit.details);
              return state
                ? [{ id: audit.id, createdAt: audit.createdAt, ...state }]
                : [];
            })
          : [],
        adjustments: adjustmentRows.filter(
          (item) => item.year === year && item.leaveTypeId === type.id,
        ),
        requests: requests.filter(
          (request) =>
            request.leaveTypeId === type.id &&
            request.startDate.startsWith(`${year}-`),
        ),
      });
    }
  }

  const forecasts: Record<number, LeaveForecast> = {};
  for (const type of types) {
    if (type.code === "unpaid") continue;
    const balanceFor = (year: number) =>
      balanceRows.find(
        (item) => item.year === year && item.leaveTypeId === type.id,
      ) ?? null;
    forecasts[type.id] = buildLeaveForecast({
      today,
      currentBalance: balanceFor(currentYear),
      nextBalance: balanceFor(currentYear + 1),
      defaultAllowance: type.defaultAllowance,
      employeeStartDate: employee?.startDate || `${currentYear}-01-01`,
    });
  }

  return {
    currentYear,
    today,
    forecasts,
    types,
    balances: balanceRows.map((balance) => ({
      id: balance.id,
      leaveTypeId: balance.leaveTypeId,
      code: balance.code,
      name: balance.name,
      year: balance.year,
      allowance: balance.allowance,
      used: balance.used,
      adjustment: balance.adjustment,
    })),
    requests,
    history,
    years,
  };
}
