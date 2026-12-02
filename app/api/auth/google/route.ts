import {
  createCodeChallenge,
  createOAuthState,
  oauthCookie,
  randomUrlSafe,
} from "@/lib/google-auth";
import { getD1 } from "@/db";
import { getGoogleAuthConfig } from "@/lib/runtime-config";
import { inspectInvitationLink } from "@/modules/invitations/acceptance";

export async function GET(request: Request) {
  const requestUrl = new URL(request.url);
  const returnToCandidate = requestUrl.searchParams.get("returnTo") || "/";
  const returnTo =
    returnToCandidate.startsWith("/") && !returnToCandidate.startsWith("//")
      ? returnToCandidate
      : "/";
  const { clientId, authSecret } = getGoogleAuthConfig();
  const invitationToken = requestUrl.searchParams.get("invitation");
  let invitation: string | undefined;
  if (invitationToken) {
    // A database hiccup here must not block sign-in: the callback checks the
    // token again before it activates anything, so continue without it.
    const inspection = await inspectInvitationLink(
      getD1(),
      invitationToken,
      authSecret,
    ).catch((error: unknown) => {
      console.error("Invitation link check failed", error);
      return null;
    });
    if (inspection?.check === "valid") {
      invitation = invitationToken;
    } else if (inspection && !inspection.accessActivated) {
      // An unusable link never starts sign-in for an account that still
      // needs to accept an invitation; activated accounts just sign in.
      const destination = new URL("/invitation-expired", requestUrl.origin);
      destination.searchParams.set(
        "reason",
        inspection.check === "expired" ? "expired" : "invalid",
      );
      return new Response(null, {
        status: 302,
        headers: { location: destination.toString() },
      });
    }
  }
  const state = randomUrlSafe();
  const nonce = randomUrlSafe();
  const verifier = randomUrlSafe(48);
  const stateToken = await createOAuthState({
    state,
    nonce,
    verifier,
    returnTo,
    ...(invitation ? { invitation } : {}),
  });
  const authorizationUrl = new URL(
    "https://accounts.google.com/o/oauth2/v2/auth",
  );
  authorizationUrl.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: `${requestUrl.origin}/api/auth/callback/google`,
    response_type: "code",
    scope: "openid email profile",
    state,
    nonce,
    code_challenge: await createCodeChallenge(verifier),
    code_challenge_method: "S256",
    prompt:
      requestUrl.searchParams.get("reauth") === "1"
        ? "login"
        : "select_account",
  }).toString();

  const response = new Response(null, {
    status: 302,
    headers: { location: authorizationUrl.toString() },
  });
  response.headers.append("set-cookie", oauthCookie(stateToken));
  return response;
}
