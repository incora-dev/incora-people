import { getPreviewSessionOwner } from "@/lib/auth";
import {
  clearCookie,
  getGoogleSessionIdentity,
  GOOGLE_SESSION_COOKIE,
  revokeWebSession,
} from "@/lib/google-auth";
import { endEmployeePreview } from "@/modules/view-as/server";

export async function GET(request: Request) {
  try {
    // Signing out while signed in as an employee ends that login first, so it
    // is closed in the audit log instead of staying active on a dead session.
    const owner = await getPreviewSessionOwner();
    if (owner) {
      await endEmployeePreview({
        actorUserId: owner.account.userId,
        sessionId: owner.sessionId,
      }).catch(() => undefined);
    }
  } catch {
    // Nothing to end.
  }
  try {
    const identity = await getGoogleSessionIdentity();
    if (identity) await revokeWebSession(identity.sessionId);
  } catch {
    // Clearing the cookie is still safe if the local/demo auth config is absent.
  }
  const response = new Response(null, {
    status: 302,
    headers: { location: new URL("/login", request.url).toString() },
  });
  response.headers.append("set-cookie", clearCookie(GOOGLE_SESSION_COOKIE));
  return response;
}
