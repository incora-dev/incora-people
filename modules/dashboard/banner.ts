import { desc, eq, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { storedFiles } from "@/db/schema";
import type { CurrentUser } from "@/lib/auth";
import { isFileScanAvailable } from "@/modules/files/scanning";

/** Only Super Admin and HR Admin upload, replace and remove the home banner. */
export function canManageHomeBanner(user: Pick<CurrentUser, "role">) {
  return user.role === "super_admin" || user.role === "hr_admin";
}

/** Every banner file, newest first. */
export async function getHomeBannerFiles() {
  return (
    getDb()
      .select({ id: storedFiles.id, scanStatus: storedFiles.scanStatus })
      .from(storedFiles)
      .where(eq(storedFiles.kind, "home_banner"))
      // rowid follows insert order; created_at has only second precision.
      .orderBy(desc(sql`${storedFiles}.rowid`))
  );
}

/** The banner shown: the newest one that has passed the file scan, if required. */
export function shownHomeBanner(files: { id: string; scanStatus: string }[]) {
  return files.find((file) => isFileScanAvailable(file.scanStatus)) ?? null;
}
