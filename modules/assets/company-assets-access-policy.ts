/** HR and super administrators always see the assets page and manage access. */
export function canManageCompanyAssetsAccess(role: string) {
  return role === "super_admin" || role === "hr_admin";
}
