import type { Metadata } from "next";
import { CompanyAssetsWorkspace } from "@/components/assets/CompanyAssetsWorkspace";
import { getAccessPolicy, getCurrentUser } from "@/lib/auth";
import { getEmployeeDirectory, getOrgUnits } from "@/lib/data";
import {
  buildAssetFilterOptions,
  withAssetPlaces,
} from "@/modules/assets/filter-options";
import { getInventoryAssets } from "@/modules/assets/inventory-assets";
import {
  canManageCompanyAssetsAccess,
  getCompanyAssetsAccessGrants,
  hasCompanyAssetsAccess,
} from "@/modules/assets/company-assets-access";
import { canManageInventory } from "@/modules/inventory/domain";
import { getAssetHolderChoices } from "@/modules/inventory/queries";
import {
  canViewInactiveEmployees,
  canViewNotInvitedEmployees,
} from "@/modules/people/directory";

export const metadata: Metadata = { title: "Assets" };
export const dynamic = "force-dynamic";

/**
 * Company assets for HR, super administrators and people granted access;
 * everyone else sees only the assets they hold (reached from their profile).
 */
export default async function AssetsPage({
  searchParams,
}: {
  searchParams: Promise<{
    scope?: string | string[];
    asset?: string | string[];
  }>;
}) {
  const user = await getCurrentUser();
  const [access, companyAccess] = await Promise.all([
    getAccessPolicy(user),
    hasCompanyAssetsAccess(user),
  ]);
  const canManageAccess = canManageCompanyAssetsAccess(user.role);
  const canAssign =
    companyAccess && canManageInventory(user.role, access.manageInventory);
  // Same visibility rules as the people directory: filter choices never list
  // anyone the viewer could not already find on /employees. People who see
  // only their own assets receive no directory at all.
  const [assets, units, people, accessGrants, holders] = await Promise.all([
    getInventoryAssets(user, access, { heldByViewerOnly: !companyAccess }),
    getOrgUnits(),
    companyAccess
      ? getEmployeeDirectory({
          includeInactive: canViewInactiveEmployees(user.role),
          includeNotInvited: canViewNotInvitedEmployees(access),
        })
      : Promise.resolve([]),
    canManageAccess ? getCompanyAssetsAccessGrants() : Promise.resolve([]),
    // Holder choices match /inventory: every employee, inactive ones included.
    canAssign ? getAssetHolderChoices() : Promise.resolve([]),
  ]);
  const choice = (person: {
    id: number;
    firstName: string;
    lastName: string;
    jobTitle: string | null;
  }) => ({
    id: person.id,
    firstName: person.firstName,
    lastName: person.lastName,
    jobTitle: person.jobTitle ?? "",
  });
  // Holder choices for inventory managers and grant choices (current
  // employees) for access managers; sent to nobody else.
  const assignablePeople = holders.map(choice);
  const currentPeople = canManageAccess
    ? people.filter((person) => person.status !== "inactive").map(choice)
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
        photoFileId: person.photoFileId ?? null,
      })),
    ),
    assets,
  );
  const params = await searchParams;
  const unitNames = (type: string) =>
    [
      ...new Set(
        units.filter((unit) => unit.type === type).map((unit) => unit.name),
      ),
    ].sort((a, b) => a.localeCompare(b));
  return (
    <CompanyAssetsWorkspace
      initialAssetId={Number(params.asset) || null}
      orgUnits={
        canAssign
          ? {
              divisions: unitNames("division"),
              departments: unitNames("department"),
            }
          : undefined
      }
      assets={assets}
      currentEmployeeId={user.employeeId ?? null}
      ownAssetsOnly={!companyAccess}
      // The profile's "Manage assets" link opens the Mine tab.
      initialScope={params.scope === "mine" ? "mine" : "company"}
      canAssign={canAssign}
      assignablePeople={assignablePeople}
      pageAccess={
        canManageAccess
          ? { grants: accessGrants, people: currentPeople }
          : undefined
      }
      filterOptions={filterOptions}
    />
  );
}
