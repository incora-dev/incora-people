-- Mirror of migrations/0079_audit_impersonator.sql.
-- Runtime D1 migration ordering is defined by /migrations.
-- An administrator signed in as an employee acts with the employee's
-- identity. actor_email keeps the employee; impersonator_email records the
-- administrator who actually performed the action.
ALTER TABLE audit_events ADD COLUMN impersonator_email TEXT;
