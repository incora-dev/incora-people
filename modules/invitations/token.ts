/**
 * Invitation links carry `<attemptId>.<signature>`. The signature is an HMAC
 * of the attempt id under the application auth secret, so the token is never
 * stored: the database keeps only the attempt id, and a stored email payload
 * keeps a placeholder that is filled in just before delivery.
 *
 * A token only identifies which invitation a sign-in came from. It never
 * authenticates anyone: Google sign-in and account admission still decide who
 * may enter.
 */
const TOKEN_CONTEXT = "incora-employee-invitation:v1:";
const ATTEMPT_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SIGNATURE_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export async function createInvitationToken(attemptId: string, secret: string) {
  if (!ATTEMPT_ID_PATTERN.test(attemptId) || !secret) {
    throw new Error("Invitation token input is invalid.");
  }
  const signature = await crypto.subtle.sign(
    "HMAC",
    await hmacKey(secret),
    new TextEncoder().encode(`${TOKEN_CONTEXT}${attemptId}`),
  );
  return `${attemptId}.${toBase64Url(new Uint8Array(signature))}`;
}

/** Returns the attempt id for an authentic token, otherwise null. */
export async function readInvitationToken(
  token: string | null | undefined,
  secret: string,
) {
  if (!token || !secret || token.length > 128) return null;
  const [attemptId, signature, extra] = token.split(".");
  if (
    extra !== undefined ||
    !attemptId ||
    !signature ||
    !ATTEMPT_ID_PATTERN.test(attemptId) ||
    !SIGNATURE_PATTERN.test(signature)
  ) {
    return null;
  }
  const signatureBytes = fromBase64Url(signature);
  if (!signatureBytes) return null;
  const valid = await crypto.subtle.verify(
    "HMAC",
    await hmacKey(secret),
    signatureBytes,
    new TextEncoder().encode(`${TOKEN_CONTEXT}${attemptId}`),
  );
  return valid ? attemptId : null;
}

async function hmacKey(secret: string) {
  return crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

function toBase64Url(bytes: Uint8Array) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function fromBase64Url(value: string) {
  try {
    const binary = atob(
      value.replace(/-/g, "+").replace(/_/g, "/").padEnd(44, "="),
    );
    return Uint8Array.from(binary, (character) => character.charCodeAt(0));
  } catch {
    return null;
  }
}
