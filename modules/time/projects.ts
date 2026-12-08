import { and, asc, eq, inArray, ne, sql } from "drizzle-orm";
import { getD1, getDb } from "@/db";
import {
  employees,
  timeEntries,
  timeProjectMembers,
  timeProjects,
} from "@/db/schema";
import type { CurrentUser } from "@/lib/auth";
import type {
  TimeProjectDetailDto,
  TimeProjectDto,
} from "@/modules/admin/types";
import type {
  TimeProjectInput,
  TimeProjectUpdateInput,
} from "@/modules/time/contracts";
import { CREATE_PROJECT_SQL } from "@/modules/time/project-sql";

export class TimeProjectError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

const projectColumns = {
  id: timeProjects.id,
  name: timeProjects.name,
  code: timeProjects.code,
  active: timeProjects.active,
  startDate: timeProjects.startDate,
  endDate: timeProjects.endDate,
  createdAt: timeProjects.createdAt,
};

export async function listTimeProjects(): Promise<TimeProjectDto[]> {
  return getDb()
    .select({
      ...projectColumns,
      memberCount: sql<number>`(SELECT COUNT(*) FROM time_project_members m WHERE m.project_id = ${timeProjects.id})`,
    })
    .from(timeProjects)
    .orderBy(asc(timeProjects.name));
}

/** Projects the employee may track time against: active and assigned. */
export function getAssignedActiveProjects(employeeId: number) {
  return getDb()
    .select({
      id: timeProjects.id,
      name: timeProjects.name,
      code: timeProjects.code,
      active: timeProjects.active,
      createdAt: timeProjects.createdAt,
    })
    .from(timeProjects)
    .innerJoin(
      timeProjectMembers,
      eq(timeProjectMembers.projectId, timeProjects.id),
    )
    .where(
      and(
        eq(timeProjects.active, true),
        eq(timeProjectMembers.employeeId, employeeId),
      ),
    )
    .orderBy(asc(timeProjects.name));
}

export async function isAssignedActiveProject(
  employeeId: number,
  projectId: number,
) {
  const [row] = await getDb()
    .select({ id: timeProjects.id })
    .from(timeProjects)
    .innerJoin(
      timeProjectMembers,
      eq(timeProjectMembers.projectId, timeProjects.id),
    )
    .where(
      and(
        eq(timeProjects.id, projectId),
        eq(timeProjects.active, true),
        eq(timeProjectMembers.employeeId, employeeId),
      ),
    )
    .limit(1);
  return Boolean(row);
}

export async function createTimeProject(
  user: CurrentUser,
  input: TimeProjectInput,
) {
  const d1 = getD1();
  // A concurrent create can take the same code; the UNIQUE index rejects it
  // and one retry reads the new maximum.
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const [result] = await d1.batch([
        d1
          .prepare(CREATE_PROJECT_SQL)
          .bind(input.name, input.startDate, input.endDate ?? null),
        d1
          .prepare(
            `INSERT INTO audit_events
               (actor_email, impersonator_email, action, entity_type, entity_id, details)
             SELECT ?, ?, 'create', 'time_project', CAST(id AS TEXT), code || ' · ' || name
             FROM time_projects WHERE id = last_insert_rowid()`,
          )
          .bind(user.email, user.previewActorEmail ?? null),
      ]);
      const created = result.results[0] as { id: number } | undefined;
      if (!created)
        throw new TimeProjectError("Could not create project.", 500);
      return created.id;
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      if (attempt === 0 && message.includes("UNIQUE")) continue;
      throw error;
    }
  }
  throw new TimeProjectError("Could not create project.", 500);
}

export async function getTimeProjectDetail(
  id: number,
  month: string,
): Promise<TimeProjectDetailDto | null> {
  const db = getDb();
  const [project] = await db
    .select(projectColumns)
    .from(timeProjects)
    .where(eq(timeProjects.id, id))
    .limit(1);
  if (!project) return null;
  // shortcut: month bounds are UTC, so entries near midnight in other time
  // zones may count in the neighbouring month; switch to company time zone
  // if managers report mismatches with timesheets.
  const from = `${month}-01T00:00:00.000Z`;
  const to = new Date(`${from.slice(0, 7)}-01T00:00:00.000Z`);
  to.setUTCMonth(to.getUTCMonth() + 1);
  const until = to.toISOString();
  const members = await db
    .select({
      employeeId: employees.id,
      firstName: employees.firstName,
      lastName: employees.lastName,
      jobTitle: employees.jobTitle,
      isMember: sql<number>`EXISTS (SELECT 1 FROM time_project_members m WHERE m.project_id = ${id} AND m.employee_id = ${employees.id})`,
      workedMinutes: sql<number>`COALESCE((
        SELECT SUM((julianday(COALESCE(e.clock_out, strftime('%Y-%m-%dT%H:%M:%fZ','now'))) - julianday(e.clock_in)) * 1440)
        FROM time_entries e
        WHERE e.employee_id = ${employees.id} AND e.project_id = ${id}
          AND e.clock_in >= ${from} AND e.clock_in < ${until}
      ), 0)`,
      breakMinutes: sql<number>`COALESCE((
        SELECT SUM((julianday(COALESCE(b.ended_at, strftime('%Y-%m-%dT%H:%M:%fZ','now'))) - julianday(b.started_at)) * 1440)
        FROM break_entries b JOIN time_entries e ON e.id = b.time_entry_id
        WHERE e.employee_id = ${employees.id} AND e.project_id = ${id}
          AND e.clock_in >= ${from} AND e.clock_in < ${until}
      ), 0)`,
    })
    .from(employees)
    // The team, plus anyone removed from it who tracked time this month, so
    // the month's totals keep their hours.
    .where(
      sql`${employees.id} IN (
        SELECT employee_id FROM time_project_members WHERE project_id = ${id}
        UNION
        SELECT employee_id FROM time_entries
        WHERE project_id = ${id} AND clock_in >= ${from} AND clock_in < ${until}
      )`,
    )
    .orderBy(asc(employees.firstName), asc(employees.lastName));
  return {
    ...project,
    memberCount: members.filter((member) => member.isMember).length,
    members: members.map((member) => {
      const breakMinutes = Math.round(Number(member.breakMinutes));
      return {
        ...member,
        isMember: Boolean(member.isMember),
        jobTitle: member.jobTitle ?? "",
        breakMinutes,
        workedMinutes: Math.max(
          0,
          Math.round(Number(member.workedMinutes)) - breakMinutes,
        ),
      };
    }),
  };
}

export async function updateTimeProject(
  user: CurrentUser,
  id: number,
  input: TimeProjectUpdateInput,
) {
  const db = getDb();
  const [current] = await db
    .select(projectColumns)
    .from(timeProjects)
    .where(eq(timeProjects.id, id))
    .limit(1);
  if (!current) throw new TimeProjectError("Project not found.", 404);
  const startDate = input.startDate ?? current.startDate;
  const endDate = input.endDate === undefined ? current.endDate : input.endDate;
  if (startDate && endDate && endDate < startDate) {
    throw new TimeProjectError(
      "End date must not be before the start date.",
      400,
    );
  }

  const d1 = getD1();
  const statements = [];
  const changes: string[] = [];
  const fields: Record<string, unknown> = {};
  if (input.name !== undefined) fields.name = input.name;
  if (input.active !== undefined) fields.active = input.active ? 1 : 0;
  if (input.startDate !== undefined) fields.start_date = input.startDate;
  if (input.endDate !== undefined) fields.end_date = input.endDate;
  const columns = Object.keys(fields);
  if (columns.length) {
    statements.push(
      d1
        .prepare(
          `UPDATE time_projects SET ${columns.map((column) => `${column}=?`).join(", ")} WHERE id=?`,
        )
        .bind(...Object.values(fields), id),
    );
    if (input.active !== undefined)
      changes.push(input.active ? "Activated" : "Deactivated");
    if (columns.some((column) => column !== "active"))
      changes.push("Details updated");
  }

  if (input.memberIds !== undefined) {
    const wanted = [...new Set(input.memberIds)];
    const existing = (
      await db
        .select({ employeeId: timeProjectMembers.employeeId })
        .from(timeProjectMembers)
        .where(eq(timeProjectMembers.projectId, id))
    ).map((row) => row.employeeId);
    const added = wanted.filter((employeeId) => !existing.includes(employeeId));
    const removed = existing.filter(
      (employeeId) => !wanted.includes(employeeId),
    );
    // Only newcomers must be current employees: a member who has since left
    // must not block changes to the rest of the team. Chunks stay under
    // D1's limit of bound parameters per query.
    for (let index = 0; index < added.length; index += 90) {
      const chunk = added.slice(index, index + 90);
      const assignable = await db
        .select({ id: employees.id })
        .from(employees)
        .where(
          and(inArray(employees.id, chunk), ne(employees.status, "inactive")),
        );
      if (assignable.length !== chunk.length) {
        throw new TimeProjectError(
          "Only current employees can be assigned to a project.",
          400,
        );
      }
    }
    for (const employeeId of removed) {
      statements.push(
        d1
          .prepare(
            "DELETE FROM time_project_members WHERE project_id=? AND employee_id=?",
          )
          .bind(id, employeeId),
      );
    }
    for (const employeeId of added) {
      statements.push(
        d1
          .prepare(
            "INSERT OR IGNORE INTO time_project_members (project_id, employee_id) VALUES (?, ?)",
          )
          .bind(id, employeeId),
      );
    }
    if (added.length) changes.push(`Members added: ${added.join(", ")}`);
    if (removed.length) changes.push(`Members removed: ${removed.join(", ")}`);
  }

  if (!statements.length) return;
  statements.push(
    d1
      .prepare(
        `INSERT INTO audit_events
           (actor_email, impersonator_email, action, entity_type, entity_id, details)
         VALUES (?, ?, 'update', 'time_project', ?, ?)`,
      )
      .bind(
        user.email,
        user.previewActorEmail ?? null,
        String(id),
        changes.join("; ") || "Updated",
      ),
  );
  await d1.batch(statements);
}

/** Projects with tracked time are never deleted: deactivate them instead. */
export async function deleteTimeProject(user: CurrentUser, id: number) {
  const db = getDb();
  const [project] = await db
    .select({ id: timeProjects.id })
    .from(timeProjects)
    .where(eq(timeProjects.id, id))
    .limit(1);
  if (!project) throw new TimeProjectError("Project not found.", 404);
  const [tracked] = await db
    .select({ id: timeEntries.id })
    .from(timeEntries)
    .where(eq(timeEntries.projectId, id))
    .limit(1);
  if (tracked) {
    throw new TimeProjectError(
      "This project has tracked time. Make it inactive instead.",
      409,
    );
  }
  // The time_entries foreign key still rejects the delete if time was
  // tracked in between; members go with the project (ON DELETE CASCADE).
  const d1 = getD1();
  await d1.batch([
    d1.prepare("DELETE FROM time_projects WHERE id=?").bind(id),
    d1
      .prepare(
        `INSERT INTO audit_events
           (actor_email, impersonator_email, action, entity_type, entity_id, details)
         VALUES (?, ?, 'delete', 'time_project', ?, 'Deleted')`,
      )
      .bind(user.email, user.previewActorEmail ?? null, String(id)),
  ]);
}

/** Current employees for the "Add people" picker; no private fields. */
export function getAssignableEmployees() {
  return getDb()
    .select({
      id: employees.id,
      firstName: employees.firstName,
      lastName: employees.lastName,
      jobTitle: employees.jobTitle,
    })
    .from(employees)
    .where(ne(employees.status, "inactive"))
    .orderBy(asc(employees.firstName), asc(employees.lastName));
}
