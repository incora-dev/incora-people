import { calculateInitialAnnualAllowance } from "./domain.ts";

/**
 * Projected balance for one leave type. Allowances are granted once per
 * calendar year (no monthly accrual and no carry-over), so the current
 * period runs from today to Dec 31 and the next one is the following year.
 */

export type LeaveForecastRow = {
  id: string;
  date: string;
  kind: "available" | "carry_over" | "accrual" | "adjustment" | "planned_usage";
  /** Days added (+) or written off (−); null when nothing changes. */
  accrued: number | null;
  balance: number;
};

export type LeaveForecastPeriod = {
  startDate: string;
  endDate: string;
  /** Balance available (current) or expected (next) at the period start. */
  available: number;
  /** Days granted within the period; null when none are scheduled. */
  accrued: number | null;
  projected: number;
  /** Newest first, like the history table. */
  rows: LeaveForecastRow[];
};

export type LeaveForecast = {
  current: LeaveForecastPeriod;
  next: LeaveForecastPeriod;
};

type BalanceState = { allowance: number; adjustment: number; used: number };

export function buildLeaveForecast({
  today,
  currentBalance,
  nextBalance,
  defaultAllowance,
  employeeStartDate,
}: {
  /** YYYY-MM-DD in the employee's calendar. */
  today: string;
  currentBalance: BalanceState | null;
  /** Already-created balance for next year, if any. */
  nextBalance: BalanceState | null;
  defaultAllowance: number;
  employeeStartDate: string;
}): LeaveForecast {
  const year = Number(today.slice(0, 4));
  const nextYear = year + 1;
  const available = round(
    currentBalance
      ? currentBalance.allowance +
          currentBalance.adjustment -
          currentBalance.used
      : 0,
  );

  const nextStart = `${nextYear}-01-01`;
  const allowance = round(
    nextBalance?.allowance ??
      calculateInitialAnnualAllowance(
        defaultAllowance,
        employeeStartDate,
        nextYear,
      ),
  );
  const accrualDate =
    employeeStartDate > nextStart &&
    employeeStartDate.startsWith(`${nextYear}-`)
      ? employeeStartDate
      : nextStart;
  const nextRows: LeaveForecastRow[] = [];
  // Unused (or overdrawn) days of this year do not carry over: the balance
  // is reset to zero at the start of the next period, then accrued.
  if (available !== 0) {
    nextRows.push({
      id: "carry_over",
      date: nextStart,
      kind: "carry_over",
      accrued: -available,
      balance: 0,
    });
  }
  let running = allowance;
  nextRows.push({
    id: "accrual",
    date: accrualDate,
    kind: "accrual",
    accrued: allowance === 0 ? null : allowance,
    balance: running,
  });
  if (nextBalance?.adjustment) {
    running = round(running + nextBalance.adjustment);
    nextRows.push({
      id: "adjustment",
      date: accrualDate,
      kind: "adjustment",
      accrued: nextBalance.adjustment,
      balance: running,
    });
  }
  if (nextBalance?.used) {
    running = round(running - nextBalance.used);
    nextRows.push({
      id: "planned_usage",
      date: accrualDate,
      kind: "planned_usage",
      accrued: -nextBalance.used,
      balance: running,
    });
  }

  return {
    current: {
      startDate: today,
      endDate: `${year}-12-31`,
      available,
      accrued: null,
      projected: available,
      rows: [
        {
          id: "available",
          date: today,
          kind: "available",
          accrued: null,
          balance: available,
        },
      ],
    },
    next: {
      startDate: nextStart,
      endDate: `${nextYear}-12-31`,
      available: 0,
      accrued: allowance === 0 ? null : allowance,
      projected: running,
      rows: nextRows.reverse(),
    },
  };
}

function round(value: number) {
  return Math.round(value * 100) / 100;
}
