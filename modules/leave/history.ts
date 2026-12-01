/**
 * Builds the per-type, per-year balance history shown in an employee's
 * profile from the sources that actually move a balance: the yearly
 * allowance, manual allowance/adjustment edits (audit trail), and the leave
 * ledger (approved requests, withdrawn approvals, opening usage and
 * reconciliations). Pure so it can be unit tested without a database.
 */

export type LeaveHistoryKind =
  | "accrual"
  | "accrual_change"
  | "adjustment"
  | "usage"
  | "return"
  | "opening_usage"
  | "reconciliation";

export type LeaveHistoryRow = {
  id: string;
  /** YYYY-MM-DD the operation affected the balance. */
  date: string;
  kind: LeaveHistoryKind;
  /** Leave period of the request behind the operation, when there is one. */
  period: { startDate: string; endDate: string } | null;
  /** Days written off, as a negative number (0 when none). */
  used: number;
  /** Days added, as a positive number (0 when none). */
  accrued: number;
  /** Balance right after this operation; null for types without a balance. */
  balanceAfter: number | null;
  /** Comment of a manual adjustment. */
  note?: string;
  /** Private file attached to a manual adjustment. */
  attachmentFileId?: string | null;
};

export type LeaveHistory = {
  rows: LeaveHistoryRow[];
  /** Net days used in the year (usage minus returned days). */
  totalUsed: number;
  /** Net days added or removed by manual adjustments. */
  totalAdjustments: number;
};

export type LeaveLedgerEntry = {
  id: number;
  /** Positive values consume the balance, negative values return days. */
  delta: number;
  eventType: string;
  createdAt: string;
  sourceRequestId: number | null;
};

export type LeaveBalanceAudit = {
  id: number;
  createdAt: string;
  allowance: number;
  adjustment: number;
};

export type LeaveManualAdjustment = {
  id: number;
  createdAt: string;
  effectiveDate: string;
  amount: number;
  comment: string;
  attachmentFileId: string | null;
};

export type LeaveHistoryRequest = {
  id: number;
  startDate: string;
  endDate: string;
  days: number;
  status: string;
  reviewedAt: string | null;
  createdAt: string;
};

const BALANCE_AUDIT_PATTERN =
  /allowance\s+(-?\d+(?:\.\d+)?),\s*adjustment\s+(-?\d+(?:\.\d+)?)/i;

/** Reads "Allowance 20, adjustment -1.5" from a balance audit event. */
export function parseBalanceAuditDetails(details: string) {
  const match = BALANCE_AUDIT_PATTERN.exec(details);
  if (!match) return null;
  const allowance = Number(match[1]);
  const adjustment = Number(match[2]);
  if (!Number.isFinite(allowance) || !Number.isFinite(adjustment)) return null;
  return { allowance, adjustment };
}

export function buildLeaveHistory({
  year,
  tracksBalance,
  balance,
  accrualDate,
  ledger,
  audits,
  adjustments = [],
  requests,
}: {
  year: number;
  /** false for unpaid leave: only approved usage is listed. */
  tracksBalance: boolean;
  balance: {
    allowance: number;
    adjustment: number;
    updatedAt: string;
  } | null;
  /** When the yearly allowance was granted (Jan 1 or the start date). */
  accrualDate: string;
  ledger: LeaveLedgerEntry[];
  audits: LeaveBalanceAudit[];
  /** Manual adjustments recorded one by one (added to balance.adjustment). */
  adjustments?: LeaveManualAdjustment[];
  /** Requests of this type and year, used for periods and unpaid usage. */
  requests: LeaveHistoryRequest[];
}): LeaveHistory {
  const requestById = new Map(requests.map((item) => [item.id, item]));
  type Event = Omit<LeaveHistoryRow, "balanceAfter"> & {
    order: number;
  };
  const events: Event[] = [];

  if (!tracksBalance) {
    for (const request of requests) {
      if (request.status !== "approved") continue;
      events.push({
        id: `request-${request.id}`,
        date: request.startDate,
        kind: "usage",
        period: { startDate: request.startDate, endDate: request.endDate },
        used: -request.days,
        accrued: 0,
        order: 3,
      });
    }
    const rows = sortRows(events).map(stripOrder);
    return {
      rows: rows.map((row) => ({ ...row, balanceAfter: null })).reverse(),
      totalUsed: round(rows.reduce((sum, row) => sum - row.used, 0)),
      totalAdjustments: 0,
    };
  }

  if (balance) {
    const sortedAudits = [...audits].sort(
      (a, b) => a.createdAt.localeCompare(b.createdAt) || a.id - b.id,
    );
    // The first recorded state is the earliest allowance we can prove.
    let allowance = sortedAudits[0]?.allowance ?? balance.allowance;
    let adjustment = 0;
    if (allowance !== 0) {
      events.push({
        id: `accrual-${year}`,
        date: accrualDate,
        kind: "accrual",
        period: null,
        used: 0,
        accrued: allowance,
        order: 0,
      });
    }
    const applyState = (
      next: { allowance: number; adjustment: number },
      date: string,
      key: string,
    ) => {
      const allowanceDelta = round(next.allowance - allowance);
      const adjustmentDelta = round(next.adjustment - adjustment);
      if (allowanceDelta !== 0) {
        events.push(
          signedEvent(
            `${key}-allowance`,
            date,
            "accrual_change",
            allowanceDelta,
          ),
        );
      }
      if (adjustmentDelta !== 0) {
        events.push(
          signedEvent(`${key}-adjustment`, date, "adjustment", adjustmentDelta),
        );
      }
      allowance = next.allowance;
      adjustment = next.adjustment;
    };
    // Settings edits set the totals; recorded adjustments add to them.
    // Replay both in the order they happened.
    const changes = [
      ...sortedAudits.map((audit) => ({
        at: audit.createdAt,
        audit,
        manual: null,
      })),
      ...adjustments.map((manual) => ({
        at: manual.createdAt,
        audit: null,
        manual,
      })),
    ].sort((a, b) => a.at.localeCompare(b.at));
    for (const change of changes) {
      if (change.audit) {
        applyState(
          change.audit,
          toDate(change.audit.createdAt),
          `audit-${change.audit.id}`,
        );
        continue;
      }
      const manual = change.manual;
      if (!manual) continue;
      adjustment = round(adjustment + manual.amount);
      events.push({
        ...signedEvent(
          `manual-${manual.id}`,
          manual.effectiveDate,
          "adjustment",
          manual.amount,
        ),
        note: manual.comment || undefined,
        attachmentFileId: manual.attachmentFileId,
      });
    }
    // Changes made outside the audited paths still reach the balance.
    applyState(balance, toDate(balance.updatedAt), "current");
  }

  for (const entry of ledger) {
    const request =
      entry.sourceRequestId === null
        ? undefined
        : requestById.get(entry.sourceRequestId);
    const period = request
      ? { startDate: request.startDate, endDate: request.endDate }
      : null;
    const kind: LeaveHistoryKind =
      entry.eventType === "request_approved"
        ? "usage"
        : entry.eventType === "request_withdrawn"
          ? "return"
          : entry.eventType === "opening_usage"
            ? "opening_usage"
            : "reconciliation";
    // Usage counts from approval, or from the leave itself for rows that
    // were backfilled later; it never lands after its own withdrawal.
    const operationDate = toDate(entry.createdAt);
    const date =
      kind === "usage" && request && request.startDate < operationDate
        ? request.startDate
        : operationDate;
    events.push({
      id: `ledger-${entry.id}`,
      date,
      kind,
      period,
      used: entry.delta > 0 ? -entry.delta : 0,
      accrued: entry.delta < 0 ? -entry.delta : 0,
      order: kind === "opening_usage" ? 1 : 3,
    });
  }

  let running = 0;
  const rows = sortRows(events).map((event) => {
    running = round(running + event.accrued + event.used);
    return { ...stripOrder(event), balanceAfter: running };
  });
  const totalUsed = round(ledger.reduce((sum, entry) => sum + entry.delta, 0));
  const totalAdjustments = round(
    rows
      .filter((row) => row.kind === "adjustment")
      .reduce((sum, row) => sum + row.accrued + row.used, 0),
  );
  return { rows: rows.reverse(), totalUsed, totalAdjustments };
}

function signedEvent(
  id: string,
  date: string,
  kind: LeaveHistoryKind,
  delta: number,
) {
  return {
    id,
    date,
    kind,
    period: null,
    used: delta < 0 ? delta : 0,
    accrued: delta > 0 ? delta : 0,
    order: 2,
  };
}

function sortRows<T extends { date: string; order: number; id: string }>(
  rows: T[],
) {
  return [...rows].sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      a.order - b.order ||
      a.id.localeCompare(b.id, "en", { numeric: true }),
  );
}

function stripOrder<T extends { order: number }>(row: T): Omit<T, "order"> {
  const { order: _order, ...rest } = row;
  void _order;
  return rest;
}

function toDate(value: string) {
  return value.slice(0, 10);
}

function round(value: number) {
  return Math.round(value * 100) / 100;
}
