import { asc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { assetPageAccess, employees } from "@/db/schema";
import type { CurrentUser } from "@/lib/auth";
import { canManageCompanyAssetsAccess } from "@/modules/assets/company-assets-access-policy";

export { canManageCompanyAssetsAccess };

/** Whether the user sees all company assets, not only their own. */
export async function hasCompanyAssetsAccess(
  user: Pick<CurrentUser, "role" | "employeeId">,
) {
  if (canManageCompanyAssetsAccess(user.role)) return true;
  if (user.employeeId === null) return false;
  const [grant] = await getDb()
    .select({ employeeId: assetPageAccess.employeeId })
    .from(assetPageAccess)
    .where(eq(assetPageAccess.employeeId, user.employeeId))
    .limit(1);
  return Boolean(grant);
}

export type CompanyAssetsAccessGrant = {
  employeeId: number;
  firstName: string;
  lastName: string;
  jobTitle: string;
  grantedAt: string;
};

/** Employees with an individual grant; returned to access managers only. */
export async function getCompanyAssetsAccessGrants(): Promise<
  CompanyAssetsAccessGrant[]
> {
  const rows = await getDb()
    .select({
      employeeId: assetPageAccess.employeeId,
      firstName: employees.firstName,
      lastName: employees.lastName,
      jobTitle: employees.jobTitle,
      grantedAt: assetPageAccess.grantedAt,
    })
    .from(assetPageAccess)
    .innerJoin(employees, eq(employees.id, assetPageAccess.employeeId))
    .orderBy(asc(employees.firstName), asc(employees.lastName));
  return rows.map((row) => ({ ...row, jobTitle: row.jobTitle ?? "" }));
}
