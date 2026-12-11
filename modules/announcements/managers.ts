import { and, asc, eq, ne } from "drizzle-orm";
import { getDb } from "@/db";
import { announcementManagers, announcements, employees } from "@/db/schema";
import type { CurrentUser } from "@/lib/auth";

/** HR and super administrators always manage announcements and grant it. */
export function canGrantAnnouncementManagers(role: string) {
  return role === "super_admin" || role === "hr_admin";
}

/** Editors of every announcement: HR, super admins and admin settings. */
export function canEditAllAnnouncements(
  user: Pick<CurrentUser, "role">,
  access: { manageSettings: boolean },
) {
  return canGrantAnnouncementManagers(user.role) || access.manageSettings;
}

/**
 * Whether the user may create announcements and polls: editors of every
 * announcement, or an individual grant (which covers only their own).
 */
export async function canManageAnnouncements(
  user: Pick<CurrentUser, "role" | "employeeId">,
  access: { manageSettings: boolean },
) {
  if (canEditAllAnnouncements(user, access)) return true;
  if (user.employeeId === null) return false;
  // A deactivated employee keeps the row but not the right.
  const [grant] = await getDb()
    .select({ employeeId: announcementManagers.employeeId })
    .from(announcementManagers)
    .innerJoin(employees, eq(employees.id, announcementManagers.employeeId))
    .where(
      and(
        eq(announcementManagers.employeeId, user.employeeId),
        ne(employees.status, "inactive"),
      ),
    )
    .limit(1);
  return Boolean(grant);
}

/**
 * Whether the user may change this announcement: editors of every
 * announcement, or an active grant holder who created it. One query; the
 * caller need not check canManageAnnouncements first.
 */
export async function canEditAnnouncement(
  user: Pick<CurrentUser, "role" | "employeeId">,
  access: { manageSettings: boolean },
  announcementId: number,
) {
  if (canEditAllAnnouncements(user, access)) return true;
  if (user.employeeId === null || !Number.isInteger(announcementId))
    return false;
  const [own] = await getDb()
    .select({ id: announcements.id })
    .from(announcements)
    .innerJoin(
      announcementManagers,
      eq(announcementManagers.employeeId, announcements.createdByEmployeeId),
    )
    .innerJoin(employees, eq(employees.id, announcementManagers.employeeId))
    .where(
      and(
        eq(announcements.id, announcementId),
        eq(announcements.createdByEmployeeId, user.employeeId),
        ne(employees.status, "inactive"),
      ),
    )
    .limit(1);
  return Boolean(own);
}

export type AnnouncementManagerGrant = {
  employeeId: number;
  firstName: string;
  lastName: string;
  jobTitle: string;
  grantedAt: string;
};

/** Employees with an individual grant; returned to HR and super admins only. */
export async function getAnnouncementManagerGrants(): Promise<
  AnnouncementManagerGrant[]
> {
  const rows = await getDb()
    .select({
      employeeId: announcementManagers.employeeId,
      firstName: employees.firstName,
      lastName: employees.lastName,
      jobTitle: employees.jobTitle,
      grantedAt: announcementManagers.grantedAt,
    })
    .from(announcementManagers)
    .innerJoin(employees, eq(employees.id, announcementManagers.employeeId))
    .orderBy(asc(employees.firstName), asc(employees.lastName));
  return rows.map((row) => ({ ...row, jobTitle: row.jobTitle ?? "" }));
}
