import { z } from "zod";
import { getPreviewSessionOwner } from "@/lib/auth";
import { isEligiblePreviewActor } from "@/modules/view-as/policy";
import {
  createEmployeePreview,
  PreviewCommandError,
} from "@/modules/view-as/server";

const startSchema = z.object({
  employeeId: z.number().int().positive(),
});

export async function POST(request: Request) {
  if (!isSameOriginMutation(request)) return forbidden();
  const identity = await getPreviewSessionOwner({ createDemoSession: true });
  if (!identity) {
    return Response.json(
      { error: "Sign in to your own account first." },
      { status: 401, headers: noStore },
    );
  }
  const actor = {
    userId: identity.account.userId,
    email: identity.account.email,
    role: identity.account.role,
    employeeId: identity.account.employeeId,
  };
  const body = await request.json().catch(() => null);
  const parsed = startSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: "Choose a valid employee." },
      { status: 400, headers: noStore },
    );
  }
  if (!isEligiblePreviewActor(actor)) {
    try {
      await createEmployeePreview({
        actor,
        sessionId: identity.sessionId,
        employeeId: parsed.data.employeeId,
      });
    } catch {
      // The command records the denied attempt without sensitive details.
    }
    return Response.json(
      { error: "Only a Super Admin or HR Admin can sign in as an employee." },
      { status: 403, headers: noStore },
    );
  }
  try {
    const preview = await createEmployeePreview({
      actor,
      sessionId: identity.sessionId,
      employeeId: parsed.data.employeeId,
    });
    return Response.json(
      { returnPath: preview.returnPath, expiresAt: preview.expiresAt },
      { headers: noStore },
    );
  } catch (error) {
    if (error instanceof PreviewCommandError) {
      return Response.json(
        { error: error.message },
        { status: error.status, headers: noStore },
      );
    }
    return Response.json(
      { error: "Could not sign in as this employee." },
      { status: 500, headers: noStore },
    );
  }
}

function isSameOriginMutation(request: Request) {
  const origin = request.headers.get("origin");
  return (
    origin === new URL(request.url).origin &&
    request.headers.get("sec-fetch-site") !== "cross-site"
  );
}

function forbidden() {
  return Response.json(
    { error: "Same-origin request required." },
    { status: 403, headers: noStore },
  );
}

const noStore = { "cache-control": "private, no-store" };
