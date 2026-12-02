-- Individual access to company assets on the /assets page.
-- Super administrators and HR administrators always see company assets and
-- may grant or revoke them for any employee; everyone else needs a row here
-- (without one, an employee sees only the assets they hold). A grant never
-- blocks deleting the employee: it is removed together with them.
CREATE TABLE IF NOT EXISTS asset_page_access (
  employee_id INTEGER PRIMARY KEY NOT NULL
    REFERENCES employees(id) ON DELETE CASCADE,
  granted_by_email TEXT NOT NULL,
  granted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
