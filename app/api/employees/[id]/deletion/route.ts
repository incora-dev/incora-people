import { getD1 } from "@/db";
import { getCurrentUser } from "@/lib/auth";
import { assessEmployeeDeletion } from "@/modules/people/deletion-assessment";
import {
  employeeDeletionBlocker,
  employeeDeletionError,
} from "@/modules/people/deletion-policy";

/**
 * Read-only deletion preview for the confirmation dialog: what blocks the
 * deletion, what would be removed and what would be kept. The DELETE handler
 * repeats every check, so this response never authorizes anything.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const actor = await getCurrentUser();
  if (
    actor.isPreview ||
    actor.role !== "super_admin" ||
    actor.userId === null
  ) {
    return Response.json(
      { error: "Only a Super Admin can permanently remove an employee." },
      { status: 403 },
    );
  }
  const employeeId = Number((await params).id);
  if (!Number.isSafeInteger(employeeId) || employeeId <= 0) {
    return Response.json({ error: "Invalid employee id." }, { status: 400 });
  }

  let assessment: Awaited<ReturnType<typeof assessEmployeeDeletion>>;
  try {
    assessment = await assessEmployeeDeletion(getD1(), employeeId);
  } catch {
    return Response.json(
      { error: "Could not verify employee dependencies. No data was changed." },
      { status: 500 },
    );
  }
  if (!assessment) {
    return Response.json({ error: "Employee not found." }, { status: 404 });
  }
  const { accounts, employeeName } = assessment;
  // Confirmation is collected by the dialog; evaluate everything else.
  const blocker = employeeDeletionBlocker({
    actorUserId: actor.userId,
    targetUserIds: accounts.map((account) => account.id),
    targetRoles: accounts.map((account) => account.role),
    protectedIdentity: assessment.protectedTarget,
    blockedReferenceCount: assessment.blockedReferenceCount,
    confirmationName: employeeName,
    employeeName,
    confirmsErroneousTestRecord: true,
  });
  return Response.json(
    {
      deletable: blocker === null,
      error: blocker === null ? null : employeeDeletionError(blocker),
      blockingRecords: assessment.blockingRecords,
      removals: assessment.removals,
      retained: assessment.retained,
    },
    { headers: { "cache-control": "private, no-store" } },
  );
}
