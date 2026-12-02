import {
  INVITATION_TOKEN_PLACEHOLDER,
  INVITATION_VALIDITY_DAYS,
} from "./domain.ts";

/**
 * Invitation state of an employee's linked account as one SQL expression,
 * matching getInvitationState: 'not_sent' | 'pending' | 'expired' | 'accepted'.
 * It is independent of employment status and of the access switch.
 */
export function employeeInvitationStateSql(employeeIdColumn: string) {
  return `COALESCE((
    SELECT CASE
      WHEN latest.redeemed_at IS NOT NULL THEN 'accepted'
      WHEN account.access_activated_at IS NOT NULL
        OR account.role = 'super_admin'
        OR EXISTS (
          SELECT 1 FROM protected_admin_accounts protected_state
           WHERE protected_state.user_id = account.id
        ) THEN 'accepted'
      WHEN latest.id IS NULL THEN 'not_sent'
      WHEN instr(latest.payload_json, '${INVITATION_TOKEN_PLACEHOLDER}') = 0
        THEN 'expired'
      WHEN latest.accepted_at <= strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-${INVITATION_VALIDITY_DAYS} days')
        THEN 'expired'
      ELSE 'pending'
    END
      FROM users account
      LEFT JOIN employee_invitation_attempts latest ON latest.id = (
        SELECT sent.id FROM employee_invitation_attempts sent
         WHERE sent.account_user_id = account.id AND sent.status = 'sent'
         ORDER BY sent.requested_at DESC, sent.id DESC
         LIMIT 1
      )
     WHERE account.employee_id = ${employeeIdColumn}
     LIMIT 1
  ), 'not_sent')`;
}
