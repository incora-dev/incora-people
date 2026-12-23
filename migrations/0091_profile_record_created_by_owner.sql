-- An employee edits and deletes only the profile records they created
-- themselves. Rows default to 0 (added by HR).
ALTER TABLE employee_profile_records
  ADD COLUMN created_by_owner INTEGER NOT NULL DEFAULT 0;

-- Records employees added before this column, recognised by their creation
-- audit event: same profile, kind and title, written by the owner's own account
-- within a minute of the record. Anything unmatched (including records renamed since)
-- stays with HR.
UPDATE employee_profile_records
SET created_by_owner = 1
WHERE EXISTS (
  SELECT 1
  FROM audit_events a
  JOIN users u ON lower(u.email) = lower(a.actor_email)
  WHERE a.action = 'employee.profile_record_created'
    AND a.entity_type = 'employee'
    AND a.entity_id = CAST(employee_profile_records.employee_id AS TEXT)
    AND u.employee_id = employee_profile_records.employee_id
    AND a.details = employee_profile_records.kind || ': ' || employee_profile_records.title
    AND a.created_at BETWEEN employee_profile_records.created_at
      AND datetime(employee_profile_records.created_at, '+1 minute')
);
