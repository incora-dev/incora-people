-- Assignment history may name a past holder who has no employee record
-- (holder_name instead of employee_id), with an unknown start date. Such
-- people are never the current holder: text holders imported earlier move
-- into history and their items become unassigned.
PRAGMA defer_foreign_keys = true;

-- The holder trigger names this table; drop it while the table is rebuilt.
DROP TRIGGER `inventory_items_holder_history`;

CREATE TABLE `inventory_item_assignments_new` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `item_id` integer NOT NULL REFERENCES `inventory_items`(`id`),
  `employee_id` integer REFERENCES `employees`(`id`),
  `holder_name` text DEFAULT '' NOT NULL,
  `starts_on` text,
  `ends_on` text,
  `status` text NOT NULL CHECK (`status` IN ('scheduled', 'active', 'completed', 'cancelled')),
  `created_by_email` text NOT NULL,
  `created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
  `updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
  -- Exactly one of employee and name; only employees hold or are planned.
  CHECK ((`employee_id` IS NULL) <> (`holder_name` = '')),
  CHECK (`employee_id` IS NOT NULL OR `status` = 'completed'),
  CHECK (`employee_id` IS NULL OR `starts_on` IS NOT NULL)
);
INSERT INTO `inventory_item_assignments_new`
  (`id`, `item_id`, `employee_id`, `starts_on`, `ends_on`, `status`, `created_by_email`, `created_at`, `updated_at`)
SELECT `id`, `item_id`, `employee_id`, `starts_on`, `ends_on`, `status`, `created_by_email`, `created_at`, `updated_at`
FROM `inventory_item_assignments`;
DROP TABLE `inventory_item_assignments`;
ALTER TABLE `inventory_item_assignments_new` RENAME TO `inventory_item_assignments`;
CREATE INDEX `inventory_item_assignments_item_idx` ON `inventory_item_assignments` (`item_id`, `starts_on`);
CREATE INDEX `inventory_item_assignments_employee_idx` ON `inventory_item_assignments` (`employee_id`);
CREATE UNIQUE INDEX `inventory_item_assignments_active_uq` ON `inventory_item_assignments` (`item_id`) WHERE `status` = 'active';
CREATE UNIQUE INDEX `inventory_item_assignments_scheduled_uq` ON `inventory_item_assignments` (`item_id`) WHERE `status` = 'scheduled';

-- Unchanged from 0084.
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

-- Text holders become past holders; the return date is unknown.
INSERT INTO `inventory_item_assignments` (`item_id`, `holder_name`, `starts_on`, `status`, `created_by_email`)
SELECT `id`, `assignee_name`, `assigned_since`, 'completed', 'system'
FROM `inventory_items`
WHERE `assigned_employee_id` IS NULL AND `assignee_name` <> '';
UPDATE `inventory_items`
SET `assignee_name` = '', `assigned_since` = NULL, `updated_at` = CURRENT_TIMESTAMP
WHERE `assigned_employee_id` IS NULL AND `assignee_name` <> '';
