import { z } from "zod";
import { inArray } from "drizzle-orm";
import { getD1, getDb } from "@/db";
import { employees } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import {
  canGrantAnnouncementManagers,
  getAnnouncementManagerGrants,
} from "@/modules/announcements/managers";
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
  if (!canGrantAnnouncementManagers(user.role)) return forbidden();
  return Response.json({ grants: await getAnnouncementManagerGrants() });
}

/** Grants or revokes announcement management for the listed employees. */
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!canGrantAnnouncementManagers(user.role)) return forbidden();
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
              "INSERT INTO announcement_managers (employee_id, granted_by_email) VALUES (?, ?) ON CONFLICT(employee_id) DO NOTHING",
            )
            .bind(employee.id, user.email)
        : d1
            .prepare("DELETE FROM announcement_managers WHERE employee_id = ?")
            .bind(employee.id),
      d1
        .prepare(
          "INSERT INTO audit_events (actor_email, impersonator_email, action, entity_type, entity_id, details) SELECT ?, ?, ?, 'employee', ?, ? WHERE changes() > 0",
        )
        .bind(
          user.email,
          user.previewActorEmail ?? null,
          granted
            ? "announcements.manager_granted"
            : "announcements.manager_revoked",
          String(employee.id),
          `${employee.firstName} ${employee.lastName}`,
        ),
    ]),
  );
  return Response.json({ grants: await getAnnouncementManagerGrants() });
}
