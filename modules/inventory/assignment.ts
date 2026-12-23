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
 * An active item of an assignable group, handed to an existing employee,
 * active or not. Both statements repeat the condition, so the event row is
 * written only when the update applies.
 */
const assignableCondition = `item.id = ? AND item.active = 1
  AND item.group_id IN (SELECT id FROM inventory_groups WHERE name IN (${ASSIGNABLE_INVENTORY_GROUPS.map(() => "?").join(", ")}))
  AND EXISTS (SELECT 1 FROM employees WHERE id = ?)`;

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

export type AssignmentEdit = {
  itemId: number;
  assignmentId: number;
  startsOn: string;
  /** Return date; only a past (completed) handover has one. */
  endsOn?: string;
};

// A handover that happened (current or past, not planned or cancelled) of an
// active laptop or monitor; written-off items keep their history as it is.
const recordedAssignment = `assignment.id = ? AND assignment.item_id = ?
  AND assignment.status IN ('active', 'completed')
  AND assignment.item_id IN (SELECT item.id FROM inventory_items item
    WHERE item.active = 1 AND item.group_id IN (SELECT id FROM inventory_groups
      WHERE name IN (${ASSIGNABLE_INVENTORY_GROUPS.map(() => "?").join(", ")})))`;

const recordedMatch = (assignmentId: number, itemId: number) => [
  assignmentId,
  itemId,
  ...ASSIGNABLE_INVENTORY_GROUPS,
];

// No other current or past handover of the item may share a day with the
// edited one (an open end runs to today and on). Touching ends are allowed.
const noOverlap = `NOT EXISTS (
  SELECT 1 FROM inventory_item_assignments other
  WHERE other.item_id = assignment.item_id AND other.id <> assignment.id
    AND other.status IN ('active', 'completed')
    AND COALESCE(other.starts_on, '0000-01-01') < COALESCE(?, '9999-12-31')
    AND COALESCE(other.ends_on, '9999-12-31') > ?)`;

/**
 * Corrects the dates of a current or past handover. A current one also moves
 * the item's "assigned since" date. A return date only fits a past handover
 * and cannot come before its issue date.
 */
export function assignmentUpdateStatements(
  edit: AssignmentEdit,
  actor: string,
  now: string,
) {
  const endsOn = edit.endsOn ?? null;
  const match = recordedMatch(edit.assignmentId, edit.itemId);
  return [
    {
      sql: `UPDATE inventory_item_assignments AS assignment
        SET starts_on = ?, ends_on = ?, updated_at = ?
        WHERE ${recordedAssignment}
          AND (CASE assignment.status WHEN 'active' THEN ? IS NULL
            ELSE ? IS NOT NULL AND ? >= ? END)
          AND ${noOverlap}`,
      values: [
        edit.startsOn,
        endsOn,
        now,
        ...match,
        endsOn,
        endsOn,
        endsOn,
        edit.startsOn,
        endsOn,
        edit.startsOn,
      ],
    },
    {
      sql: `UPDATE inventory_items AS item
        SET assigned_since = ?, updated_by_email = ?, updated_at = ?
        WHERE item.id = ? AND EXISTS (
          SELECT 1 FROM inventory_item_assignments assignment
          WHERE assignment.id = ? AND assignment.item_id = item.id
            AND assignment.status = 'active' AND assignment.starts_on = ?)`,
      values: [
        edit.startsOn,
        actor,
        now,
        edit.itemId,
        edit.assignmentId,
        edit.startsOn,
      ],
    },
    {
      // Catalog history names the holder by employee id only.
      sql: `INSERT INTO inventory_catalog_events
          (entity_type, entity_id, action, details, actor_email, created_at)
        SELECT 'item', assignment.item_id, 'assignment_updated',
          item.sku || ': employee #' || COALESCE(assignment.employee_id, '?') || ' '
            || assignment.starts_on || COALESCE(' – ' || assignment.ends_on, ''), ?, ?
        FROM inventory_item_assignments assignment
        JOIN inventory_items item ON item.id = assignment.item_id
        WHERE ${recordedAssignment} AND assignment.updated_at = ?`,
      values: [actor, now, ...match, now],
    },
  ];
}

/**
 * Deletes a handover recorded by mistake. Deleting the current one also takes
 * the item from its holder; the holder trigger closes the row first, then it
 * is removed, so no "returned" history is left behind.
 */
export function assignmentDeleteStatements(
  target: { itemId: number; assignmentId: number },
  actor: string,
  now: string,
) {
  const match = recordedMatch(target.assignmentId, target.itemId);
  return [
    {
      sql: `INSERT INTO inventory_catalog_events
          (entity_type, entity_id, action, details, actor_email, created_at)
        SELECT 'item', assignment.item_id, 'assignment_deleted',
          item.sku || ': employee #' || COALESCE(assignment.employee_id, '?') || ' '
            || COALESCE(assignment.starts_on, '') || COALESCE(' – ' || assignment.ends_on, ''), ?, ?
        FROM inventory_item_assignments assignment
        JOIN inventory_items item ON item.id = assignment.item_id
        WHERE ${recordedAssignment}`,
      values: [actor, now, ...match],
    },
    {
      sql: `UPDATE inventory_items AS item
        SET assigned_employee_id = NULL, assignee_name = '', assigned_since = NULL,
          updated_by_email = ?, updated_at = ?
        WHERE item.id = ? AND EXISTS (
          SELECT 1 FROM inventory_item_assignments assignment
          WHERE assignment.id = ? AND assignment.item_id = item.id
            AND assignment.status = 'active')`,
      values: [actor, now, target.itemId, target.assignmentId],
    },
    {
      sql: `DELETE FROM inventory_item_assignments AS assignment
        WHERE ${recordedAssignment}`,
      values: match,
    },
  ];
}
