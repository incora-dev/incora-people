import { getCurrentUser } from "@/lib/auth";
import { deleteOwnTimeEntry } from "@/modules/time/entries";
import { lockedTimesheetResponse } from "@/modules/time/periods";

const FAILURES = {
  not_found: { error: "Time entry not found.", status: 404 },
  running: { error: "Stop the active timer before deleting it.", status: 409 },
  pending_correction: {
    error: "This entry has a pending correction request.",
    status: 409,
  },
  conflict: {
    error: "Time entry state changed. Refresh and retry.",
    status: 409,
  },
};

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const user = await getCurrentUser();
  if (!user.employeeId) {
    return Response.json(
      { error: "Employee account required." },
      { status: 403 },
    );
  }
  const id = Number((await context.params).id);
  if (!Number.isInteger(id) || id <= 0)
    return Response.json({ error: "Invalid time entry." }, { status: 400 });
  const result = await deleteOwnTimeEntry(user, id);
  if (result === "deleted") return Response.json({ ok: true });
  if (result === "locked") return lockedTimesheetResponse();
  const { error, status } = FAILURES[result];
  return Response.json({ error }, { status });
}
