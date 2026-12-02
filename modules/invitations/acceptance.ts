import {
  checkInvitationLink,
  INVITATION_VALIDITY_MS,
  type InvitationLinkCheck,
} from "./domain.ts";
import { readInvitationToken } from "./token.ts";

/** The subset of D1 used here, so tests can run it against node:sqlite. */
type Statement = {
  bind(...values: unknown[]): Statement;
  first<T = Record<string, unknown>>(): Promise<T | null> | T | null;
  run(): unknown;
};
export type InvitationDatabase = {
  prepare(sql: string): Statement;
  batch(statements: Statement[]): Promise<unknown[]>;
};

type AttemptRow = {
  id: string;
  status: string;
  accepted_at: string | null;
  redeemed_at: string | null;
  account_user_id: number | null;
  target_email: string;
};

export type InvitationLinkInspection = {
  check: InvitationLinkCheck;
  attemptId: string | null;
  accountUserId: number | null;
  /** The linked account may already sign in, so the link is not needed. */
  accessActivated: boolean;
};

/** SQL for "this account may sign in once invitation access is required". */
export function accessActivatedSql(userAlias: string) {
  return `(${userAlias}.access_activated_at IS NOT NULL
    OR ${userAlias}.role = 'super_admin'
    OR EXISTS (
      SELECT 1 FROM protected_admin_accounts protected_activation
       WHERE protected_activation.user_id = ${userAlias}.id
    ))`;
}

export async function inspectInvitationLink(
  db: InvitationDatabase,
  token: string | null | undefined,
  secret: string,
  now = new Date(),
): Promise<InvitationLinkInspection> {
  const attemptId = await readInvitationToken(token, secret);
  if (!attemptId) {
    return {
      check: "invalid",
      attemptId: null,
      accountUserId: null,
      accessActivated: false,
    };
  }
  const attempt = await db
    .prepare(
      `SELECT id, status, accepted_at, redeemed_at, account_user_id, target_email
         FROM employee_invitation_attempts WHERE id = ? LIMIT 1`,
    )
    .bind(attemptId)
    .first<AttemptRow>();
  const accountUserId = attempt?.account_user_id ?? null;
  const newest =
    accountUserId === null
      ? null
      : await db
          .prepare(
            `SELECT id FROM employee_invitation_attempts
              WHERE account_user_id = ? AND status = 'sent'
              ORDER BY requested_at DESC, id DESC LIMIT 1`,
          )
          .bind(accountUserId)
          .first<{ id: string }>();
  const activation =
    accountUserId === null
      ? null
      : await db
          .prepare(
            `SELECT ${accessActivatedSql("account")} AS activated
               FROM users account WHERE account.id = ? LIMIT 1`,
          )
          .bind(accountUserId)
          .first<{ activated: number }>();
  return {
    check: checkInvitationLink({
      attempt: attempt
        ? {
            id: attempt.id,
            status: attempt.status,
            acceptedAt: attempt.accepted_at,
            redeemedAt: attempt.redeemed_at,
            accountUserId: attempt.account_user_id,
          }
        : null,
      newestSentAttemptId: newest?.id ?? null,
      now,
    }),
    attemptId,
    accountUserId,
    accessActivated: Boolean(activation?.activated),
  };
}

export type InvitationRedemption =
  | { outcome: "accepted"; accountUserId: number }
  | { outcome: Exclude<InvitationLinkCheck, "valid"> | "mismatch" };

/**
 * Accept an invitation for the account that just proved its Google identity.
 * The link must be the newest unexpired invitation sent to that same account
 * and email; anything else leaves the account unchanged.
 */
export async function redeemInvitation(
  db: InvitationDatabase,
  input: {
    token: string;
    email: string;
    providerSubject: string;
    secret: string;
    now?: Date;
  },
): Promise<InvitationRedemption> {
  const now = input.now ?? new Date();
  const inspection = await inspectInvitationLink(
    db,
    input.token,
    input.secret,
    now,
  );
  if (inspection.check !== "valid") return { outcome: inspection.check };
  const attemptId = inspection.attemptId as string;
  const accountUserId = inspection.accountUserId as number;
  const email = input.email.trim().toLowerCase();
  const nowIso = now.toISOString();
  const sentAfter = new Date(
    now.getTime() - INVITATION_VALIDITY_MS,
  ).toISOString();

  const results = await db.batch([
    db
      .prepare(
        `UPDATE employee_invitation_attempts
            SET redeemed_at = ?, updated_at = ?
          WHERE id = ?
            AND status = 'sent'
            AND redeemed_at IS NULL
            AND accepted_at > ?
            AND account_user_id = ?
            AND lower(trim(target_email)) = ?
            AND EXISTS (
              SELECT 1 FROM users account
               WHERE account.id = ? AND lower(trim(account.email)) = ?
                 AND (account.provider_subject IS NULL OR account.provider_subject = ?)
            )
            AND NOT EXISTS (
              SELECT 1 FROM employee_invitation_attempts newer
               WHERE newer.account_user_id = ?
                 AND newer.status = 'sent'
                 AND (newer.requested_at > employee_invitation_attempts.requested_at
                   OR (newer.requested_at = employee_invitation_attempts.requested_at
                       AND newer.id > employee_invitation_attempts.id))
            )`,
      )
      .bind(
        nowIso,
        nowIso,
        attemptId,
        sentAfter,
        accountUserId,
        email,
        accountUserId,
        email,
        input.providerSubject,
        accountUserId,
      ),
    db
      .prepare(
        `UPDATE users
            SET access_activated_at = COALESCE(access_activated_at, ?)
          WHERE id = ?
            AND EXISTS (
              SELECT 1 FROM employee_invitation_attempts
               WHERE id = ? AND redeemed_at = ?
            )`,
      )
      .bind(nowIso, accountUserId, attemptId, nowIso),
    db
      .prepare(
        `INSERT INTO audit_events (actor_email, action, entity_type, entity_id, details)
         SELECT ?, 'employee.invitation_redeemed', 'employee', CAST(employee_id AS TEXT), ?
           FROM employee_invitation_attempts WHERE id = ? AND redeemed_at = ?`,
      )
      .bind(
        email,
        JSON.stringify({ attemptId, accountUserId }),
        attemptId,
        nowIso,
      ),
  ]);
  const changes = Number(
    (results[0] as { meta?: { changes?: number } } | undefined)?.meta
      ?.changes ?? 0,
  );
  return changes === 1
    ? { outcome: "accepted", accountUserId }
    : { outcome: "mismatch" };
}

/** Whether a known, otherwise admitted account is waiting for activation. */
export async function isAwaitingInvitationAcceptance(
  db: InvitationDatabase,
  email: string,
) {
  const row = await db
    .prepare(
      `SELECT ${accessActivatedSql("account")} AS activated
         FROM users account
         LEFT JOIN employees employee ON employee.id = account.employee_id
        WHERE lower(trim(account.email)) = ?
          AND account.enabled = 1
          AND (employee.status IS NULL OR employee.status <> 'inactive')
        LIMIT 1`,
    )
    .bind(email.trim().toLowerCase())
    .first<{ activated: number }>();
  return row !== null && !row.activated;
}
