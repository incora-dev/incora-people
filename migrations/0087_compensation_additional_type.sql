-- Additional compensation is grouped by payment type on the profile tab.
-- Base rows keep NULL; existing additional rows become one-time payments.
ALTER TABLE employee_compensations
  ADD COLUMN additional_type TEXT
  CHECK (additional_type IN ('one_time', 'recurring_fixed', 'recurring_variable'));

UPDATE employee_compensations
  SET additional_type = 'one_time'
  WHERE kind = 'additional';
