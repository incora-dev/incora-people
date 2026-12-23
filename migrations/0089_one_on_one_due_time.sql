-- Optional wall-clock time (HH:MM) for a conversation moved to a specific slot.
ALTER TABLE one_on_one_plans
  ADD COLUMN next_due_time TEXT;
