// Both ids must be set: an unlinked account (null) is nobody's manager.
export function isDirectManagerOf(
  viewerEmployeeId: number | null,
  managerId: number | null,
) {
  return viewerEmployeeId !== null && viewerEmployeeId === managerId;
}

// Which optional profile tabs a viewer gets. Personal and Work are
// always shown; Assets are hidden only in the colleague view.
export function getProfileTabAccess(viewer: {
  isSelf: boolean;
  isDirectManager: boolean;
  organizationScope: boolean;
  canViewSensitive: boolean;
  approveTime: boolean;
}) {
  const all = viewer.isSelf || viewer.organizationScope;
  return {
    compensation: all && viewer.canViewSensitive,
    leave: all || viewer.isDirectManager,
    time: all || (viewer.isDirectManager && viewer.approveTime),
    documents: all && viewer.canViewSensitive,
  };
}
