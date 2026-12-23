import { asc, eq, inArray, or } from "drizzle-orm";
import { getD1, getDb } from "@/db";
import { assetEvents, companyAssets, employees } from "@/db/schema";
import type { AccessPolicy, CurrentUser } from "@/lib/auth";
import { INVENTORY_ASSET_GROUPS } from "@/modules/assets/inventory-assets";
import { ASSIGNABLE_INVENTORY_GROUPS } from "@/modules/inventory/assignment";

export async function getAssetsWorkspaceData(
  user: CurrentUser,
  access: AccessPolicy,
) {
  const db = getDb();
  const canManage = access.managePeople;
  const scope = canManage
    ? undefined
    : user.role === "manager"
      ? or(
          eq(companyAssets.assignedEmployeeId, user.employeeId ?? -1),
          eq(employees.managerId, user.employeeId ?? -1),
        )
      : eq(companyAssets.assignedEmployeeId, user.employeeId ?? -1);
  const [assets, people] = await Promise.all([
    db
      .select({
        id: companyAssets.id,
        name: companyAssets.name,
        assetTag: companyAssets.assetTag,
        category: companyAssets.category,
        status: companyAssets.status,
        assignedEmployeeId: companyAssets.assignedEmployeeId,
        assigneeFirstName: employees.firstName,
        assigneeLastName: employees.lastName,
        serialNumber: companyAssets.serialNumber,
        note: companyAssets.note,
      })
      .from(companyAssets)
      .leftJoin(employees, eq(companyAssets.assignedEmployeeId, employees.id))
      .where(scope)
      .orderBy(asc(companyAssets.status), asc(companyAssets.name)),
    canManage
      ? db
          .select({
            id: employees.id,
            firstName: employees.firstName,
            lastName: employees.lastName,
          })
          .from(employees)
          // Newcomers can receive equipment before their invitation is sent;
          // see isActiveEmployee in app/api/assets/route.ts.
          .where(eq(employees.status, "active"))
          .orderBy(asc(employees.firstName), asc(employees.lastName))
      : Promise.resolve([]),
  ]);
  const assetIds = assets.map((asset) => asset.id);
  const events = assetIds.length
    ? await db
        .select({
          assetId: assetEvents.assetId,
          eventType: assetEvents.eventType,
          createdAt: assetEvents.createdAt,
        })
        .from(assetEvents)
        .where(inArray(assetEvents.assetId, assetIds))
        .orderBy(asc(assetEvents.assetId), asc(assetEvents.createdAt))
    : [];
  return {
    assets: assets.map((asset) => ({
      ...asset,
      serialNumber: canManage ? asset.serialNumber : "",
      note: canManage ? asset.note : "",
      latestEvent:
        events.filter((event) => event.assetId === asset.id).at(-1) ?? null,
    })),
    people,
  };
}

/**
 * Assets on the employee's profile: what they hold now, then what they
 * handed back, newest return first. No serials or notes: the tab shows none.
 */
export async function getEmployeeAssets(employeeId: number) {
  const assets = await getDb()
    .select({
      id: companyAssets.id,
      name: companyAssets.name,
      assetTag: companyAssets.assetTag,
      category: companyAssets.category,
      status: companyAssets.status,
    })
    .from(companyAssets)
    .where(eq(companyAssets.assignedEmployeeId, employeeId))
    .orderBy(asc(companyAssets.name));
  // Office inventory items, as listed on /assets.
  const groups = Object.keys(INVENTORY_ASSET_GROUPS);
  const groupList = groups.map(() => "?").join(", ");
  const inventory = await getD1()
    .prepare(
      // A compound SELECT cannot ORDER BY an expression, hence the wrapper.
      `SELECT * FROM (
      SELECT item.id, item.name, item.sku AS assetTag, grp.name AS groupName,
        COALESCE(NULLIF(item.assigned_since, ''), (
          SELECT current.starts_on FROM inventory_item_assignments current
          WHERE current.item_id = item.id AND current.status = 'active'
        )) AS issuedOn, NULL AS returnedOn, (
          SELECT current.id FROM inventory_item_assignments current
          WHERE current.item_id = item.id AND current.status = 'active'
        ) AS assignmentId
      FROM inventory_items item
      JOIN inventory_groups grp ON grp.id = item.group_id
      WHERE item.active = 1 AND item.assigned_employee_id = ?
        AND grp.name IN (${groupList})
      UNION ALL
      SELECT item.id, item.name, item.sku, grp.name,
        assignment.starts_on, assignment.ends_on, assignment.id
      FROM inventory_item_assignments assignment
      JOIN inventory_items item ON item.id = assignment.item_id
      JOIN inventory_groups grp ON grp.id = item.group_id
      WHERE assignment.employee_id = ? AND assignment.status = 'completed'
        AND grp.name IN (${groupList}))
      ORDER BY returnedOn IS NOT NULL, returnedOn DESC, name`,
    )
    .bind(employeeId, ...groups, employeeId, ...groups)
    .all<{
      id: number;
      name: string;
      assetTag: string;
      groupName: keyof typeof INVENTORY_ASSET_GROUPS;
      issuedOn: string | null;
      returnedOn: string | null;
      /** The handover the row shows; null for legacy register rows. */
      assignmentId: number | null;
    }>();
  return [
    // Legacy register: no dated handover history.
    ...assets.map((asset) => ({
      ...asset,
      issuedOn: null,
      returnedOn: null,
      assignmentId: null,
    })),
    ...(inventory.results ?? []).map(({ groupName, ...item }) => ({
      ...item,
      category: INVENTORY_ASSET_GROUPS[groupName],
      status: item.returnedOn ? "returned" : "assigned",
    })),
  ];
}

/**
 * Laptops and monitors nobody holds, for the profile's assign dialog, with
 * the date and id of a planned handover when there is one.
 */
export async function getUnassignedAssets() {
  const result = await getD1()
    .prepare(
      `SELECT item.id, item.name, item.sku AS assetTag,
        plan.id AS planId, plan.starts_on AS plannedOn
      FROM inventory_items item
      JOIN inventory_groups grp ON grp.id = item.group_id
      LEFT JOIN inventory_item_assignments plan
        ON plan.item_id = item.id AND plan.status = 'scheduled'
      WHERE item.active = 1 AND item.assigned_employee_id IS NULL
        AND grp.name IN (${ASSIGNABLE_INVENTORY_GROUPS.map(() => "?").join(", ")})
      ORDER BY item.name, item.sku`,
    )
    .bind(...ASSIGNABLE_INVENTORY_GROUPS)
    .all<{
      id: number;
      name: string;
      assetTag: string;
      planId: number | null;
      plannedOn: string | null;
    }>();
  return result.results ?? [];
}
