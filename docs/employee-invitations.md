> Historical source note. Start with [START_HERE](../START_HERE.md) for verified handoff instructions. Treat commands and release claims below as historical.

# Employee email invitations

Employee invitations notify an existing employee-linked account that INCORA People access is available. They do not create an account, activate a disabled account, authenticate the recipient, or replace Google OAuth. The employee must sign in through the existing Google flow with the exact normalized work email already linked to the enabled account.

## Delivery configuration

The application uses a dedicated Resend adapter for invitations. The existing announcement webhook is not reused: it has no provider message identifier or idempotency contract for safe reconciliation.

Before enabling live delivery, INCORA must:

1. Verify an INCORA-controlled sender domain and sender address in Resend.
2. Configure the canonical HTTPS application origin as `PUBLIC_APP_URL`.
3. Set `INVITATION_FROM_EMAIL` to that verified sender.
4. Store `RESEND_API_KEY` as a Cloudflare Worker secret (`npx wrangler secret put RESEND_API_KEY`); for local development, keep it only in ignored `.dev.vars`.
5. Confirm the existing Google OAuth configuration is active (`AUTH_PROVIDER=google` plus the existing Google client and auth secrets).
6. Set `EMPLOYEE_INVITATIONS_ENABLED=true` only after the provider, sender, application URL, and Google login flow are ready.

The flag defaults to false. The API key is never emitted into the browser bundle or the generated Wrangler `vars` block. Protected mode rejects non-HTTPS, localhost, IP-literal, reserved/example, credential-bearing, query-bearing, and path-based application URLs. A provider accepting a request means it accepted the message for sending; it does not prove delivery or employee acceptance.

## Behavior and safeguards

- Eligible targets are an enabled, non-terminated employee and exactly one linked, non-protected employee/manager/HR account whose normalized email matches the employee work email.
- HR users with the existing `managePeople` permission can send. An administrator signed in as an employee can send only if that employee could; the audit row credits the administrator.
- Employee creation succeeds independently of optional invitation delivery.
- Delivery attempts are retained with actor, target, request, status, and provider acceptance/failure information. They contain no credentials or OAuth tokens.
- Sending is rate-limited to one attempt per employee per minute, five per employee per hour, and thirty per actor per hour. Provider retries reuse the same idempotency key and stored payload. An uncertain result is only retried inside a 23-hour safety window; after that, an operator must reconcile the provider result before a new invitation can be created.
- “Accepted by email provider” is distinct from delivery and login activity. Newly tracked account creation time distinguishes future “not signed in yet” accounts. Existing accounts are not backfilled; their historical login state remains “unknown” until a successful login is recorded.
- Successful admitted web Google OAuth sessions and successful mobile/extension OAuth code exchanges update `last_login_at`. Refreshing a session does not update it.

## Acceptance, expiry and access (migration 0077)

- Each email link is `/api/auth/google?returnTo=/&invitation=<attemptId>.<signature>`. The signature is an HMAC of the attempt id under `AUTH_SECRET` (`modules/invitations/token.ts`); stored payloads keep the `__INVITATION_KEY__` placeholder and the token is never stored. Previews carry no token.
- A link is valid for `INVITATION_VALIDITY_DAYS` (3, `modules/invitations/domain.ts`) from the moment the provider accepted it, and only while it is the newest invitation sent to that account. A reminder or re-send replaces earlier links.
- Expired or unusable links show `/invitation-expired` before Google sign-in, unless the account is already activated.
- After Google sign-in, a valid link for the same account, email and Google subject sets `employee_invitation_attempts.redeemed_at` and `users.access_activated_at` atomically, with an `employee.invitation_redeemed` audit event. `accepted_at` still means "accepted by the email provider".
- Invitation state is independent of employment status and of the access switch: not sent, awaiting acceptance (reminder), expired (re-send) or accepted. Signing in through other links does not count as an invitation.
- The directory lifecycle (working, probation, on leave, terminated) never depends on invitations. People managers see the invitation state as a separate column and filter (`modules/invitations/state-sql.ts`, loaded outside the shared directory query so client APIs never receive it). Invitations sent before links carried a token count as expired, so HR re-sends them.
- Participation (visibility to colleagues, task assignment, 1-on-1s, announcements) still starts once an invitation was sent (`modules/people/activation.ts`).
- Migration 0077 activates only `hr_admin` and `super_admin` accounts. Super Admin and protected accounts never need an invitation.
- Rollout: phase 1 ships with `INVITATION_ACCESS_REQUIRED=false`, HR sends invitations and people accept them. Phase 2 sets it to `true`: sign-in, existing web sessions, and mobile/extension sessions all reject accounts that have not accepted, and the login page explains that the invitation must be accepted.
- Before phase 2, a Super Admin checks Admin settings → Overview → "Invitation access readiness". It counts accounts that can sign in today, those already activated, and those waiting for an accepted invitation. It also lists the accounts that cannot be invited: no linked employee profile, an email or link that differs from the profile, several accounts matching one employee, an invalid profile email, a role that cannot be invited, or a terminated matching employee. Those people would lose access, so fix their data and send them an invitation first. Invitation links only work with `AUTH_PROVIDER=google`; the panel warns when another provider is configured.

## Schema

Runtime migration `0071_employee_invitations.sql` adds nullable `users.created_at` and `users.last_login_at`, a creation-time trigger for new accounts, and append-only `employee_invitation_attempts` with constrained state transitions, open-attempt uniqueness, and retained audit history. Existing login/session and employee records are not rewritten. `drizzle/0074_employee_invitations.sql` is the schema mirror; runtime deployments apply the canonical `migrations/` chain.

## Local verification

Provider tests use synthetic addresses and a fake HTTP response only. They do not send mail. End-to-end provider checks require an isolated test account and a provider-controlled test recipient; never use production employee mailboxes for local testing.
