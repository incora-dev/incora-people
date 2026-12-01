/**
 * Inventory groups whose items can be handed over to an employee from the
 * company assets page. Written-off equipment and consumables are excluded.
 * Keep in step with INVENTORY_ASSET_GROUPS in modules/assets/inventory-assets.
 */
export const ASSIGNABLE_INVENTORY_GROUPS = ["Ноутбук", "Монітор"] as const;

export type InventoryAssignment = {
  itemId: number;
  assignedEmployeeId: number;
  assignedSince: string;
};

/**
 * An active item of an assignable group, handed to an employee who has not
 * left. Both statements repeat the condition, so the event row is written
 * only when the update applies, and a holder deactivated after validation is
 * still refused.
 */
const assignableCondition = `item.id = ? AND item.active = 1
  AND item.group_id IN (SELECT id FROM inventory_groups WHERE name IN (${ASSIGNABLE_INVENTORY_GROUPS.map(() => "?").join(", ")}))
  AND EXISTS (SELECT 1 FROM employees WHERE id = ? AND status <> 'inactive')`;

const updateSql = `UPDATE inventory_items AS item
  SET assigned_employee_id = ?, assignee_name = '', assigned_since = ?,
    updated_by_email = ?, updated_at = ?
  WHERE ${assignableCondition}`;

// Catalog history is readable beyond inventory managers and immutable, so
// the event names the holder by employee id only, never by name.
const eventSql = `INSERT INTO inventory_catalog_events
    (entity_type, entity_id, action, details, actor_email, created_at)
  SELECT 'item', item.id, 'assigned',
    item.sku || ': employee #' || CAST(? AS INTEGER) || ' since ' || ?, ?, ?
  FROM inventory_items item
  WHERE ${assignableCondition}`;

export function inventoryAssignmentStatements(
  assignment: InventoryAssignment,
  actor: string,
  now: string,
) {
  const condition = [
    assignment.itemId,
    ...ASSIGNABLE_INVENTORY_GROUPS,
    assignment.assignedEmployeeId,
  ];
  return [
    {
      sql: updateSql,
      values: [
        assignment.assignedEmployeeId,
        assignment.assignedSince,
        actor,
        now,
        ...condition,
      ],
    },
    {
      sql: eventSql,
      values: [
        assignment.assignedEmployeeId,
        assignment.assignedSince,
        actor,
        now,
        ...condition,
      ],
    },
  ] as const;
}
