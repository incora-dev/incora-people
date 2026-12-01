import {
  formatIncoraEmailSender,
  isValidInvitationSender,
} from "./email-sender.ts";

type EmailOutboxRow = {
  id: string;
  to_email: string;
  subject: string;
  html: string;
  text: string;
  attempts: number;
};

/** Queued emails older than this are dropped instead of sent. */
export const EMAIL_MAX_AGE_HOURS = 24;

export type EmailOutboxConfig = {
  enabled: boolean;
  apiKey: string;
  from: string;
};

export function emailOutboxConfig(env: {
  LEAVE_EMAIL_NOTIFICATIONS_ENABLED?: string;
  RESEND_API_KEY?: string;
  INVITATION_FROM_EMAIL?: string;
}): EmailOutboxConfig {
  const apiKey = env.RESEND_API_KEY?.trim() || "";
  const from = env.INVITATION_FROM_EMAIL?.trim() || "";
  return {
    enabled:
      env.LEAVE_EMAIL_NOTIFICATIONS_ENABLED?.trim().toLowerCase() === "true" &&
      Boolean(apiKey) &&
      isValidInvitationSender(from),
    apiKey,
    from,
  };
}

/**
 * Sends due rows of email_outbox through Resend. A row is claimed before
 * sending, the outbox id is the provider idempotency key, and failures retry
 * with backoff up to five attempts. While emails are disabled the queue is
 * left untouched.
 */
export async function processEmailOutbox(
  db: D1Database,
  config: EmailOutboxConfig,
  fetcher: typeof fetch = fetch,
) {
  if (!config.enabled) return;
  // Emails about events older than a day are stale (the request was likely
  // reviewed already), e.g. after the switch was off or delivery failed.
  await db
    .prepare(
      `UPDATE email_outbox
          SET status='failed', last_error='expired'
        WHERE status IN ('pending', 'processing')
          AND created_at < datetime('now', ?)`,
    )
    .bind(`-${EMAIL_MAX_AGE_HOURS} hours`)
    .run();
  const now = new Date().toISOString();
  const leaseUntil = new Date(Date.now() + 5 * 60_000).toISOString();
  const due = await db
    .prepare(
      `SELECT id, to_email, subject, html, text, attempts
         FROM email_outbox
        WHERE available_at <= ? AND status IN ('pending', 'processing')
        ORDER BY available_at, created_at
        LIMIT 50`,
    )
    .bind(now)
    .all<EmailOutboxRow>();
  for (const item of due.results ?? []) {
    const claimed = await db
      .prepare(
        "UPDATE email_outbox SET status='processing', attempts=attempts+1, available_at=? WHERE id=? AND available_at <= ? AND status IN ('pending', 'processing')",
      )
      .bind(leaseUntil, item.id, now)
      .run();
    if (!claimed.success || !claimed.meta.changes) continue;
    try {
      const response = await fetcher("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          authorization: `Bearer ${config.apiKey}`,
          "content-type": "application/json",
          "idempotency-key": item.id,
        },
        body: JSON.stringify({
          from: formatIncoraEmailSender(config.from),
          to: [item.to_email],
          subject: item.subject,
          html: item.html,
          text: item.text,
        }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) {
        // A rejected message (bad address, invalid payload) will not succeed
        // on retry. Auth (401/403), conflict and rate limits are retried: a
        // rotated or briefly wrong API key must not fail the whole queue.
        const permanent =
          response.status >= 400 &&
          response.status < 500 &&
          ![401, 403, 409, 429].includes(response.status);
        throw Object.assign(new Error(`Resend returned ${response.status}.`), {
          permanent,
        });
      }
      const body = (await response.json().catch(() => null)) as {
        id?: unknown;
      } | null;
      await db
        .prepare(
          "UPDATE email_outbox SET status='sent', sent_at=?, last_error='', provider_message_id=? WHERE id=? AND status='processing'",
        )
        .bind(
          new Date().toISOString(),
          typeof body?.id === "string" ? body.id : null,
          item.id,
        )
        .run();
    } catch (error) {
      const attempts = item.attempts + 1;
      const permanent =
        error instanceof Error &&
        (error as Error & { permanent?: boolean }).permanent === true;
      const retry = !permanent && attempts < 5;
      await db
        .prepare(
          "UPDATE email_outbox SET status=?, available_at=?, last_error=? WHERE id=? AND status='processing'",
        )
        .bind(
          retry ? "pending" : "failed",
          new Date(
            Date.now() + Math.min(60 * 60_000, 2 ** attempts * 30_000),
          ).toISOString(),
          error instanceof Error
            ? error.message.slice(0, 500)
            : "Email delivery failed.",
          item.id,
        )
        .run();
      if (!retry) {
        console.error(
          JSON.stringify({
            event: "email_outbox_failed",
            outboxId: item.id,
            attempts,
          }),
        );
      }
    }
  }
}
