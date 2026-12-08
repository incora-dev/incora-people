import { getCurrentUser } from "@/lib/auth";
import { parseJsonRequest } from "@/modules/shared/http";
import {
  AutofillError,
  autofillTimesheet,
  getAutofillProjects,
} from "@/modules/time/autofill";
import { autofillTimesheetSchema } from "@/modules/time/contracts";

export async function POST(request: Request) {
  const user = await getCurrentUser();
  const parsed = await parseJsonRequest(request, autofillTimesheetSchema);
  if (!parsed.ok) return parsed.response;
  try {
    return Response.json(await autofillTimesheet(user, parsed.data));
  } catch (error) {
    if (error instanceof AutofillError)
      return Response.json({ error: error.message }, { status: error.status });
    return Response.json(
      { error: "Could not autofill time." },
      { status: 500 },
    );
  }
}

export async function GET(request: Request) {
  const user = await getCurrentUser();
  const employeeId = Number(
    new URL(request.url).searchParams.get("employeeId") ?? user.employeeId,
  );
  if (!Number.isInteger(employeeId) || employeeId <= 0)
    return Response.json({ error: "Invalid employee id." }, { status: 400 });
  try {
    return Response.json({
      projects: await getAutofillProjects(user, employeeId),
    });
  } catch (error) {
    if (error instanceof AutofillError)
      return Response.json({ error: error.message }, { status: error.status });
    return Response.json(
      { error: "Could not load projects." },
      { status: 500 },
    );
  }
}
