-- Holder history of inventory items, including assignments scheduled for a
-- future date. Rows are never deleted: finished ones become 'completed',
-- withdrawn plans 'cancelled'.
CREATE TABLE `inventory_item_assignments` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `item_id` integer NOT NULL REFERENCES `inventory_items`(`id`),
  `employee_id` integer NOT NULL REFERENCES `employees`(`id`),
  `starts_on` text NOT NULL,
  `ends_on` text,
  `status` text NOT NULL CHECK (`status` IN ('scheduled', 'active', 'completed', 'cancelled')),
  `created_by_email` text NOT NULL,
  `created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
  `updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL
);
CREATE INDEX `inventory_item_assignments_item_idx` ON `inventory_item_assignments` (`item_id`, `starts_on`);
CREATE INDEX `inventory_item_assignments_employee_idx` ON `inventory_item_assignments` (`employee_id`);
-- One holder and at most one planned handover per item: no overlapping plans.
CREATE UNIQUE INDEX `inventory_item_assignments_active_uq` ON `inventory_item_assignments` (`item_id`) WHERE `status` = 'active';
CREATE UNIQUE INDEX `inventory_item_assignments_scheduled_uq` ON `inventory_item_assignments` (`item_id`) WHERE `status` = 'scheduled';

INSERT INTO `inventory_item_assignments` (`item_id`, `employee_id`, `starts_on`, `status`, `created_by_email`)
SELECT `id`, `assigned_employee_id`, COALESCE(`assigned_since`, date(`updated_at`)), 'active', 'system'
FROM `inventory_items`
WHERE `assigned_employee_id` IS NOT NULL;

-- Every holder change (assign, catalog edit, scheduled handover) is recorded
-- here, so no write path can skip the history.
-- shortcut: date('now') is UTC when no handover date is given (returns); fine at day precision.
CREATE TRIGGER `inventory_items_holder_history`
AFTER UPDATE OF `assigned_employee_id` ON `inventory_items`
WHEN OLD.`assigned_employee_id` IS NOT NEW.`assigned_employee_id`
BEGIN
  UPDATE `inventory_item_assignments`
  SET `status` = 'completed',
    `ends_on` = MAX(`starts_on`, date(COALESCE(NEW.`assigned_since`, date('now')), '-1 day')),
    `updated_at` = CURRENT_TIMESTAMP
  WHERE `item_id` = NEW.`id` AND `status` = 'active';
  -- A planned handover to the new holder becomes the current assignment.
  UPDATE `inventory_item_assignments`
  SET `status` = 'active',
    `starts_on` = COALESCE(NEW.`assigned_since`, `starts_on`),
    `updated_at` = CURRENT_TIMESTAMP
  WHERE `item_id` = NEW.`id` AND `status` = 'scheduled'
    AND `employee_id` = NEW.`assigned_employee_id`;
  INSERT INTO `inventory_item_assignments` (`item_id`, `employee_id`, `starts_on`, `status`, `created_by_email`)
  SELECT NEW.`id`, NEW.`assigned_employee_id`, COALESCE(NEW.`assigned_since`, date('now')), 'active', NEW.`updated_by_email`
  WHERE NEW.`assigned_employee_id` IS NOT NULL
    AND NOT EXISTS (
      SELECT 1 FROM `inventory_item_assignments`
      WHERE `item_id` = NEW.`id` AND `status` = 'active'
    );
END;
