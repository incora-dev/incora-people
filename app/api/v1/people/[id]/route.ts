import { getAccessPolicy, getApiClientUser } from "@/lib/auth";
import {
  canViewNotInvitedEmployees,
  isColleagueView,
  toColleagueProfile,
} from "@/modules/people/directory";
import {
  getEmployeeDirectory,
  getEmployeePrivateDetails,
  getEmployeeProfileRecords,
  getEmployeeWorkPhone,
} from "@/modules/people/queries";
import { canReadEmployeePrivateDetails } from "@/modules/people/privacy";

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
  const person = (
    await getEmployeeDirectory({
      includeNotInvited:
        canViewNotInvitedEmployees(access) ||
        client.user.employeeId === employeeId,
    })
  ).find((item) => item.id === employeeId);
  if (!person)
    return Response.json({ error: "Employee not found." }, { status: 404 });
  const employee = {
    ...person,
    workPhone: await getEmployeeWorkPhone(employeeId),
  };
  if (isColleagueView(client.user, employeeId))
    return Response.json({
      employee: toColleagueProfile(employee),
      records: [],
    });
  const [records, privateDetails] = await Promise.all([
    getEmployeeProfileRecords(employeeId, false),
    canReadEmployeePrivateDetails(
      employeeId,
      client.user,
      access.viewSensitiveData,
    )
      ? getEmployeePrivateDetails(employeeId)
      : Promise.resolve(null),
  ]);
  return Response.json({ employee, records, privateDetails });
}
