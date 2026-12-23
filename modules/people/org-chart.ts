type OrgRow = { id: number; managerId: number | null; status: string };

/**
 * Leaves terminated employees out of the org chart. Their reports move up
 * to the nearest manager who is still active, so no branch breaks off.
 */
export function withoutTerminated<Row extends OrgRow>(rows: Row[]): Row[] {
  const byId = new Map(rows.map((row) => [row.id, row]));
  const activeManager = (managerId: number | null) => {
    const seen = new Set<number>();
    let manager = managerId === null ? undefined : byId.get(managerId);
    // `seen` guards against a reporting loop in the data.
    while (manager?.status === "inactive" && !seen.has(manager.id)) {
      seen.add(manager.id);
      manager =
        manager.managerId === null ? undefined : byId.get(manager.managerId);
    }
    return manager && manager.status !== "inactive" ? manager.id : null;
  };
  return rows
    .filter((row) => row.status !== "inactive")
    .map((row) => {
      const managerId = byId.has(row.managerId ?? -1)
        ? activeManager(row.managerId)
        : row.managerId;
      return managerId === row.managerId ? row : { ...row, managerId };
    });
}
