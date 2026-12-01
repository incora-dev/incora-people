import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { employees } from "@/db/schema";
import { getAccessPolicy, getCurrentUser } from "@/lib/auth";
import { canCreateLeaveRequestFor } from "@/modules/leave/policy";
import { getLeaveRequestOptions } from "@/modules/leave/queries";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (user.isPreview) {
    return Response.json(
      { error: "Preview mode is read-only." },
      { status: 403 },
    );
  }
  const requested = new URL(request.url).searchParams.get("employeeId");
  if (requested === null || Number(requested) === user.employeeId) {
    if (!user.employeeId) {
      return Response.json(
        { error: "Employee account required" },
        { status: 403 },
      );
    }
    return Response.json(await getLeaveRequestOptions(user.employeeId));
  }
  const employeeId = Number(requested);
  const [target] = Number.isInteger(employeeId)
    ? await getDb()
        .select({ id: employees.id, managerId: employees.managerId })
        .from(employees)
        .where(eq(employees.id, employeeId))
        .limit(1)
    : [];
  // Same answer for a missing employee and a forbidden one.
  if (
    !target ||
    !canCreateLeaveRequestFor(user, await getAccessPolicy(user), target)
  ) {
    return Response.json(
      { error: "You cannot create a leave request for this employee." },
      { status: 403 },
    );
  }
  return Response.json(await getLeaveRequestOptions(target.id));
}
