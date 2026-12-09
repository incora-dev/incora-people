-- Mirror of migrations/0080_time_project_members.sql.
-- Runtime D1 migration ordering is defined by /migrations.
-- Projects get a start date (required) and an optional end date; existing
-- projects start on the day they were created. Employees are assigned to a
-- project explicitly: the timer offers only active projects the employee is
-- assigned to. Removing an assignment keeps the employee's time entries,
-- which reference the project, not the assignment. An inactive assignment
-- stays in the team but the timer no longer offers the project.
ALTER TABLE time_projects ADD COLUMN start_date TEXT;
UPDATE time_projects SET start_date = date(created_at) WHERE start_date IS NULL;
ALTER TABLE time_projects ADD COLUMN end_date TEXT;
CREATE TABLE IF NOT EXISTS time_project_members (
  project_id INTEGER NOT NULL REFERENCES time_projects(id) ON DELETE CASCADE,
  employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (project_id, employee_id)
);
CREATE INDEX IF NOT EXISTS time_project_members_employee_idx
  ON time_project_members (employee_id);
