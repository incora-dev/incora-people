-- Mirror of migrations/0078_asset_page_access.sql.
-- Runtime D1 migration ordering is defined by /migrations.
CREATE TABLE IF NOT EXISTS asset_page_access (
  employee_id INTEGER PRIMARY KEY NOT NULL
    REFERENCES employees(id) ON DELETE CASCADE,
  granted_by_email TEXT NOT NULL,
  granted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
