import { and, eq, gt, gte, isNull, lt, lte, or } from "drizzle-orm";
import { getD1, getDb } from "@/db";
import {
  companyHolidays,
  employees,
  leaveRequests,
  timeEntries,
  timeProjects,
  workSchedules,
} from "@/db/schema";
import {
  getAccessPolicy,
  hasOrganizationScope,
  type CurrentUser,
} from "@/lib/auth";
import {
  dateKeyInTimeZone,
  getDateContext,
  getMonthDateRange,
  isValidTimeZone,
  zonedDateTimeToUtc,
} from "@/modules/shared/date";
import type { AutofillTimesheetInput } from "@/modules/time/contracts";
import { autofillDays, entryDays } from "@/modules/time/domain";
import { addCalendarDays } from "@/modules/people/dates";
import { isTimesheetLocked } from "@/modules/time/periods";
import {
  getAssignedActiveProjects,
  isAssignedActiveProject,
} from "@/modules/time/projects";

export class AutofillError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

/** Own timesheet, or a time approver's direct report (any, with org scope). */
async function assertMayAutofill(user: CurrentUser, employeeId: number) {
  if (user.employeeId === employeeId) return;
  const access = await getAccessPolicy(user);
  if (!access.approveTime)
    throw new AutofillError("Time approval access required.", 403);
  const [employee] = await getDb()
    .select({ managerId: employees.managerId, status: employees.status })
    .from(employees)
    .where(eq(employees.id, employeeId))
    .limit(1);
  if (!employee) throw new AutofillError("Employee not found.", 404);
  // Nobody fills timesheets of people who have left.
  if (employee.status === "inactive")
    throw new AutofillError("Employee not found.", 404);
  if (hasOrganizationScope(user)) return;
  if (employee.managerId !== user.employeeId)
    throw new AutofillError("Managers may autofill direct reports only.", 403);
}

/**
 * Adds one entry of `minutes` to every empty work day of the month up to
 * today: holidays, approved leave and days with any entry stay as they are.
 * Entries start at the schedule's start time.
 */
export async function autofillTimesheet(
  user: CurrentUser,
  input: AutofillTimesheetInput,
) {
  const employeeId = input.employeeId ?? user.employeeId;
  if (!employeeId)
    throw new AutofillError("Your account is not linked to an employee.", 403);
  await assertMayAutofill(user, employeeId);

  const db = getDb();
  const [schedule] = await db
    .select()
    .from(workSchedules)
    .where(eq(workSchedules.employeeId, employeeId))
    .limit(1);
  if (!schedule)
    throw new AutofillError("Set a work schedule before autofilling.", 400);
  const timeZone = schedule.timezone.trim();
  if (!isValidTimeZone(timeZone))
    throw new AutofillError("The work schedule has an invalid timezone.", 400);
  const range = getMonthDateRange(input.month, timeZone);
  if (!range) throw new AutofillError("Invalid timesheet month.", 400);
  if (await isTimesheetLocked(employeeId, input.month))
    throw new AutofillError("This timesheet period is locked.", 409);
  if (
    input.projectId &&
    !(await isAssignedActiveProject(employeeId, input.projectId))
  )
    throw new AutofillError("Selected project is not available.", 400);
  const [projectDates] = input.projectId
    ? await db
        .select({
          startDate: timeProjects.startDate,
          endDate: timeProjects.endDate,
        })
        .from(timeProjects)
        .where(eq(timeProjects.id, input.projectId))
        .limit(1)
    : [];

  const now = new Date();
  const today = getDateContext(now, timeZone).today;
  // Today only once its workday has started, so a filled entry never sits
  // ahead of a timer the employee is about to start.
  const todayStart = zonedDateTimeToUtc(today, schedule.startTime, timeZone);
  const lastDay =
    todayStart && todayStart > now ? addCalendarDays(today, -1) : today;
  const to = range.monthEnd < lastDay ? range.monthEnd : lastDay;
  const [entries, holidays, leaves] = await Promise.all([
    db
      .select({ clockIn: timeEntries.clockIn, clockOut: timeEntries.clockOut })
      .from(timeEntries)
      // Also entries from the previous month and running timers that reach
      // into this one: every day an entry touches counts as filled.
      .where(
        and(
          eq(timeEntries.employeeId, employeeId),
          lt(timeEntries.clockIn, range.utcEnd),
          or(
            isNull(timeEntries.clockOut),
            gt(timeEntries.clockOut, range.utcStart),
          ),
        ),
      ),
    db
      .select({ date: companyHolidays.date })
      .from(companyHolidays)
      .where(
        and(
          gte(companyHolidays.date, range.monthStart),
          lte(companyHolidays.date, range.monthEnd),
        ),
      ),
    db
      .select({
        startDate: leaveRequests.startDate,
        endDate: leaveRequests.endDate,
      })
      .from(leaveRequests)
      .where(
        and(
          eq(leaveRequests.employeeId, employeeId),
          eq(leaveRequests.status, "approved"),
          lte(leaveRequests.startDate, range.monthEnd),
          gte(leaveRequests.endDate, range.monthStart),
        ),
      ),
  ]);
  const days = autofillDays({
    from: range.monthStart,
    to,
    workDays: schedule.workDays.split(",").map(Number),
    holidays: holidays.map((holiday) => holiday.date),
    leaves,
    filled: entries.flatMap((entry) =>
      entryDays(
        dateKeyInTimeZone(entry.clockIn, timeZone),
        dateKeyInTimeZone(entry.clockOut ?? now.toISOString(), timeZone),
      ),
    ),
  }).filter(
    // With a project, only the days it runs.
    (day) =>
      (!projectDates?.startDate || day >= projectDates.startDate) &&
      (!projectDates?.endDate || day <= projectDates.endDate),
  );
  if (!days.length) return { created: 0 };

  const d1 = getD1();
  const statements = days.map((day) => {
    const start = zonedDateTimeToUtc(day, schedule.startTime, timeZone);
    if (!start)
      throw new AutofillError("The work schedule has an invalid start.", 400);
    // Never past midnight: the next day may already have its own entry.
    const midnight = zonedDateTimeToUtc(
      addCalendarDays(day, 1),
      "00:00",
      timeZone,
    );
    const end = new Date(
      Math.min(
        start.getTime() + input.minutes * 60000,
        midnight?.getTime() ?? Infinity,
      ),
    );
    return d1
      .prepare(
        `INSERT INTO time_entries
           (employee_id, clock_in, clock_out, source, note, project_id)
         SELECT ?, ?, ?, 'autofill', ?, ?
         WHERE NOT EXISTS (
           SELECT 1 FROM timesheet_periods
           WHERE employee_id=? AND month=?
             AND status IN ('locking', 'locked', 'approved')
         )
         RETURNING id`,
      )
      .bind(
        employeeId,
        start.toISOString(),
        end.toISOString(),
        input.note,
        input.projectId ?? null,
        employeeId,
        input.month,
      );
  });
  let results: D1Result[];
  try {
    results = await d1.batch(statements);
  } catch {
    // The overlap guard rejects the batch when an entry appeared meanwhile.
    throw new AutofillError(
      "Time entries changed meanwhile. Refresh and try again.",
      409,
    );
  }
  // A lock taken meanwhile makes every insert a no-op.
  const created = results.filter((result) => result.results?.length).length;
  if (created) {
    await d1
      .prepare(
        `INSERT INTO audit_events
           (actor_email, impersonator_email, action, entity_type, entity_id, details)
         VALUES (?, ?, 'time.autofill', 'employee', ?, ?)`,
      )
      .bind(
        user.email,
        user.previewActorEmail ?? null,
        String(employeeId),
        `Autofilled ${created} day(s) in ${input.month}`,
      )
      .run();
  }
  return { created };
}

/** Projects the autofill dialog offers for this employee. */
export async function getAutofillProjects(
  user: CurrentUser,
  employeeId: number,
) {
  await assertMayAutofill(user, employeeId);
  return getAssignedActiveProjects(employeeId);
}
