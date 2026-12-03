import { isProtectedSuperAdminUserId } from "@/lib/auth";
import { getProtectedSuperAdminEmails } from "@/modules/settings/system";
import {
  classifyEmployeeDeletionReference,
  employeeDeletionReferenceCategory,
  employeeDeletionReferenceCountFilter,
  summarizeEmployeeDeletionBlockers,
  type EmployeeDeletionForeignKey,
  type EmployeeDeletionOutcome,
  type EmployeeDeletionReferenceDisposition,
} from "@/modules/people/deletion-policy";
import {
  employeeDeletionOutcomeCounts,
  employeeReferenceCondition,
  highestParameter,
  quoteIdentifier,
} from "@/modules/people/deletion-plan";

export type DeletionEmployeeRow = {
  id: number;
  employeeCode: string | null;
  firstName: string;
  lastName: string;
  email: string;
  status: string;
  createdAt: string;
};

export type DeletionAccountRow = {
  id: number;
  email: string;
  role: string;
};

type ForeignKeyRow = {
  table: string;
  from: string;
};

type CountedReference = EmployeeDeletionForeignKey & {
  disposition: EmployeeDeletionReferenceDisposition;
  category: string;
  countFilter: string;
  count: number;
};

/**
 * Scans every foreign key to employees or users and counts the rows that
 * reference this profile, so tables added later are handled fail-closed.
 */
async function countEmployeeReferences(
  d1: D1Database,
  employeeId: number,
): Promise<CountedReference[]> {
  // D1 exposes internal tables in sqlite_master but rejects PRAGMAs on them.
  const tables = await d1
    .prepare(
      "SELECT name FROM sqlite_master WHERE type='table' AND lower(substr(name,1,7))<>'sqlite_' AND lower(substr(name,1,4))<>'_cf_' ORDER BY name",
    )
    .all<{ name: string }>();
  const applicationTables = tables.results;
  if (!applicationTables.length) throw new Error("Missing application schema");
  // Batch the read-only lookups rather than issuing a D1 request per table.
  const foreignKeys = await d1.batch<ForeignKeyRow>(
    applicationTables.map(({ name }) =>
      d1.prepare(`PRAGMA foreign_key_list(${quoteIdentifier(name)})`),
    ),
  );
  const references = new Map<string, EmployeeDeletionForeignKey>();
  for (const [index, { name }] of applicationTables.entries()) {
    for (const reference of foreignKeys[index].results) {
      if (reference.table !== "employees" && reference.table !== "users") {
        continue;
      }
      references.set(`${reference.table}.${name}.${reference.from}`, {
        parent: reference.table,
        table: name,
        column: reference.from,
      });
    }
  }
  const list = [...references.values()];
  if (!list.length) return [];
  const counts = await d1.batch<{ count: number }>(
    list.map((reference) =>
      d1
        .prepare(
          `SELECT COUNT(*) AS count FROM ${quoteIdentifier(reference.table)} WHERE ${employeeReferenceCondition(reference)}${employeeDeletionReferenceCountFilter(reference)}`,
        )
        .bind(employeeId),
    ),
  );
  return list.map((reference, index) => {
    const count = counts[index].results[0]?.count;
    if (count === undefined) throw new Error("Missing dependency count");
    return {
      ...reference,
      disposition: classifyEmployeeDeletionReference(reference),
      category: employeeDeletionReferenceCategory(reference),
      countFilter: employeeDeletionReferenceCountFilter(reference),
      count: Number(count),
    };
  });
}

function outcomes(
  entries: { category: string; count: number }[],
): EmployeeDeletionOutcome[] {
  return summarizeEmployeeDeletionBlockers(entries).map(
    ({ category, count }) => ({ label: category, count }),
  );
}

/**
 * Read-only inventory of everything that decides whether a profile can be
 * permanently deleted, shared by the deletion preview and the DELETE handler.
 */
export async function assessEmployeeDeletion(
  d1: D1Database,
  employeeId: number,
) {
  const employee = await d1
    .prepare(
      "SELECT id,employee_code AS employeeCode,first_name AS firstName,last_name AS lastName,email,status,created_at AS createdAt FROM employees WHERE id=? LIMIT 1",
    )
    .bind(employeeId)
    .first<DeletionEmployeeRow>();
  if (!employee) return null;

  const linkedAccounts = await d1
    .prepare("SELECT id,email,role FROM users WHERE employee_id=?")
    .bind(employeeId)
    .all<DeletionAccountRow>();
  const accounts = linkedAccounts.results ?? [];
  const employeeName = `${employee.firstName} ${employee.lastName}`.trim();

  const configuredProtectedEmails = await getProtectedSuperAdminEmails();
  const protectedEmails = [employee.email, ...accounts.map((a) => a.email)].map(
    (email) => email.trim().toLowerCase(),
  );
  let protectedTarget = protectedEmails.some((email) =>
    configuredProtectedEmails.includes(email),
  );
  for (const account of accounts) {
    if (protectedTarget) break;
    protectedTarget = await isProtectedSuperAdminUserId(account.id);
  }

  const references = await countEmployeeReferences(d1, employeeId);
  const blockingReferences = references.filter(
    (reference) => reference.disposition === "block",
  );
  const blockedReferenceCount = blockingReferences.reduce(
    (total, reference) => total + reference.count,
    0,
  );
  // The dialog lists what the cleanup will touch, counted with its own SQL.
  const values = [employeeId, employee.email];
  const outcomeCounts = await d1.batch<{ count: number }>(
    employeeDeletionOutcomeCounts.map(({ sql }) =>
      d1.prepare(sql).bind(...values.slice(0, highestParameter(sql))),
    ),
  );
  const outcomeEntries = employeeDeletionOutcomeCounts.map(
    ({ label, outcome }, index) => ({
      outcome,
      category: label,
      count: Number(outcomeCounts[index].results[0]?.count ?? 0),
    }),
  );
  const ofOutcome = (outcome: "removed" | "retained") =>
    outcomes(outcomeEntries.filter((entry) => entry.outcome === outcome));

  return {
    employee,
    employeeName,
    accounts,
    protectedTarget,
    blockingReferences,
    blockedReferenceCount,
    blockingRecords: summarizeEmployeeDeletionBlockers(
      blockingReferences.map(({ category, count }) => ({ category, count })),
    ),
    removals: ofOutcome("removed"),
    retained: [
      ...ofOutcome("retained"),
      { label: "Deletion audit record", count: 1 },
    ],
  } as const;
}
