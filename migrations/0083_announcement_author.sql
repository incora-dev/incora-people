-- The employee who created an announcement. Granted announcement managers
-- edit only their own announcements, matched by this id rather than by an
-- email that may change. Existing rows take the author from their account.
ALTER TABLE announcements
  ADD COLUMN created_by_employee_id INTEGER REFERENCES employees(id) ON DELETE SET NULL;

UPDATE announcements
SET created_by_employee_id = (
  SELECT users.employee_id FROM users
  WHERE lower(trim(users.email)) = lower(trim(announcements.created_by_email))
  LIMIT 1
)
WHERE created_by_employee_id IS NULL;
