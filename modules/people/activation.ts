/**
 * Whether a person takes part in the system: shown to colleagues, assignable
 * and included in announcements. That starts once an invitation was sent (the
 * email provider accepted it). It is not the employment status, which never
 * depends on invitations, and not account access, which follows an accepted
 * invitation (users.access_activated_at). Signing in without an invitation
 * does not count.
 *
 * Accounts that can never receive an invitation (Super Admin and protected
 * administrator accounts, see invitationEligibilityCode) are always active.
 *
 * Kept as plain SQL without imports so the database integration tests can run
 * the exact predicate against the migrated schema.
 */
export function employeeInvitedSql(employeeIdColumn: string) {
  return `(EXISTS (
    SELECT 1 FROM employee_invitation_attempts invitation
     WHERE invitation.employee_id = ${employeeIdColumn}
       AND invitation.status = 'sent'
  ) OR EXISTS (
    SELECT 1 FROM users admin_account
     WHERE admin_account.employee_id = ${employeeIdColumn}
       AND (
         admin_account.role NOT IN ('employee', 'manager', 'hr_admin')
         OR EXISTS (
           SELECT 1 FROM protected_admin_accounts protected
            WHERE protected.user_id = admin_account.id
         )
       )
  ))`;
}
