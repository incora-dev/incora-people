import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { asc, ne } from "drizzle-orm";
import { getDb } from "@/db";
import { employees } from "@/db/schema";
import { InventoryWorkspace } from "@/components/inventory/InventoryWorkspace";
import {
  getAccessPolicy,
  getCurrentUser,
  hasOrganizationScope,
} from "@/lib/auth";
import { getOfficeInventory } from "@/modules/inventory/queries";
import { canManageInventory } from "@/modules/inventory/domain";
import { getOrgUnits } from "@/lib/data";

export const metadata: Metadata = { title: "Office inventory" };
export const dynamic = "force-dynamic";

export default async function InventoryPage() {
  const user = await getCurrentUser();
  const access = await getAccessPolicy(user);
  const canManage = canManageInventory(user.role, access.manageInventory);
  if (!hasOrganizationScope(user) && !canManage) redirect("/");
  const showAssetForm = canManage;
  const [initialData, people, units] = await Promise.all([
    getOfficeInventory(canManage, undefined, canManage),
    // Holder choices for the item form; only inventory managers receive them.
    canManage
      ? getDb()
          .select({
            id: employees.id,
            firstName: employees.firstName,
            lastName: employees.lastName,
          })
          .from(employees)
          .where(ne(employees.status, "inactive"))
          .orderBy(asc(employees.firstName), asc(employees.lastName))
      : Promise.resolve([]),
    showAssetForm ? getOrgUnits() : Promise.resolve([]),
  ]);
  const unitNames = (type: string) =>
    [
      ...new Set(
        units.filter((unit) => unit.type === type).map((unit) => unit.name),
      ),
    ].sort((a, b) => a.localeCompare(b));
  return (
    <InventoryWorkspace
      initialData={initialData}
      canManage={canManage}
      isSuperAdmin={user.role === "super_admin"}
      people={people}
      orgUnits={{
        divisions: unitNames("division"),
        departments: unitNames("department"),
      }}
    />
  );
}
