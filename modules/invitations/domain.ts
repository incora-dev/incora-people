import { formatIncoraEmailSender } from "../notifications/email-sender.ts";
import {
  EMAIL_PALETTE as palette,
  EMAIL_THEME_HEAD,
} from "../notifications/email-theme.ts";

export { isValidInvitationSender } from "../notifications/email-sender.ts";

/** How long an invitation link can be accepted after the provider accepted it. */
export const INVITATION_VALIDITY_DAYS: number = 3;
export const INVITATION_VALIDITY_MS =
  INVITATION_VALIDITY_DAYS * 24 * 60 * 60 * 1000;
/** Sending limits: per employee and per HR user. */
export const INVITATION_SEND_COOLDOWN_MS = 60_000;
export const INVITATION_MAX_ATTEMPTS_PER_HOUR = 5;
export const INVITATION_MAX_ATTEMPTS_PER_ACTOR_PER_HOUR = 30;
const HOUR_MS = 60 * 60 * 1000;

export type InvitationRateLimit =
  "cooldown" | "employee_hourly" | "actor_hourly";

/**
 * Which sending limit blocks a new invitation and how long until it clears.
 * Inputs are the request times of attempts in the last hour. When several
 * limits apply, the longest wait wins: all of them must clear first.
 */
export function invitationRateLimitWait(input: {
  employeeAttempts: readonly string[];
  actorAttempts: readonly string[];
  now: Date;
}): {
  limit: InvitationRateLimit;
  maxAttempts: number | null;
  retryAfterSeconds: number;
} | null {
  const now = input.now.getTime();
  const times = (values: readonly string[]) =>
    values
      .map((value) => new Date(value).getTime())
      .filter((value) => Number.isFinite(value) && value > now - HOUR_MS)
      .sort((left, right) => left - right);
  const employee = times(input.employeeAttempts);
  const actor = times(input.actorAttempts);
  const waits: {
    limit: InvitationRateLimit;
    maxAttempts: number | null;
    until: number;
  }[] = [];
  const newest = employee.at(-1);
  if (newest !== undefined && newest + INVITATION_SEND_COOLDOWN_MS > now) {
    waits.push({
      limit: "cooldown",
      maxAttempts: null,
      until: newest + INVITATION_SEND_COOLDOWN_MS,
    });
  }
  if (employee.length >= INVITATION_MAX_ATTEMPTS_PER_HOUR) {
    // The window frees up when the oldest attempt that keeps it full ages out.
    const index = employee.length - INVITATION_MAX_ATTEMPTS_PER_HOUR;
    waits.push({
      limit: "employee_hourly",
      maxAttempts: INVITATION_MAX_ATTEMPTS_PER_HOUR,
      until: employee[index] + HOUR_MS,
    });
  }
  if (actor.length >= INVITATION_MAX_ATTEMPTS_PER_ACTOR_PER_HOUR) {
    const index = actor.length - INVITATION_MAX_ATTEMPTS_PER_ACTOR_PER_HOUR;
    waits.push({
      limit: "actor_hourly",
      maxAttempts: INVITATION_MAX_ATTEMPTS_PER_ACTOR_PER_HOUR,
      until: actor[index] + HOUR_MS,
    });
  }
  const longest = waits.sort((left, right) => right.until - left.until)[0];
  if (!longest) return null;
  return {
    limit: longest.limit,
    maxAttempts: longest.maxAttempts,
    retryAfterSeconds: Math.max(1, Math.ceil((longest.until - now) / 1000)),
  };
}

/** Stored payloads keep this marker; the real token is added at delivery. */
export const INVITATION_TOKEN_PLACEHOLDER = "__INVITATION_KEY__";

export type InvitationEmailKind = "invitation" | "reminder";

/**
 * Where an employee stands with the invitation flow, independent of
 * employment status and of whether system access is enabled.
 */
export type InvitationState = "not_sent" | "pending" | "expired" | "accepted";

export type SentInvitation = {
  sentAt: string;
  redeemedAt: string | null;
  /** Sent before links carried a token, so it can never be accepted. */
  legacy?: boolean;
};

/** SQL truth: the stored payload of a tokenized invitation keeps the marker. */
export function isLegacyInvitationPayload(payloadJson: string) {
  return !payloadJson.includes(INVITATION_TOKEN_PLACEHOLDER);
}

export function invitationExpiresAt(sentAt: string) {
  const sent = new Date(sentAt).getTime();
  if (!Number.isFinite(sent)) return null;
  return new Date(sent + INVITATION_VALIDITY_MS).toISOString();
}

export function isInvitationExpired(sentAt: string, now = new Date()) {
  const expiresAt = invitationExpiresAt(sentAt);
  return !expiresAt || new Date(expiresAt).getTime() <= now.getTime();
}

/** State from the latest provider-accepted invitation for the account. */
export function getInvitationState(input: {
  latestSent: SentInvitation | null;
  accessActivated: boolean;
  now?: Date;
}): InvitationState {
  if (input.latestSent?.redeemedAt) return "accepted";
  if (!input.latestSent) return input.accessActivated ? "accepted" : "not_sent";
  if (input.accessActivated) return "accepted";
  if (input.latestSent.legacy) return "expired";
  return isInvitationExpired(input.latestSent.sentAt, input.now)
    ? "expired"
    : "pending";
}

/** A pending invitation gets a reminder; any other state gets a fresh one. */
export function invitationEmailKind(
  state: InvitationState,
): InvitationEmailKind {
  return state === "pending" ? "reminder" : "invitation";
}

export type InvitationLinkCheck =
  "valid" | "invalid" | "expired" | "superseded" | "redeemed";

/**
 * Whether a link may still be redeemed. Only the newest invitation sent to the
 * account counts; a reminder or re-send replaces earlier links.
 */
export function checkInvitationLink(input: {
  attempt: {
    id: string;
    status: string;
    acceptedAt: string | null;
    redeemedAt: string | null;
    accountUserId: number | null;
  } | null;
  newestSentAttemptId: string | null;
  now?: Date;
}): InvitationLinkCheck {
  const { attempt } = input;
  if (
    !attempt ||
    attempt.status !== "sent" ||
    !attempt.acceptedAt ||
    attempt.accountUserId === null
  ) {
    return "invalid";
  }
  if (attempt.redeemedAt) return "redeemed";
  if (input.newestSentAttemptId !== attempt.id) return "superseded";
  if (isInvitationExpired(attempt.acceptedAt, input.now)) return "expired";
  return "valid";
}

export type InvitationAccount = {
  id: number;
  email: string;
  role: string;
  enabled: boolean;
  employeeId: number | null;
  protectedAdmin: boolean;
};

export type InvitationEmployee = {
  id: number;
  firstName: string;
  email: string;
  status: string;
};

export type InvitationEligibilityCode =
  | "employee_missing"
  | "account_missing"
  | "identity_ambiguous"
  | "email_mismatch"
  | "invalid_email"
  | "account_disabled"
  | "employee_terminated"
  | "system_account";

export function invitationEligibilityCode(input: {
  employee: InvitationEmployee | null;
  accounts: InvitationAccount[];
}): InvitationEligibilityCode | null {
  const { employee, accounts } = input;
  if (!employee) return "employee_missing";
  if (accounts.length === 0) return "account_missing";
  if (accounts.length !== 1) return "identity_ambiguous";

  const account = accounts[0];
  const employeeEmail = normalizeInvitationEmail(employee.email);
  const accountEmail = normalizeInvitationEmail(account.email);
  if (account.employeeId !== employee.id || employeeEmail !== accountEmail) {
    return "email_mismatch";
  }
  if (!isValidWorkEmail(employeeEmail)) return "invalid_email";
  // HR admins and managers can also be real employees with a linked account.
  // Do not send to Super Admin or any role outside the employee-facing roles.
  if (
    account.protectedAdmin ||
    !["employee", "manager", "hr_admin"].includes(account.role)
  ) {
    return "system_account";
  }
  if (employee.status === "inactive") return "employee_terminated";
  if (!account.enabled) return "account_disabled";
  return null;
}

export function normalizeInvitationEmail(value: string) {
  return value.trim().toLowerCase();
}

export function isValidWorkEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

export function parseInvitationPublicOrigin(
  configuredUrl: string,
  appMode: string,
) {
  try {
    const url = new URL(configuredUrl.trim());
    const hostname = url.hostname.toLowerCase().replace(/\.$/, "");
    const reservedHost =
      !hostname.includes(".") ||
      hostname === "localhost" ||
      hostname.endsWith(".localhost") ||
      hostname.endsWith(".local") ||
      hostname.endsWith(".test") ||
      hostname.endsWith(".example") ||
      hostname.endsWith(".invalid") ||
      /^\d{1,3}(?:\.\d{1,3}){3}$/.test(hostname) ||
      hostname.startsWith("[");
    const isDemo = appMode === "demo";
    const validProtocol =
      url.protocol === "https:" || (isDemo && url.protocol === "http:");
    if (
      !validProtocol ||
      (!isDemo && reservedHost) ||
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      (url.pathname !== "/" && url.pathname !== "") ||
      (url.port && !isDemo)
    ) {
      return null;
    }
    return url.origin;
  } catch {
    return null;
  }
}

export function getInvitationLoginActivity(input: {
  lastLoginAt: string | null;
  accountCreatedAt: string | null;
}): "logged_in" | "not_logged_in" | "unknown" {
  if (input.lastLoginAt) return "logged_in";
  if (input.accountCreatedAt) return "not_logged_in";
  return "unknown";
}

export type InvitationEmailPayload = {
  from: string;
  to: string[];
  subject: string;
  html: string;
  text: string;
};

export function buildEmployeeInvitationPayload(input: {
  from: string;
  firstName: string;
  email: string;
  locale: string;
  publicOrigin: string;
  kind?: InvitationEmailKind;
  preview?: boolean;
}): InvitationEmailPayload {
  const english = input.locale === "en";
  const reminder = input.kind === "reminder";
  const loginUrl = new URL("/api/auth/google", input.publicOrigin);
  loginUrl.searchParams.set("returnTo", "/");
  // Previews go to a fixed test inbox and must not carry a redeemable link.
  if (!input.preview) {
    loginUrl.searchParams.set("invitation", INVITATION_TOKEN_PLACEHOLDER);
  }
  const logoUrl = new URL(
    "/assets/incora-google-chat-avatar.png",
    input.publicOrigin,
  ).toString();
  const previewNotice = input.preview
    ? english
      ? "TEST — This is a test email. No changes were made to your account."
      : "TEST — Це тестовий лист. Жодних змін в обліковому записі не внесено."
    : "";
  const safeName = escapeHtml(input.firstName);
  const subject = reminder
    ? english
      ? "Reminder: you're invited to INCORA People"
      : "Нагадування: запрошення до INCORA People"
    : english
      ? "You're invited to INCORA People"
      : "Запрошення до INCORA People";
  const greeting = english ? `Hi, ${safeName}!` : `Привіт, ${safeName}!`;
  const plainGreeting = english
    ? `Hi, ${input.firstName}!`
    : `Привіт, ${input.firstName}!`;
  const explanation = reminder
    ? english
      ? "This is a reminder that you’ve been invited to INCORA People, INCORA’s internal HR system. You haven’t accepted the invitation yet."
      : "Нагадуємо, що тебе запрошено до INCORA People — внутрішньої HR-системи INCORA. Ти ще не прийняв запрошення."
    : english
      ? "You’ve been invited to INCORA People, INCORA’s internal HR system."
      : "Тебе запрошено до INCORA People — внутрішньої HR-системи INCORA.";
  const validity = english
    ? `The invitation link is valid for ${INVITATION_VALIDITY_DAYS} ${INVITATION_VALIDITY_DAYS === 1 ? "day" : "days"}.`
    : `Посилання дійсне ${INVITATION_VALIDITY_DAYS} ${ukrainianDays(INVITATION_VALIDITY_DAYS)}.`;
  const loginInstruction = english
    ? "To get started, select the button below and sign in with the Google account that received this email."
    : "Щоб почати, натисни кнопку нижче та увійди через Google з акаунта, на який отримав цей лист.";
  const support = english
    ? "If you have any questions about access, contact HR."
    : "Якщо виникнуть питання з доступом, звернися до HR.";
  const button = english
    ? "Sign in to INCORA People"
    : "Увійти в INCORA People";
  const text = [
    ...(previewNotice ? [previewNotice, ""] : []),
    plainGreeting,
    "",
    explanation,
    "",
    loginInstruction,
    "",
    `${button}: ${loginUrl.toString()}`,
    "",
    validity,
    "",
    support,
  ].join("\n");
  const html = `<!doctype html>
<html lang="${english ? "en" : "uk"}"><head>${EMAIL_THEME_HEAD}</head>
<body class="incora-email-bg incora-email-ink" style="margin:0;background-color:${palette.background};font-family:Arial,sans-serif;color:${palette.ink}">
<table class="incora-email-bg" role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="${palette.background}"><tr><td align="center" style="padding:20px 12px">
<!--[if mso]><table role="presentation" width="560" cellspacing="0" cellpadding="0"><tr><td><![endif]-->
<table class="incora-email-card" role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="${palette.card}" style="max-width:560px;background-color:${palette.card};border:1px solid ${palette.border};border-radius:12px">
<tr><td align="left" style="padding:24px">
  <table role="presentation" cellspacing="0" cellpadding="0" style="margin-bottom:18px"><tr>
    <td><img class="incora-email-logo" src="${escapeHtml(logoUrl)}" width="32" height="32" alt="" style="display:block;border:0;border-radius:4px;background-color:${palette.card}"></td>
    <td class="incora-email-ink" style="padding-left:10px;color:${palette.ink};font-size:13px;font-weight:700;letter-spacing:.04em">INCORA PEOPLE</td>
  </tr></table>
  ${previewNotice ? `<p class="incora-email-secondary" style="margin:0 0 14px;color:${palette.secondary};font-size:13px;line-height:1.5">${escapeHtml(previewNotice)}</p>` : ""}
  <h1 class="incora-email-ink" style="margin:0 0 16px;color:${palette.ink};font-size:22px;line-height:1.3">${greeting}</h1>
  <p class="incora-email-ink" style="margin:0 0 14px;color:${palette.ink};font-size:15px;line-height:1.6">${escapeHtml(explanation)}</p>
  <p class="incora-email-ink" style="margin:0 0 24px;color:${palette.ink};font-size:14px;line-height:1.6">${escapeHtml(loginInstruction)}</p>
  <p style="margin:0 0 24px"><a class="incora-email-cta" href="${escapeHtml(loginUrl.toString())}" style="display:inline-block;padding:12px 20px;border-radius:8px;background-color:${palette.ctaBackground};color:${palette.ctaInk};font-size:14px;font-weight:700;text-decoration:none">${escapeHtml(button)}</a></p>
  <p class="incora-email-secondary" style="margin:0 0 8px;color:${palette.secondary};font-size:13px;line-height:1.5">${escapeHtml(validity)}</p>
  <p class="incora-email-secondary" style="margin:0;color:${palette.secondary};font-size:13px;line-height:1.5">${escapeHtml(support)}</p>
</td></tr></table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr></table></body></html>`;
  return {
    from: formatIncoraEmailSender(input.from),
    to: [input.email],
    subject: input.preview ? `[TEST] ${subject}` : subject,
    html,
    text,
  };
}

/** Put the signed token into a stored payload right before delivery. */
export function withInvitationToken(
  payload: InvitationEmailPayload,
  token: string,
): InvitationEmailPayload {
  return {
    ...payload,
    html: payload.html.split(INVITATION_TOKEN_PLACEHOLDER).join(token),
    text: payload.text.split(INVITATION_TOKEN_PLACEHOLDER).join(token),
  };
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => {
    switch (character) {
      case "&":
        return "&amp;";
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case '"':
        return "&quot;";
      default:
        return "&#39;";
    }
  });
}

/** 1 день, 2–4 дні, 5+ днів (11–14 днів). */
function ukrainianDays(count: number) {
  const lastTwo = count % 100;
  const last = count % 10;
  if (lastTwo >= 11 && lastTwo <= 14) return "днів";
  if (last === 1) return "день";
  if (last >= 2 && last <= 4) return "дні";
  return "днів";
}
