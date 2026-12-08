import { eq } from "drizzle-orm";
import { z } from "zod";
import { getD1, getDb } from "@/db";
import { employees, leaveTypes } from "@/db/schema";
import { getAccessPolicy, type CurrentUser } from "@/lib/auth";
import { canManageLeaveRecords } from "@/modules/leave/policy";
import { calculateInitialAnnualAllowance } from "@/modules/leave/domain";
import { deleteStoredFile, storePrivateFile } from "@/modules/files/storage";
import { ApplicationError } from "@/modules/shared/application-error";

export const leaveAdjustmentSchema = z.object({
  leaveTypeId: z.coerce.number().int().positive(),
  amount: z.coerce
    .number()
    .finite()
    .refine((value) => value !== 0, "Enter a non-zero amount.")
    .refine((value) => Number.isInteger(value * 2), "Use whole or half days.")
    .refine((value) => Math.abs(value) <= 366, "The amount is too large."),
  effectiveDate: z.iso.date(),
  comment: z.string().trim().max(500).default(""),
});

export type LeaveAdjustmentInput = z.output<typeof leaveAdjustmentSchema>;

/** HR administrators and Super Admins (with sensitive data) adjust balances. */
export async function canAdjustLeaveBalance(user: CurrentUser) {
  return canManageLeaveRecords(user, await getAccessPolicy(user));
}

/**
 * Records one manual balance change and adds it to the year's running
 * adjustment in a single batch, with an audit event. An optional file is
 * stored first and removed again if the batch fails.
 */
export async function createLeaveBalanceAdjustment(
  user: CurrentUser,
  employeeId: number,
  input: LeaveAdjustmentInput,
  file: File | null,
) {
  if (!(await canAdjustLeaveBalance(user))) {
    throw new ApplicationError(
      "Only HR administrators can adjust leave balances.",
      403,
      "leave_adjustment_forbidden",
    );
  }
  const db = getDb();
  const [[employee], [type]] = await Promise.all([
    db
      .select({ id: employees.id, startDate: employees.startDate })
      .from(employees)
      .where(eq(employees.id, employeeId))
      .limit(1),
    db
      .select()
      .from(leaveTypes)
      .where(eq(leaveTypes.id, input.leaveTypeId))
      .limit(1),
  ]);
  if (!employee) {
    throw new ApplicationError("Employee not found.", 404, "not_found");
  }
  if (!type || type.code === "unpaid") {
    throw new ApplicationError(
      "This leave type has no balance to adjust.",
      400,
      "leave_type_without_balance",
    );
  }
  const year = Number(input.effectiveDate.slice(0, 4));
  const stored = file
    ? await storePrivateFile({
        file,
        kind: "leave_adjustment_attachment",
        category: "other",
        ownerEmployeeId: employeeId,
        user,
      })
    : null;

  const d1 = getD1();
  let batchResult: D1Result | undefined;
  try {
    const [inserted] = await d1.batch([
      d1
        .prepare(
          `INSERT INTO leave_balance_adjustments
             (employee_id, leave_type_id, year, amount, effective_date,
              comment, attachment_file_id, actor_email)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)
           RETURNING id`,
        )
        .bind(
          employeeId,
          type.id,
          year,
          input.amount,
          input.effectiveDate,
          input.comment,
          stored?.id ?? null,
          user.email,
        ),
      // Directly after the insert, so last_insert_rowid() is this row.
      d1
        .prepare(
          `INSERT INTO audit_events
             (actor_email, impersonator_email, action, entity_type, entity_id, details)
           VALUES (?, ?, 'leave.balance_adjusted', 'leave_balance_adjustment',
                   CAST(last_insert_rowid() AS TEXT), ?)`,
        )
        .bind(
          user.email,
          user.previewActorEmail ?? null,
          `${type.name} ${year}: ${input.amount > 0 ? "+" : ""}${input.amount} from ${input.effectiveDate}`,
        ),
      // A year without a balance row starts from the regular allowance.
      d1
        .prepare(
          `INSERT INTO leave_balances
             (employee_id, leave_type_id, year, allowance, used, adjustment)
           VALUES (?, ?, ?, ?, 0, 0)
           ON CONFLICT(employee_id, leave_type_id, year) DO NOTHING`,
        )
        .bind(
          employeeId,
          type.id,
          year,
          calculateInitialAnnualAllowance(
            type.defaultAllowance,
            employee.startDate || `${year}-01-01`,
            year,
          ),
        ),
      d1
        .prepare(
          `UPDATE leave_balances
           SET adjustment = adjustment + ?, updated_at = CURRENT_TIMESTAMP
           WHERE employee_id = ? AND leave_type_id = ? AND year = ?`,
        )
        .bind(input.amount, employeeId, type.id, year),
      // The file is linked in the same batch: once the adjustment exists,
      // nothing after it can fail and remove the attachment.
      ...(stored
        ? [
            d1
              .prepare(
                `UPDATE stored_files
                 SET related_entity_type = 'leave_balance_adjustment',
                     related_entity_id = (
                       SELECT CAST(id AS TEXT) FROM leave_balance_adjustments
                       WHERE attachment_file_id = ?
                     )
                 WHERE id = ?`,
              )
              .bind(stored.id, stored.id),
          ]
        : []),
    ]);
    batchResult = inserted;
  } catch (error) {
    // The batch rolled back, so the file is not referenced: remove it.
    if (stored) await deleteStoredFile(stored.id, user).catch(() => {});
    throw error;
  }
  return {
    id: Number(
      (batchResult?.results?.[0] as { id?: number } | undefined)?.id ?? 0,
    ),
  };
}
