import { desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { storedFiles } from "@/db/schema";
import type { CurrentUser } from "@/lib/auth";

/** Only Super Admin and HR Admin upload, replace and remove the home banner. */
export function canManageHomeBanner(user: Pick<CurrentUser, "role">) {
  return user.role === "super_admin" || user.role === "hr_admin";
}

/** Every banner file, newest first; the first one is shown. */
export async function getHomeBannerFileIds() {
  const rows = await getDb()
    .select({ id: storedFiles.id })
    .from(storedFiles)
    .where(eq(storedFiles.kind, "home_banner"))
    .orderBy(desc(storedFiles.createdAt));
  return rows.map((row) => row.id);
}
