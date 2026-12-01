import { getCurrentUser } from "@/lib/auth";
import { getLeaveRequestOptions } from "@/modules/leave/queries";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getCurrentUser();
  if (user.isPreview) {
    return Response.json(
      { error: "Preview mode is read-only." },
      { status: 403 },
    );
  }
  if (!user.employeeId) {
    return Response.json(
      { error: "Employee account required" },
      { status: 403 },
    );
  }
  return Response.json(await getLeaveRequestOptions(user.employeeId));
}
