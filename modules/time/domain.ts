import { addCalendarDays } from "@/modules/people/dates";
import {
  dateKeyInTimeZone,
  formatTimeInZone,
  zonedDateTimeToUtc,
} from "@/modules/shared/date";

export type TimeInterval = {
  start: Date;
  end: Date;
};

export function parseTimeInterval(
  startValue: string,
  endValue: string,
  maximumHours = 24,
): TimeInterval | null {
  const start = new Date(startValue);
  const end = new Date(endValue);
  const duration = end.getTime() - start.getTime();
  if (
    Number.isNaN(start.getTime()) ||
    Number.isNaN(end.getTime()) ||
    duration <= 0 ||
    duration > maximumHours * 60 * 60 * 1000
  ) {
    return null;
  }
  return { start, end };
}

export function intervalsOverlap(left: TimeInterval, right: TimeInterval) {
  return left.start < right.end && right.start < left.end;
}

/** Return true when an open or closed UTC interval intersects a reporting range. */
export function intervalIntersectsRange(
  startValue: string,
  endValue: string | null,
  range: { utcStart: string; utcEnd: string },
) {
  const start = new Date(startValue).getTime();
  const end = endValue
    ? new Date(endValue).getTime()
    : Number.POSITIVE_INFINITY;
  const rangeStart = new Date(range.utcStart).getTime();
  const rangeEnd = new Date(range.utcEnd).getTime();
  return (
    Number.isFinite(start) &&
    Number.isFinite(rangeStart) &&
    Number.isFinite(rangeEnd) &&
    start < rangeEnd &&
    end > rangeStart
  );
}

/** Duration of a closed interval clipped to a UTC reporting range. */
export function clippedDurationMinutes(
  startValue: string,
  endValue: string | null,
  range: { utcStart: string; utcEnd: string },
) {
  if (!endValue) return 0;
  const start = new Date(startValue).getTime();
  const end = new Date(endValue).getTime();
  const rangeStart = new Date(range.utcStart).getTime();
  const rangeEnd = new Date(range.utcEnd).getTime();
  if (![start, end, rangeStart, rangeEnd].every(Number.isFinite)) return 0;
  return Math.max(
    0,
    Math.round((Math.min(end, rangeEnd) - Math.max(start, rangeStart)) / 60000),
  );
}

/** Net worked minutes for a closed entry, excluding all recorded breaks. */
export function netDurationMinutes(
  entry: { id: number; clockIn: string; clockOut: string | null },
  breaks: { timeEntryId: number; startedAt: string; endedAt: string | null }[],
) {
  if (!entry.clockOut) return 0;
  const start = new Date(entry.clockIn).getTime();
  const end = new Date(entry.clockOut).getTime();
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start)
    return 0;
  const breakMinutes = breaks
    .filter((item) => item.timeEntryId === entry.id && item.endedAt)
    .reduce((total, item) => {
      const breakStart = Math.max(start, new Date(item.startedAt).getTime());
      const breakEnd = Math.min(end, new Date(item.endedAt!).getTime());
      return total + Math.max(0, Math.round((breakEnd - breakStart) / 60000));
    }, 0);
  return Math.max(0, Math.round((end - start) / 60000) - breakMinutes);
}

/** Net duration clipped to a reporting period in UTC. */
export function netDurationMinutesClipped(
  entry: { id: number; clockIn: string; clockOut: string | null },
  breaks: { timeEntryId: number; startedAt: string; endedAt: string | null }[],
  range: { utcStart: string; utcEnd: string },
) {
  if (!entry.clockOut) return 0;
  const grossMinutes = clippedDurationMinutes(
    entry.clockIn,
    entry.clockOut,
    range,
  );
  if (!grossMinutes) return 0;
  const rangeStart = new Date(range.utcStart).getTime();
  const rangeEnd = new Date(range.utcEnd).getTime();
  const start = Math.max(
    new Date(entry.clockIn).getTime(),
    new Date(range.utcStart).getTime(),
  );
  const end = Math.min(
    new Date(entry.clockOut).getTime(),
    new Date(range.utcEnd).getTime(),
  );
  const breakMinutes = breaks
    .filter((item) => item.timeEntryId === entry.id && item.endedAt)
    .reduce((total, item) => {
      const breakStart = Math.max(
        start,
        rangeStart,
        new Date(item.startedAt).getTime(),
      );
      const breakEnd = Math.min(
        end,
        rangeEnd,
        new Date(item.endedAt!).getTime(),
      );
      return total + Math.max(0, Math.round((breakEnd - breakStart) / 60000));
    }, 0);
  return Math.max(0, grossMinutes - breakMinutes);
}

export function monthFromTimestamp(value: string) {
  const match = /^(\d{4}-(?:0[1-9]|1[0-2]))/.exec(value);
  return match?.[1] ?? null;
}

export function classifyWorkday(input: {
  date: string;
  today: string;
  workedMinutes: number;
  expectedMinutes: number;
  scheduled: boolean;
  holiday: boolean;
  absenceAmount: number;
}) {
  if (input.holiday) return "holiday" as const;
  if (!input.scheduled) return "weekend" as const;
  const expected = Math.round(
    input.expectedMinutes * (1 - Math.min(1, Math.max(0, input.absenceAmount))),
  );
  if (expected === 0 && input.absenceAmount > 0) return "absence" as const;
  if (expected > 0 && input.workedMinutes >= expected)
    return "complete" as const;
  if (input.date < input.today && input.workedMinutes < expected)
    return "underworked" as const;
  return "open" as const;
}

/** Day of the clock-out (HH:MM times): the next day when the end is not
 * after the start, e.g. 22:00–02:00. */
export function clockOutDay(day: string, clockIn: string, clockOut: string) {
  return clockOut <= clockIn ? addCalendarDays(day, 1) : day;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * UTC times for an entry edited through HH:MM fields. Untouched fields keep
 * the entry's own timestamps, so editing a note never shortens an entry that
 * ran for days. A changed clock-out lands on the start day or the next one.
 */
export function editedEntryTimes(
  entry: { clockIn: string; clockOut: string },
  clockIn: string,
  clockOut: string,
  timeZone: string,
) {
  const sameIn = clockIn === formatTimeInZone(entry.clockIn, timeZone);
  const sameOut = clockOut === formatTimeInZone(entry.clockOut, timeZone);
  const ranForDays =
    Date.parse(entry.clockOut) - Date.parse(entry.clockIn) >= DAY_MS;
  const day = dateKeyInTimeZone(entry.clockIn, timeZone) ?? "";
  const start = sameIn
    ? entry.clockIn
    : zonedDateTimeToUtc(day, clockIn, timeZone)?.toISOString();
  const end =
    sameOut && (sameIn || ranForDays)
      ? entry.clockOut
      : zonedDateTimeToUtc(
          clockOutDay(day, clockIn, clockOut),
          clockOut,
          timeZone,
        )?.toISOString();
  if (!start || !end) throw new Error("Invalid date or time");
  return { clockIn: start, clockOut: end };
}

/** Like parseTimeInterval, but an entry already over 24 hours may keep its
 * times while its other fields are edited. */
export function parseEditedInterval(
  startValue: string,
  endValue: string,
  existing: { clockIn: string; clockOut: string },
) {
  const unchanged =
    Date.parse(startValue) === Date.parse(existing.clockIn) &&
    Date.parse(endValue) === Date.parse(existing.clockOut);
  return parseTimeInterval(startValue, endValue, unchanged ? Infinity : 24);
}

/**
 * Days autofill may fill: work days by schedule (ISO weekdays, 1 = Monday)
 * from `from` to `to` inclusive, without a holiday, approved leave or any
 * time entry. Dates are YYYY-MM-DD.
 */
export function autofillDays(input: {
  from: string;
  to: string;
  workDays: number[];
  holidays: string[];
  leaves: { startDate: string; endDate: string }[];
  filled: string[];
}) {
  const days: string[] = [];
  for (let day = input.from; day && day <= input.to;) {
    const weekday = new Date(`${day}T12:00:00Z`).getUTCDay() || 7;
    if (
      input.workDays.includes(weekday) &&
      !input.holidays.includes(day) &&
      !input.filled.includes(day) &&
      !input.leaves.some(
        (leave) => leave.startDate <= day && day <= leave.endDate,
      )
    )
      days.push(day);
    day = addCalendarDays(day, 1);
  }
  return days;
}

/** Every YYYY-MM-DD day from `from` to `to` inclusive; [] if either is null. */
export function entryDays(from: string | null, to: string | null) {
  const days: string[] = [];
  for (let day = from ?? ""; day && to && day <= to;) {
    days.push(day);
    day = addCalendarDays(day, 1);
  }
  return days;
}

/** "7 h 22 m" with translated units. */
export function formatMinutes(minutes: number, t: (key: string) => string) {
  return `${Math.floor(minutes / 60)} ${t("h")} ${minutes % 60} ${t("m")}`;
}
