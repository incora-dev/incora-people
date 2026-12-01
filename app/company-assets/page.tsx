import type { Metadata } from "next";
import { CompanyAssetsWorkspace } from "@/components/assets/CompanyAssetsWorkspace";
import { getAccessPolicy, getCurrentUser } from "@/lib/auth";
import { getEmployeeDirectory, getOrgUnits } from "@/lib/data";
import {
  buildAssetFilterOptions,
  withAssetPlaces,
} from "@/modules/assets/filter-options";
import { getInventoryAssets } from "@/modules/assets/inventory-assets";
import { canManageInventory } from "@/modules/inventory/domain";
import {
  canViewInactiveEmployees,
  canViewNotInvitedEmployees,
} from "@/modules/people/directory";

export const metadata: Metadata = { title: "Assets" };
export const dynamic = "force-dynamic";

export default async function CompanyAssetsPage() {
  const user = await getCurrentUser();
  const access = await getAccessPolicy(user);
  // Same visibility rules as the people directory: filter choices never list
  // anyone the viewer could not already find on /employees.
  const [assets, units, people] = await Promise.all([
    getInventoryAssets(user, access),
    getOrgUnits(),
    getEmployeeDirectory({
      includeInactive: canViewInactiveEmployees(user.role),
      includeNotInvited: canViewNotInvitedEmployees(access),
    }),
  ]);
  const canAssign =
    canManageInventory(user.role, access.manageInventory) && !user.isPreview;
  // Holder choices: current employees only, sent to inventory managers only.
  const assignablePeople = canAssign
    ? people
        .filter((person) => person.status !== "inactive")
        .map((person) => ({
          id: person.id,
          firstName: person.firstName,
          lastName: person.lastName,
          jobTitle: person.jobTitle ?? "",
        }))
    : [];
  const filterOptions = withAssetPlaces(
    buildAssetFilterOptions(
      units,
      people.map((person) => ({
        id: person.id,
        firstName: person.firstName,
        lastName: person.lastName,
        jobTitle: person.jobTitle,
        location: person.location,
        photoFileId: user.isPreview ? null : (person.photoFileId ?? null),
      })),
    ),
    assets,
  );
  return (
    <CompanyAssetsWorkspace
      assets={assets}
      currentEmployeeId={user.employeeId ?? null}
      canAssign={canAssign}
      assignablePeople={assignablePeople}
      filterOptions={filterOptions}
    />
  );
}
