-- Former employees imported from PeopleForce have no known termination type.
-- Nothing references employee_terminations, so the rebuild touches no other
-- table.
CREATE TABLE employee_terminations_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
  employee_id INTEGER NOT NULL UNIQUE REFERENCES employees(id),
  last_working_day TEXT NOT NULL,
  termination_type TEXT CHECK (termination_type IN ('resignation','mutual_agreement','involuntary','project_completion')),
  reason_codes_json TEXT NOT NULL DEFAULT '[]',
  rehire_eligible INTEGER NOT NULL DEFAULT 0,
  task_transfer_employee_id INTEGER REFERENCES employees(id),
  terminated_by_email TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  description TEXT NOT NULL DEFAULT ''
);
INSERT INTO employee_terminations_new (
  id, employee_id, last_working_day, termination_type, reason_codes_json,
  rehire_eligible, task_transfer_employee_id, terminated_by_email, created_at,
  description
)
SELECT
  id, employee_id, last_working_day, termination_type, reason_codes_json,
  rehire_eligible, task_transfer_employee_id, terminated_by_email, created_at,
  description
FROM employee_terminations;
DROP TABLE employee_terminations;
ALTER TABLE employee_terminations_new RENAME TO employee_terminations;
CREATE INDEX employee_terminations_last_day_idx
  ON employee_terminations(last_working_day);
