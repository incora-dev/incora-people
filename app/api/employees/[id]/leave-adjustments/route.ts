import { getCurrentUser } from "@/lib/auth";
import { validatePrivateFile } from "@/modules/files/storage";
import {
  canAdjustLeaveBalance,
  createLeaveBalanceAdjustment,
  leaveAdjustmentSchema,
} from "@/modules/leave/adjustments";
import { applicationErrorResponse } from "@/modules/shared/application-error";

/** Manual leave balance adjustment (multipart: fields plus optional file). */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const user = await getCurrentUser();
  if (!(await canAdjustLeaveBalance(user))) {
    return Response.json(
      { error: "Only HR administrators can adjust leave balances." },
      { status: 403 },
    );
  }
  const employeeId = Number((await params).id);
  if (!Number.isInteger(employeeId) || employeeId <= 0) {
    return Response.json({ error: "Invalid employee id." }, { status: 400 });
  }
  const form = await request.formData().catch(() => null);
  if (!form) {
    return Response.json(
      { error: "Check the adjustment details." },
      { status: 400 },
    );
  }
  const parsed = leaveAdjustmentSchema.safeParse({
    leaveTypeId: form.get("leaveTypeId"),
    amount: form.get("amount"),
    effectiveDate: form.get("effectiveDate"),
    comment: form.get("comment") ?? "",
  });
  if (!parsed.success) {
    return Response.json(
      { error: "Check the adjustment details." },
      { status: 400 },
    );
  }
  try {
    const value = form.get("file");
    const file =
      value instanceof File && value.size > 0
        ? validatePrivateFile(value)
        : null;
    const created = await createLeaveBalanceAdjustment(
      user,
      employeeId,
      parsed.data,
      file,
    );
    return Response.json({ adjustment: created }, { status: 201 });
  } catch (error) {
    return applicationErrorResponse(error);
  }
}
