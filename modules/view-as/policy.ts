export type PreviewActor = {
  userId: number | null;
  role: string;
};

export type PreviewTarget = {
  userId: number;
  employeeId: number;
  email: string;
  employeeEmail: string;
  role: string;
  enabled: boolean;
  protectedAdmin: boolean;
  employeeStatus: string;
};

const previewActorRoles = ["super_admin", "hr_admin"];

const roleRank: Record<string, number> = {
  employee: 0,
  manager: 1,
  hr_admin: 2,
  super_admin: 3,
};

export function isEligiblePreviewActor(actor: PreviewActor) {
  return actor.userId !== null && previewActorRoles.includes(actor.role);
}

/**
 * An administrator may sign in as someone with the same or a lower access
 * level, never as a Super Admin and never as themselves.
 */
export function canPreviewTargetRole(actorRole: string, targetRole: string) {
  const actorRank = roleRank[actorRole];
  const targetRank = roleRank[targetRole];
  return (
    actorRank !== undefined &&
    targetRank !== undefined &&
    targetRole !== "super_admin" &&
    targetRank <= actorRank
  );
}

export function isEligiblePreviewTarget(target: PreviewTarget) {
  const targetEmail = normalizeIdentity(target.email);
  const employeeEmail = normalizeIdentity(target.employeeEmail);
  return (
    target.userId > 0 &&
    target.employeeId > 0 &&
    target.role !== "super_admin" &&
    target.enabled &&
    !target.protectedAdmin &&
    ["active", "on_leave"].includes(target.employeeStatus) &&
    targetEmail.length > 0 &&
    targetEmail === employeeEmail
  );
}

export function normalizeIdentity(value: string) {
  return value.trim().toLowerCase();
}

export type PreviewRequestDecision = "allow" | "deny" | "redirect-expired";

function isStaticRead(pathname: string) {
  return (
    pathname.startsWith("/_next/static/") ||
    pathname.startsWith("/_vinext/static/") ||
    pathname.startsWith("/assets/") ||
    [
      "/favicon.svg",
      "/manifest.webmanifest",
      "/apple-touch-icon.png",
      "/pwa-icon-192.png",
      "/pwa-icon-512.png",
      "/pwa-icon-maskable-512.png",
      "/incora-logo.png",
      "/og.png",
    ].includes(pathname)
  );
}

/**
 * An active session works as the target employee: every page and API is
 * allowed and the application's own role and scope checks decide what that
 * employee can see and change. Only starting a nested session is refused.
 * An expired session can only show the expired page and exit.
 */
export function decidePreviewRequest(input: {
  method: string;
  pathname: string;
  expired?: boolean;
}): PreviewRequestDecision {
  const method = input.method.toUpperCase();
  // Vinext/React Router requests server-rendered route data from a sibling
  // `.rsc` path during client navigation (for example `/leave.rsc`).
  const requested = input.pathname.replace(/\/+$/, "") || "/";
  const pathname =
    !requested.startsWith("/api/") && requested.endsWith(".rsc")
      ? requested.slice(0, -4) || "/"
      : requested;

  if (method === "POST" && pathname === "/api/view-as/exit") return "allow";
  if (pathname === "/api/view-as") return "deny";
  if (input.expired !== true) return "allow";
  if (method === "GET" || method === "HEAD") {
    if (isStaticRead(pathname)) return "allow";
    if (pathname === "/view-as-expired") return "allow";
    return pathname.startsWith("/api/") ? "deny" : "redirect-expired";
  }
  return "deny";
}

/**
 * True when the record belongs to the person acting: the user, or the
 * administrator signed in as them. Rules against reviewing your own requests
 * must not be bypassed by signing in as someone else.
 */
export function isOwnRecord(
  user: {
    employeeId: number | null;
    previewActorEmployeeId?: number | null;
  },
  employeeId: number | null | undefined,
) {
  if (employeeId === null || employeeId === undefined) return false;
  return (
    employeeId === user.employeeId || employeeId === user.previewActorEmployeeId
  );
}
