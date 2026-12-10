import { getAccessPolicy, getApiClientUser } from "@/lib/auth";
import {
  canViewNotInvitedEmployees,
  canViewStaffingDetails,
  withStaffingAccess,
} from "@/modules/people/directory";
import {
  getEmployeeDirectory,
  getEmployeeProfileRecords,
} from "@/modules/people/queries";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const client = await getApiClientUser(request);
  if (!client)
    return Response.json(
      { error: "Client authentication is required." },
      { status: 401 },
    );
  const { id } = await params;
  const employeeId = Number(id);
  if (!Number.isInteger(employeeId))
    return Response.json({ error: "Invalid employee." }, { status: 400 });
  const access = await getAccessPolicy(client.user);
  const employee = (
    await getEmployeeDirectory({
      includeNotInvited:
        canViewNotInvitedEmployees(access) ||
        client.user.employeeId === employeeId,
    })
  ).find((person) => person.id === employeeId);
  if (!employee)
    return Response.json({ error: "Employee not found." }, { status: 404 });
  const records = await getEmployeeProfileRecords(employeeId, false);
  // People always see their own details.
  if (
    client.user.employeeId === employeeId ||
    canViewStaffingDetails(client.user.role)
  )
    return Response.json({ employee, records });
  return Response.json({
    employee: withStaffingAccess(employee, client.user.role),
    // Technologies are stored as skill records.
    records: records.filter((record) => record.kind !== "skill"),
  });
}
