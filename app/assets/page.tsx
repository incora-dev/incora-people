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
  searchParams: Promise<{ scope?: string | string[] }>;
}) {
  const user = await getCurrentUser();
  const [access, companyAccess] = await Promise.all([
    getAccessPolicy(user),
    hasCompanyAssetsAccess(user),
  ]);
  const canManageAccess =
    canManageCompanyAssetsAccess(user.role) && !user.isPreview;
  // Same visibility rules as the people directory: filter choices never list
  // anyone the viewer could not already find on /employees. People who see
  // only their own assets receive no directory at all.
  const [assets, units, people, accessGrants] = await Promise.all([
    getInventoryAssets(user, access, { heldByViewerOnly: !companyAccess }),
    getOrgUnits(),
    companyAccess
      ? getEmployeeDirectory({
          includeInactive: canViewInactiveEmployees(user.role),
          includeNotInvited: canViewNotInvitedEmployees(access),
        })
      : Promise.resolve([]),
    canManageAccess ? getCompanyAssetsAccessGrants() : Promise.resolve([]),
  ]);
  const canAssign =
    companyAccess &&
    canManageInventory(user.role, access.manageInventory) &&
    !user.isPreview;
  // Current employees: holder choices for inventory managers and grant
  // choices for access managers; sent to nobody else.
  const currentPeople =
    canAssign || canManageAccess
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
      ownAssetsOnly={!companyAccess}
      // The profile's "Manage assets" link opens the Mine tab.
      initialScope={(await searchParams).scope === "mine" ? "mine" : "company"}
      canAssign={canAssign}
      assignablePeople={canAssign ? currentPeople : []}
      pageAccess={
        canManageAccess
          ? { grants: accessGrants, people: currentPeople }
          : undefined
      }
      filterOptions={filterOptions}
    />
  );
}
