// Who may add, edit or delete an employee's profile records.
// HR administrators manage every kind on every profile. An employee fills
// in their own skills, education and certificates, and changes only the
// records they created themselves; every other kind (contacts, dependants,
// experience, compensation) stays with HR.
export const selfServiceProfileRecordKinds = [
  "skill",
  "education",
  "certification",
] as const;

export function isSelfServiceProfileRecordKind(kind: string) {
  return (selfServiceProfileRecordKinds as readonly string[]).includes(kind);
}

// Both ids must be set: an account without an employee (null) owns no
// profile.
export function isOwnProfile(
  viewerEmployeeId: number | null | undefined,
  employeeId: number,
) {
  return viewerEmployeeId != null && viewerEmployeeId === employeeId;
}

/** May the viewer reach this profile's records at all (any kind)? */
export function canOpenProfileRecords(viewer: {
  managePeople: boolean;
  viewerEmployeeId: number | null | undefined;
  employeeId: number;
}) {
  return (
    viewer.managePeople ||
    isOwnProfile(viewer.viewerEmployeeId, viewer.employeeId)
  );
}

/** May the viewer add, edit or delete this record? A new one is their own. */
export function canChangeProfileRecord(viewer: {
  managePeople: boolean;
  viewerEmployeeId: number | null | undefined;
  employeeId: number;
  kind: string;
  createdByOwner: boolean;
}) {
  if (viewer.managePeople) return true;
  return (
    viewer.createdByOwner &&
    isOwnProfile(viewer.viewerEmployeeId, viewer.employeeId) &&
    isSelfServiceProfileRecordKind(viewer.kind)
  );
}
