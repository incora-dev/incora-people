-- Individual right to create and edit announcements and polls.
-- Super administrators and HR administrators always have it and may grant or
-- revoke it for any employee, whatever their role. A grant never blocks
-- deleting the employee: it is removed together with them.
CREATE TABLE IF NOT EXISTS announcement_managers (
  employee_id INTEGER PRIMARY KEY NOT NULL
    REFERENCES employees(id) ON DELETE CASCADE,
  granted_by_email TEXT NOT NULL,
  granted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
