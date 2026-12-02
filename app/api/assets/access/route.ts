import { z } from "zod";
import { inArray } from "drizzle-orm";
import { getD1, getDb } from "@/db";
import { employees } from "@/db/schema";
import {
  getCurrentUser,
  hasRecentAuthentication,
  recentAuthenticationResponse,
} from "@/lib/auth";
import {
  canManageCompanyAssetsAccess,
  getCompanyAssetsAccessGrants,
} from "@/modules/assets/company-assets-access";
import { parseJsonRequest } from "@/modules/shared/http";

const updateAccessSchema = z.object({
  employeeIds: z.array(z.number().int().positive()).min(1).max(500),
  granted: z.boolean(),
});

function forbidden() {
  return Response.json(
    { error: "HR or super administrator access required." },
    { status: 403 },
  );
}

export async function GET() {
  const user = await getCurrentUser();
  if (user.isPreview || !canManageCompanyAssetsAccess(user.role))
    return forbidden();
  return Response.json({ grants: await getCompanyAssetsAccessGrants() });
}

/** Grants or revokes company assets access for the listed employees. */
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (user.isPreview || !canManageCompanyAssetsAccess(user.role))
    return forbidden();
  if (!hasRecentAuthentication(user))
    return recentAuthenticationResponse("/assets");
  const parsed = await parseJsonRequest(request, updateAccessSchema);
  if (!parsed.ok) return parsed.response;
  const { granted } = parsed.data;
  const employeeIds = [...new Set(parsed.data.employeeIds)];
  const found = await getDb()
    .select({
      id: employees.id,
      firstName: employees.firstName,
      lastName: employees.lastName,
      status: employees.status,
    })
    .from(employees)
    .where(inArray(employees.id, employeeIds));
  if (found.length !== employeeIds.length)
    return Response.json({ error: "Employee not found." }, { status: 404 });
  // Access may be revoked from anyone but granted to current employees only.
  if (granted && found.some((employee) => employee.status === "inactive"))
    return Response.json(
      { error: "Access may be granted to current employees only." },
      { status: 400 },
    );

  const d1 = getD1();
  // One atomic batch; each audit row is written only when that person's
  // access actually changed.
  await d1.batch(
    found.flatMap((employee) => [
      granted
        ? d1
            .prepare(
              "INSERT INTO asset_page_access (employee_id, granted_by_email) VALUES (?, ?) ON CONFLICT(employee_id) DO NOTHING",
            )
            .bind(employee.id, user.email)
        : d1
            .prepare("DELETE FROM asset_page_access WHERE employee_id = ?")
            .bind(employee.id),
      d1
        .prepare(
          "INSERT INTO audit_events (actor_email, action, entity_type, entity_id, details) SELECT ?, ?, 'employee', ?, ? WHERE changes() > 0",
        )
        .bind(
          user.email,
          granted ? "assets.access_granted" : "assets.access_revoked",
          String(employee.id),
          `${employee.firstName} ${employee.lastName}`,
        ),
    ]),
  );
  return Response.json({ grants: await getCompanyAssetsAccessGrants() });
}
