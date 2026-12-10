-- Mirror of migrations/0081_employee_work_phone.sql.
-- Runtime D1 migration ordering is defined by /migrations.
-- Work phone shown to colleagues. employees.phone stays the private mobile
-- number, so nothing is copied from it.
ALTER TABLE employees ADD COLUMN work_phone TEXT;
