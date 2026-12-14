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

export type ScheduledInventoryAssignment = InventoryAssignment & {
  /** Set to change a planned handover instead of adding one. */
  assignmentId?: number;
};

/**
 * Plans a handover for a future date. The unique index on scheduled rows
 * refuses a second plan for the same item; the holder stays as is until the
 * date (see activateDueInventoryAssignments).
 */
export function scheduledAssignmentStatement(
  assignment: ScheduledInventoryAssignment,
  actor: string,
  now: string,
) {
  const condition = [
    assignment.itemId,
    ...ASSIGNABLE_INVENTORY_GROUPS,
    assignment.assignedEmployeeId,
  ];
  if (assignment.assignmentId)
    return {
      sql: `UPDATE inventory_item_assignments
        SET employee_id = ?, starts_on = ?, updated_at = ?
        WHERE id = ? AND status = 'scheduled'
          AND item_id IN (SELECT item.id FROM inventory_items item WHERE ${assignableCondition})`,
      values: [
        assignment.assignedEmployeeId,
        assignment.assignedSince,
        now,
        assignment.assignmentId,
        ...condition,
      ],
    };
  return {
    sql: `INSERT INTO inventory_item_assignments
        (item_id, employee_id, starts_on, status, created_by_email, created_at, updated_at)
      SELECT item.id, ?, ?, 'scheduled', ?, ?, ?
      FROM inventory_items item
      WHERE ${assignableCondition}`,
    values: [
      assignment.assignedEmployeeId,
      assignment.assignedSince,
      actor,
      now,
      now,
      ...condition,
    ],
  };
}

export const cancelScheduledAssignmentSql = `UPDATE inventory_item_assignments
  SET status = 'cancelled', updated_at = ?
  WHERE id = ? AND item_id = ? AND status = 'scheduled'`;

/**
 * Hands over every item whose planned date has come, as item.assign would,
 * then cancels plans that can no longer happen (item written off, employee
 * left). Run by the worker's cron; repeated runs change nothing.
 */
export function dueAssignmentStatements(today: string, now: string) {
  const due = `FROM inventory_item_assignments plan
    JOIN inventory_items item ON item.id = plan.item_id
    WHERE plan.status = 'scheduled' AND plan.starts_on <= ?
      AND item.active = 1
      AND item.assigned_employee_id IS NOT plan.employee_id
      AND item.group_id IN (SELECT id FROM inventory_groups WHERE name IN (${ASSIGNABLE_INVENTORY_GROUPS.map(() => "?").join(", ")}))
      AND EXISTS (SELECT 1 FROM employees WHERE id = plan.employee_id AND status <> 'inactive')`;
  const dueValues = [today, ...ASSIGNABLE_INVENTORY_GROUPS];
  return [
    {
      sql: `INSERT INTO inventory_catalog_events
          (entity_type, entity_id, action, details, actor_email, created_at)
        SELECT 'item', item.id, 'assigned',
          item.sku || ': employee #' || plan.employee_id || ' since ' || plan.starts_on,
          plan.created_by_email, ?
        ${due}`,
      values: [now, ...dueValues],
    },
    {
      // The holder-history trigger turns the plan into the current assignment.
      sql: `UPDATE inventory_items AS target
        SET assigned_employee_id = planned.employee_id, assignee_name = '',
          assigned_since = planned.starts_on,
          updated_by_email = planned.created_by_email, updated_at = ?
        FROM (SELECT plan.item_id, plan.employee_id, plan.starts_on, plan.created_by_email ${due}) AS planned
        WHERE target.id = planned.item_id`,
      values: [now, ...dueValues],
    },
    {
      sql: `UPDATE inventory_item_assignments
        SET status = 'cancelled', updated_at = ?
        WHERE status = 'scheduled' AND starts_on <= ?`,
      values: [now, today],
    },
  ] as const;
}
