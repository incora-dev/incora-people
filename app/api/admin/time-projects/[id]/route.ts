import { canManageProjects, getCurrentUser } from "@/lib/auth";
import { timeProjectUpdateSchema } from "@/modules/time/contracts";
import {
  deleteTimeProject,
  TimeProjectError,
  updateTimeProject,
} from "@/modules/time/projects";
import { parseJsonRequest } from "@/modules/shared/http";

type Context = { params: Promise<{ id: string }> };

async function authorize(context: Context) {
  const user = await getCurrentUser();
  if (!(await canManageProjects(user))) {
    return {
      response: Response.json(
        { error: "Project manager access required." },
        { status: 403 },
      ),
    };
  }
  const id = Number((await context.params).id);
  if (!Number.isInteger(id) || id <= 0) {
    return {
      response: Response.json({ error: "Invalid project." }, { status: 400 }),
    };
  }
  return { user, id };
}

function errorResponse(error: unknown, fallback: string) {
  if (error instanceof TimeProjectError) {
    return Response.json({ error: error.message }, { status: error.status });
  }
  return Response.json({ error: fallback }, { status: 500 });
}

export async function PATCH(request: Request, context: Context) {
  const auth = await authorize(context);
  if ("response" in auth) return auth.response;
  const parsed = await parseJsonRequest(request, timeProjectUpdateSchema);
  if (!parsed.ok) return parsed.response;
  try {
    await updateTimeProject(auth.user, auth.id, parsed.data);
    return Response.json({ ok: true });
  } catch (error) {
    return errorResponse(error, "Could not update project.");
  }
}

export async function DELETE(_request: Request, context: Context) {
  const auth = await authorize(context);
  if ("response" in auth) return auth.response;
  try {
    await deleteTimeProject(auth.user, auth.id);
    return Response.json({ ok: true });
  } catch (error) {
    return errorResponse(error, "Could not delete project.");
  }
}
