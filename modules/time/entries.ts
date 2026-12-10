import { and, eq } from "drizzle-orm";
import { getD1, getDb } from "@/db";
import { timeCorrections, timeEntries } from "@/db/schema";
import type { CurrentUser } from "@/lib/auth";
import {
  getEmployeeMonthKeysForInterval,
  hasLockedTimesheetPeriods,
} from "@/modules/time/periods";

/**
 * Deletes the user's own finished entry with its breaks. Reviewed correction
 * requests stay in the history without the entry; a pending one blocks the
 * delete, so a manager never reviews a request for a missing entry.
 */
export async function deleteOwnTimeEntry(user: CurrentUser, id: number) {
  const employeeId = user.employeeId;
  if (!employeeId) return "not_found" as const;
  const db = getDb();
  const [entry] = await db
    .select({ clockIn: timeEntries.clockIn, clockOut: timeEntries.clockOut })
    .from(timeEntries)
    .where(and(eq(timeEntries.id, id), eq(timeEntries.employeeId, employeeId)))
    .limit(1);
  if (!entry) return "not_found" as const;
  if (!entry.clockOut) return "running" as const;
  const months = await getEmployeeMonthKeysForInterval(
    employeeId,
    entry.clockIn,
    entry.clockOut,
  );
  if (await hasLockedTimesheetPeriods(employeeId, months))
    return "locked" as const;
  const [pending] = await db
    .select({ id: timeCorrections.id })
    .from(timeCorrections)
    .where(
      and(
        eq(timeCorrections.timeEntryId, id),
        eq(timeCorrections.status, "pending"),
      ),
    )
    .limit(1);
  if (pending) return "pending_correction" as const;

  // Every statement repeats the checks above, so a lock, an edit or a new
  // correction request made in between leaves the entry untouched.
  const deletable = `SELECT id FROM time_entries
    WHERE id=? AND employee_id=? AND clock_in=? AND clock_out=?
      AND NOT EXISTS (
        SELECT 1 FROM timesheet_periods
        WHERE employee_id=?
          AND status IN ('locking', 'locked', 'approved')
          AND month IN (${months.map(() => "?").join(", ")})
      )
      AND NOT EXISTS (
        SELECT 1 FROM time_corrections
        WHERE time_entry_id=? AND status='pending'
      )`;
  const guard = [
    id,
    employeeId,
    entry.clockIn,
    entry.clockOut,
    employeeId,
    ...months,
    id,
  ];
  const d1 = getD1();
  const results = await d1.batch([
    d1
      .prepare(
        `INSERT INTO audit_events
           (actor_email, impersonator_email, action, entity_type, entity_id, details)
         SELECT ?, ?, 'time.entry_deleted', 'time_entry', CAST(id AS TEXT), ?
         FROM (${deletable})`,
      )
      .bind(
        user.email,
        user.previewActorEmail ?? null,
        `${entry.clockIn}–${entry.clockOut}`,
        ...guard,
      ),
    d1
      .prepare(
        `DELETE FROM break_entries WHERE time_entry_id IN (${deletable})`,
      )
      .bind(...guard),
    d1
      .prepare(
        `UPDATE time_corrections SET time_entry_id=NULL WHERE time_entry_id IN (${deletable})`,
      )
      .bind(...guard),
    d1
      .prepare(
        `DELETE FROM time_entries WHERE id IN (${deletable}) RETURNING id`,
      )
      .bind(...guard),
  ]);
  return results[3].results.length
    ? ("deleted" as const)
    : ("conflict" as const);
}
