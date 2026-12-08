import { canManageProjects, getCurrentUser } from "@/lib/auth";
import { timeProjectSchema } from "@/modules/time/contracts";
import { createTimeProject, TimeProjectError } from "@/modules/time/projects";
import { parseJsonRequest } from "@/modules/shared/http";

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!(await canManageProjects(user))) {
    return Response.json(
      { error: "Project manager access required." },
      { status: 403 },
    );
  }
  const parsed = await parseJsonRequest(request, timeProjectSchema);
  if (!parsed.ok) return parsed.response;
  try {
    const id = await createTimeProject(user, parsed.data);
    return Response.json({ project: { id } }, { status: 201 });
  } catch (error) {
    if (error instanceof TimeProjectError)
      return Response.json({ error: error.message }, { status: error.status });
    // Two concurrent creates took the same code even after the retry.
    if (error instanceof Error && error.message.includes("UNIQUE"))
      return Response.json(
        { error: "Project code already exists." },
        { status: 409 },
      );
    return Response.json(
      { error: "Could not create project." },
      { status: 500 },
    );
  }
}
