/**
 * Actions of the asset window. Like modules/inventory/assignment, each builds
 * SQL statements the route runs in one D1 batch, and every statement repeats
 * its condition so nothing is written unless the action applies.
 */

/** Group names behind the asset categories; see INVENTORY_ASSET_GROUPS. */
export const ASSET_CATEGORY_GROUPS = {
  laptop: "Ноутбук",
  monitor: "Монітор",
  written_off: "Списано",
} as const;

const GROUP_NAMES = Object.values(ASSET_CATEGORY_GROUPS);
const groupMarks = GROUP_NAMES.map(() => "?").join(", ");
/** An active item shown on the assets page. */
const assetCondition = `item.id = ? AND item.active = 1
  AND item.group_id IN (SELECT id FROM inventory_groups WHERE name IN (${groupMarks}))`;

export type AssetFields = {
  sku: string;
  name: string;
  /** Unset keeps the current group (written-off assets stay written off). */
  category?: "laptop" | "monitor";
  description: string;
  serialNumber: string;
  price: string;
  division: string;
  department: string;
  warrantyEnds?: string | null;
  repairHistory: string;
  attributes: { label: string; value: string }[];
};

function detailValues(fields: AssetFields) {
  return [
    fields.serialNumber,
    fields.price,
    fields.division,
    fields.department,
    fields.warrantyEnds ?? null,
    fields.repairHistory,
    JSON.stringify(fields.attributes),
  ];
}

const groupName = (fields: AssetFields) =>
  fields.category ? ASSET_CATEGORY_GROUPS[fields.category] : null;

/** Changes the characteristics only; the holder and stock stay as they are. */
export function assetUpdateStatements(
  itemId: number,
  fields: AssetFields,
  actor: string,
  now: string,
) {
  const condition = [itemId, ...GROUP_NAMES];
  return [
    {
      sql: `UPDATE inventory_items AS item SET sku = ?, name = ?, description = ?,
          group_id = COALESCE((SELECT id FROM inventory_groups WHERE name = ?), group_id),
          serial_number = ?, price = ?, division = ?, department = ?,
          warranty_ends = ?, repair_history = ?, attributes_json = ?,
          updated_by_email = ?, updated_at = ?
        WHERE ${assetCondition}`,
      values: [
        fields.sku,
        fields.name,
        fields.description,
        groupName(fields),
        ...detailValues(fields),
        actor,
        now,
        ...condition,
      ],
    },
    {
      sql: `INSERT INTO inventory_catalog_events
          (entity_type, entity_id, action, details, actor_email, created_at)
        SELECT 'item', item.id, 'updated', item.sku || ': ' || item.name, ?, ?
        FROM inventory_items item WHERE ${assetCondition}`,
      values: [actor, now, ...condition],
    },
  ];
}

/**
 * A new unassigned asset with the given characteristics, taking the unit and
 * storage locations of the source item.
 */
export function assetCopyStatements(
  sourceId: number,
  fields: AssetFields,
  actor: string,
  now: string,
) {
  return [
    {
      sql: `INSERT INTO inventory_items
          (group_id, sku, name, description, unit, active, serial_number, price,
           division, department, warranty_ends, repair_history, attributes_json,
           created_by_email, updated_by_email, created_at, updated_at)
        SELECT COALESCE((SELECT id FROM inventory_groups WHERE name = ?), item.group_id),
          ?, ?, ?, item.unit, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
        FROM inventory_items item WHERE ${assetCondition}`,
      values: [
        groupName(fields),
        fields.sku,
        fields.name,
        fields.description,
        ...detailValues(fields),
        actor,
        actor,
        now,
        now,
        sourceId,
        ...GROUP_NAMES,
      ],
    },
    {
      // Only for the row inserted above: a refused copy has no such stock.
      sql: `INSERT INTO inventory_item_stocks (item_id, location_id, quantity, minimum_quantity)
        SELECT copy.id, stock.location_id, 0, 0
        FROM inventory_items copy
        JOIN inventory_item_stocks stock ON stock.item_id = ?
        JOIN inventory_storage_locations location
          ON location.id = stock.location_id AND location.active = 1
        WHERE copy.sku = ? AND copy.created_at = ?`,
      values: [sourceId, fields.sku, now],
    },
    {
      sql: `INSERT INTO inventory_catalog_events
          (entity_type, entity_id, action, details, actor_email, created_at)
        SELECT 'item', id, 'created', sku || ': ' || name, ?, ?
        FROM inventory_items WHERE sku = ? AND created_at = ?`,
      values: [actor, now, fields.sku, now],
    },
  ];
}

/**
 * Takes the asset back from its holder today. The history row is closed here
 * with today's date, before the holder trigger would date it a day earlier.
 */
export function assetReturnStatements(
  itemId: number,
  today: string,
  actor: string,
  now: string,
  /** Also require a group, so an archive that cannot happen returns nothing. */
  requiredGroup?: string,
) {
  const condition = [
    itemId,
    ...GROUP_NAMES,
    ...(requiredGroup ? [requiredGroup] : []),
  ];
  const held = `${assetCondition} AND item.assigned_employee_id IS NOT NULL${
    requiredGroup
      ? " AND EXISTS (SELECT 1 FROM inventory_groups WHERE name = ?)"
      : ""
  }`;
  return [
    {
      // Catalog history names the holder by employee id only.
      sql: `INSERT INTO inventory_catalog_events
          (entity_type, entity_id, action, details, actor_email, created_at)
        SELECT 'item', item.id, 'returned',
          item.sku || ': employee #' || item.assigned_employee_id, ?, ?
        FROM inventory_items item WHERE ${held}`,
      values: [actor, now, ...condition],
    },
    {
      sql: `UPDATE inventory_item_assignments
        SET status = 'completed', ends_on = MAX(starts_on, ?), updated_at = ?
        WHERE status = 'active'
          AND item_id IN (SELECT item.id FROM inventory_items item WHERE ${held})`,
      values: [today, now, ...condition],
    },
    {
      sql: `UPDATE inventory_items AS item
        SET assigned_employee_id = NULL, assignee_name = '', assigned_since = NULL,
          updated_by_email = ?, updated_at = ?
        WHERE ${held}`,
      values: [actor, now, ...condition],
    },
  ];
}

/**
 * Moves the asset to the written-off group: returns it from its holder and
 * withdraws a planned handover first.
 */
export function assetArchiveStatements(
  itemId: number,
  today: string,
  actor: string,
  now: string,
) {
  const condition = [itemId, ...GROUP_NAMES];
  const archivable = `${assetCondition}
    AND EXISTS (SELECT 1 FROM inventory_groups WHERE name = ?)`;
  const target = ASSET_CATEGORY_GROUPS.written_off;
  return [
    ...assetReturnStatements(itemId, today, actor, now, target),
    {
      sql: `UPDATE inventory_item_assignments
        SET status = 'cancelled', updated_at = ?
        WHERE status = 'scheduled'
          AND item_id IN (SELECT item.id FROM inventory_items item WHERE ${archivable})`,
      values: [now, ...condition, target],
    },
    {
      sql: `INSERT INTO inventory_catalog_events
          (entity_type, entity_id, action, details, actor_email, created_at)
        SELECT 'item', item.id, 'archived', item.sku || ': ' || item.name, ?, ?
        FROM inventory_items item WHERE ${archivable}`,
      values: [actor, now, ...condition, target],
    },
    {
      sql: `UPDATE inventory_items AS item
        SET group_id = (SELECT id FROM inventory_groups WHERE name = ? LIMIT 1),
          updated_by_email = ?, updated_at = ?
        WHERE ${archivable}`,
      values: [target, actor, now, ...condition, target],
    },
  ];
}
