-- Mirror of migrations/0077_invitation_acceptance.sql.
-- Runtime D1 migration ordering is defined by /migrations.
-- System access is activated by accepting an emailed invitation.
-- users.access_activated_at records when the account may sign in once the
-- INVITATION_ACCESS_REQUIRED switch is on. Only HR administrators are
-- backfilled: Super Admin and protected administrator accounts never receive
-- invitations and are always treated as activated by the application.
-- employee_invitation_attempts.redeemed_at records the employee accepting a
-- link; accepted_at keeps meaning "accepted by the email provider".

ALTER TABLE users ADD COLUMN access_activated_at TEXT;
ALTER TABLE employee_invitation_attempts ADD COLUMN redeemed_at TEXT;

UPDATE users
   SET access_activated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
 WHERE access_activated_at IS NULL
   AND role IN ('super_admin', 'hr_admin');

CREATE TRIGGER IF NOT EXISTS employee_invitation_attempts_redeem_guard
BEFORE UPDATE OF redeemed_at ON employee_invitation_attempts
WHEN (OLD.redeemed_at IS NOT NULL AND NEW.redeemed_at IS NOT OLD.redeemed_at)
  OR (NEW.redeemed_at IS NOT NULL AND NEW.status <> 'sent')
BEGIN
  SELECT RAISE(ABORT, 'employee invitation redemption is final and requires a sent invitation');
END;

CREATE INDEX IF NOT EXISTS employee_invitation_attempts_account_requested_idx
  ON employee_invitation_attempts(account_user_id, requested_at DESC, id DESC);
