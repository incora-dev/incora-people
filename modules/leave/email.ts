import { formatIncoraEmailSender } from "../notifications/email-sender.ts";
import {
  EMAIL_PALETTE as palette,
  EMAIL_THEME_HEAD,
} from "../notifications/email-theme.ts";

export type LeaveRequestEmail = {
  from: string;
  to: string[];
  subject: string;
  html: string;
  text: string;
};

const TYPE_NAMES_UK: Record<string, string> = {
  vacation: "Щорічна відпустка",
  sick: "Лікарняний",
  unpaid: "Відпустка без збереження зарплати",
};

/** Replaced with the request id in SQL, in the same batch as the insert. */
export const LEAVE_REQUEST_ID_PLACEHOLDER = "__LEAVE_REQUEST_ID__";

/**
 * The email a manager receives when a leave request is created for one of
 * their direct reports. Ukrainian, like the rest of the product's default.
 * Approve/Reject open the app, where the manager confirms: email scanners
 * follow links, so a link must never change a request by itself.
 */
export function buildLeaveRequestEmail(input: {
  from: string;
  to: string;
  employeeName: string;
  jobTitle: string;
  department: string;
  location: string;
  typeCode: string;
  typeName: string;
  startDate: string;
  endDate: string;
  days: number;
  reason: string;
  /** "pending" waits for approval; "approved" needed none. */
  status: string;
  /** Set when someone other than the employee filed it. */
  createdBy?: string | null;
  publicOrigin: string;
}): LeaveRequestEmail {
  const typeName = TYPE_NAMES_UK[input.typeCode] ?? input.typeName;
  const period = `${formatDate(input.startDate)} – ${formatDate(input.endDate)} (${formatDays(input.days)} ${dayWord(input.days)})`;
  const pending = input.status === "pending";
  const reviewUrl = (action: "approve" | "reject") => {
    const url = new URL("/leave", input.publicOrigin);
    url.searchParams.set("review", LEAVE_REQUEST_ID_PLACEHOLDER);
    url.searchParams.set("action", action);
    return url.toString();
  };
  const leaveUrl = new URL("/leave", input.publicOrigin).toString();
  const heading = pending ? "Запит очікує схвалення" : "Нова відсутність";
  const subject = pending
    ? `Запит очікує схвалення: ${input.employeeName}`
    : `Нова відсутність: ${input.employeeName}`;
  const meta = [input.jobTitle, input.department, input.location]
    .map((value) => value.trim())
    .filter(Boolean);
  const notes = [
    ...(!pending ? ["Погоджено автоматично."] : []),
    ...(input.createdBy ? [`Створив(ла): ${input.createdBy}`] : []),
    ...(input.reason.trim() ? [`Коментар: ${input.reason.trim()}`] : []),
  ];

  const text = [
    heading,
    "",
    input.employeeName,
    ...meta,
    "",
    typeName,
    period,
    ...(notes.length ? ["", ...notes] : []),
    "",
    ...(pending
      ? [
          `Затвердити: ${reviewUrl("approve")}`,
          `Відхилити: ${reviewUrl("reject")}`,
        ]
      : [`Відкрити відпустки: ${leaveUrl}`]),
  ].join("\n");

  const initials = input.employeeName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.match(/\p{L}/u)?.[0]?.toUpperCase() ?? "")
    .join("");
  const button = (
    href: string,
    label: string,
    background: string,
    color: string,
  ) =>
    `<tr><td style="padding:0 0 12px"><a href="${escapeHtml(href)}" style="display:block;padding:13px 16px;border-radius:8px;background-color:${background};color:${color};font-size:15px;font-weight:700;text-align:center;text-decoration:none">${escapeHtml(label)}</a></td></tr>`;
  const buttons = pending
    ? button(reviewUrl("approve"), "Затвердити", APPROVE_GREEN, "#ffffff") +
      button(reviewUrl("reject"), "Відхилити", palette.background, palette.ink)
    : button(
        leaveUrl,
        "Відкрити відпустки",
        palette.ctaBackground,
        palette.ctaInk,
      );
  const html = `<!doctype html>
<html lang="uk"><head>${EMAIL_THEME_HEAD}</head>
<body class="incora-email-bg incora-email-ink" style="margin:0;background-color:${palette.background};font-family:Arial,sans-serif;color:${palette.ink}">
<table class="incora-email-bg" role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="${palette.background}"><tr><td align="center" style="padding:20px 12px">
<table class="incora-email-card" role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="${palette.card}" style="max-width:480px;background-color:${palette.card};border:1px solid ${palette.border};border-radius:12px">
<tr><td align="left" style="padding:28px 24px">
  <p class="incora-email-ink" style="margin:0 0 28px;color:${palette.ink};font-size:18px;line-height:1.3">${escapeHtml(heading)}</p>
  <table role="presentation" cellspacing="0" cellpadding="0" style="margin:0 0 28px"><tr>
    <td style="vertical-align:middle;padding-right:18px"><div style="width:64px;height:64px;border-radius:32px;background-color:${palette.ctaBackground};color:${palette.ctaInk};font-size:22px;font-weight:700;line-height:64px;text-align:center">${escapeHtml(initials)}</div></td>
    <td style="vertical-align:middle">
      <p class="incora-email-ink" style="margin:0 0 6px;color:${palette.ink};font-size:18px;font-weight:700;line-height:1.3">${escapeHtml(input.employeeName)}</p>
      ${meta.map((line) => `<p class="incora-email-secondary" style="margin:0 0 4px;color:${palette.secondary};font-size:14px;line-height:1.4">${escapeHtml(line)}</p>`).join("")}
    </td>
  </tr></table>
  <p class="incora-email-ink" style="margin:0 0 10px;color:${palette.ink};font-size:18px;font-weight:700;line-height:1.3">${escapeHtml(typeName)}</p>
  <p class="incora-email-ink" style="margin:0 0 ${notes.length ? "12px" : "28px"};color:${palette.ink};font-size:15px;line-height:1.5">${escapeHtml(period)}</p>
  ${notes.map((line, index) => `<p class="incora-email-secondary" style="margin:0 0 ${index === notes.length - 1 ? "28px" : "6px"};color:${palette.secondary};font-size:14px;line-height:1.5">${escapeHtml(line)}</p>`).join("")}
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0">${buttons}</table>
</td></tr></table>
</td></tr></table></body></html>`;

  return {
    from: formatIncoraEmailSender(input.from),
    to: [input.to],
    subject,
    html,
    text,
  };
}

const APPROVE_GREEN = "#27965b";

function formatDate(value: string) {
  const [year, month, day] = value.split("-");
  return `${day}.${month}.${year}`;
}

function formatDays(value: number) {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function dayWord(value: number) {
  if (!Number.isInteger(value)) return "дня";
  const mod10 = value % 10;
  const mod100 = value % 100;
  if (mod10 === 1 && mod100 !== 11) return "день";
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return "дні";
  return "днів";
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
