import type { EmployeeDeletionForeignKey } from "@/modules/people/deletion-policy";

/**
 * SQL for permanently deleting a profile, kept free of runtime imports so the
 * statements can be exercised against the migrated schema in tests.
 *
 * Parameters shared by every cleanup statement:
 *   ?1 employee id, ?2 employee email, ?3 audit key (employee id and request
 *   id, see employeeDeletionAuditKey), ?4 actor email.
 * The first statement records the audit event only when every guard still
 * holds; every later statement runs only if that audit event exists, so the
 * whole batch either removes the profile or changes nothing.
 */

export function quoteIdentifier(identifier: string) {
  return `"${identifier.replaceAll('"', '""')}"`;
}

/** Rows that reference the profile, directly or through its accounts. */
export function employeeReferenceCondition(
  reference: EmployeeDeletionForeignKey,
  alias = "",
) {
  const column = `${alias ? `${alias}.` : ""}${quoteIdentifier(reference.column)}`;
  return reference.parent === "employees"
    ? `${column}=?1`
    : `${column} IN (SELECT id FROM users WHERE employee_id=?1)`;
}

const ACCOUNTS = "(SELECT id FROM users WHERE employee_id=?1)";

/** The deletion proceeds only while this audit event exists. */
const PROCEED = `EXISTS (SELECT 1 FROM audit_events
  WHERE action='employee.permanently_deleted' AND entity_type='employee_deletion'
    AND entity_id=?3 AND actor_email=?4)`;

export const DELETION_AUDIT_PARAMETERS = [
  "employeeId",
  "employeeEmail",
  "requestId",
  "actorEmail",
  "actorUserId",
  "employeeCode",
  "firstName",
  "lastName",
  "accountCount",
  "details",
  "createdAt",
] as const;

/**
 * Inserts the audit event only if the profile is unchanged since it was
 * assessed, is not protected or the actor's own, the actor is still an enabled
 * Super Admin, and no blocking reference exists.
 */
export function employeeDeletionAuditStatement(
  blockingReferences: (EmployeeDeletionForeignKey & { countFilter: string })[],
) {
  // Unqualified filter columns resolve to the innermost table, "linked".
  const referenceChecks = blockingReferences.map(
    (reference) =>
      `NOT EXISTS (SELECT 1 FROM ${quoteIdentifier(reference.table)} linked
        WHERE ${employeeReferenceCondition(reference, "linked")}${reference.countFilter})`,
  );
  return `INSERT INTO audit_events(actor_email,action,entity_type,entity_id,details,created_at)
    SELECT ?4, 'employee.permanently_deleted', 'employee_deletion', ?3, ?10, ?11
    WHERE NOT ${PROCEED} AND EXISTS (
      SELECT 1 FROM employees e
      WHERE e.id=?1 AND e.email=?2 AND e.employee_code IS ?6
        AND e.first_name=?7 AND e.last_name=?8
        AND (SELECT COUNT(*) FROM users u WHERE u.employee_id=e.id)=?9
        AND NOT EXISTS (
          SELECT 1 FROM users u WHERE u.employee_id=e.id
            AND (u.id=?5 OR u.role='super_admin'
              OR EXISTS (SELECT 1 FROM protected_admin_accounts p WHERE p.user_id=u.id))
        )
        AND NOT EXISTS (
          SELECT 1 FROM system_settings setting, json_each(setting.value_json) protected_email
          WHERE setting.key='protected_super_admin_emails'
            AND (lower(trim(CAST(protected_email.value AS TEXT)))=lower(trim(e.email))
              OR lower(trim(CAST(protected_email.value AS TEXT))) IN
                (SELECT lower(trim(u.email)) FROM users u WHERE u.employee_id=e.id))
        )
        AND EXISTS (
          SELECT 1 FROM users actor_account
          WHERE actor_account.id=?5 AND actor_account.role='super_admin' AND actor_account.enabled=1
        )
        ${referenceChecks.map((check) => `AND ${check}`).join("\n        ")}
    )`;
}

const OWN_TIME_ENTRIES = "(SELECT id FROM time_entries WHERE employee_id=?1)";
const OWN_MEETINGS = `(SELECT id FROM one_on_one_meetings WHERE employee_id=?1
  OR plan_id IN (SELECT id FROM one_on_one_plans WHERE employee_id=?1))`;
const REMOVED_NOTES = `(SELECT id FROM one_on_one_conversation_notes
  WHERE meeting_id IN ${OWN_MEETINGS} OR author_user_id IN ${ACCOUNTS})`;
// Email matches only rows that carry no account id, so another account that
// happens to share the address keeps its sessions and notifications.
const ACCOUNT_OR_EMAIL = `user_id IN ${ACCOUNTS}
  OR (user_id IS NULL AND lower(user_email)=lower(?2))`;

const TIMEKEEPING = "Timekeeping records";
const ONE_ON_ONE = "1:1 records";
const SESSIONS = "Sign-in sessions and devices";
const ANNOUNCEMENTS = "Announcement comments, reactions and votes";

type DeletionStep = {
  table: string;
  condition: string;
  /** Omitted: the row is deleted. Set: the reference is cleared instead. */
  clear?: string;
  /** Count-only: the database clears the reference (ON DELETE SET NULL). */
  countOnly?: true;
  label: string;
};

/** Cleanup in dependency order; the last step removes the profile. */
const steps: DeletionStep[] = [
  // Timekeeping, children first.
  {
    table: "break_entries",
    condition: `time_entry_id IN ${OWN_TIME_ENTRIES}`,
    label: TIMEKEEPING,
  },
  {
    table: "time_corrections",
    condition: `employee_id=?1 OR time_entry_id IN ${OWN_TIME_ENTRIES}`,
    label: TIMEKEEPING,
  },
  { table: "time_entries", condition: "employee_id=?1", label: TIMEKEEPING },
  {
    table: "timesheet_periods",
    condition: "employee_id=?1",
    label: TIMEKEEPING,
  },
  { table: "work_schedules", condition: "employee_id=?1", label: TIMEKEEPING },
  {
    table: "work_mode_entries",
    condition: "employee_id=?1",
    label: "Work mode records",
  },
  // 1:1: recipients, notes, meetings, plans; then other people's meetings
  // the person created keep only their content.
  {
    table: "one_on_one_note_recipients",
    condition: `note_id IN ${REMOVED_NOTES} OR user_id IN ${ACCOUNTS} OR granted_by_user_id IN ${ACCOUNTS}`,
    label: ONE_ON_ONE,
  },
  {
    table: "one_on_one_conversation_notes",
    condition: `id IN ${REMOVED_NOTES}`,
    label: ONE_ON_ONE,
  },
  {
    table: "one_on_one_meetings",
    condition: `id IN ${OWN_MEETINGS}`,
    label: ONE_ON_ONE,
  },
  { table: "one_on_one_plans", condition: "employee_id=?1", label: ONE_ON_ONE },
  {
    table: "one_on_one_meetings",
    condition: `creator_user_id IN ${ACCOUNTS} AND id NOT IN ${OWN_MEETINGS}`,
    clear: "creator_user_id",
    label: "Other employees' 1:1 meetings, creator cleared",
  },
  // HR history and profile data.
  {
    table: "employee_compensations",
    condition: "employee_id=?1",
    label: "Compensation or payroll history",
  },
  {
    table: "employee_terminations",
    condition: "employee_id=?1",
    label: "Employment or termination history",
  },
  {
    table: "employee_terminations",
    condition: "task_transfer_employee_id=?1",
    clear: "task_transfer_employee_id",
    label: "Other employees' terminations, task recipient cleared",
  },
  {
    table: "announcements",
    condition: "created_by_employee_id=?1",
    clear: "created_by_employee_id",
    label: "Announcements, author cleared",
  },
  {
    table: "employment_history",
    condition: "employee_id=?1",
    label: "Employment or termination history",
  },
  {
    table: "employee_private_details",
    condition: "employee_id=?1",
    label: "Private personal details",
  },
  {
    table: "employee_profile_records",
    condition: "employee_id=?1",
    label: "Employee profile records",
  },
  { table: "game_scores", condition: "employee_id=?1", label: "Game scores" },
  {
    table: "knowledge_article_access",
    condition: "employee_id=?1",
    label: "Knowledge base article access",
  },
  {
    table: "asset_page_access",
    condition: "employee_id=?1",
    label: "Company assets access grants",
  },
  {
    table: "announcement_managers",
    condition: "employee_id=?1",
    label: "Announcement manager grants",
  },
  {
    table: "time_project_members",
    condition: "employee_id=?1",
    label: "Project assignments",
  },
  {
    table: "leave_balances",
    condition: "employee_id=?1 AND used=0 AND adjustment=0",
    label: "Unused leave balances",
  },
  // Account activity and sessions.
  {
    table: "announcement_comments",
    condition: `user_id IN ${ACCOUNTS}`,
    label: ANNOUNCEMENTS,
  },
  {
    table: "announcement_reactions",
    condition: `user_id IN ${ACCOUNTS}`,
    label: ANNOUNCEMENTS,
  },
  {
    table: "announcement_poll_responses",
    condition: `user_id IN ${ACCOUNTS}`,
    label: ANNOUNCEMENTS,
  },
  {
    table: "announcement_dismissals",
    condition: `user_id IN ${ACCOUNTS}`,
    label: ANNOUNCEMENTS,
  },
  {
    table: "notifications",
    condition: ACCOUNT_OR_EMAIL,
    label: "In-app notifications",
  },
  {
    table: "notification_outbox",
    condition: ACCOUNT_OR_EMAIL,
    label: "Pending notification records",
  },
  {
    table: "employee_view_previews",
    condition: `target_employee_id=?1 OR target_user_id IN ${ACCOUNTS} OR actor_user_id IN ${ACCOUNTS}`,
    label: "View-as preview sessions",
  },
  {
    table: "web_sessions",
    condition: `user_id IN ${ACCOUNTS}`,
    label: SESSIONS,
  },
  { table: "client_sessions", condition: ACCOUNT_OR_EMAIL, label: SESSIONS },
  {
    table: "oauth_authorization_codes",
    condition: ACCOUNT_OR_EMAIL,
    label: SESSIONS,
  },
  { table: "mobile_push_tokens", condition: ACCOUNT_OR_EMAIL, label: SESSIONS },
  {
    table: "protected_admin_accounts",
    condition: `granted_by_user_id IN ${ACCOUNTS}`,
    clear: "granted_by_user_id",
    label: "Administrator protection grants, grantor cleared",
  },
  {
    table: "employee_invitation_attempts",
    condition: `employee_id=?1 OR account_user_id IN ${ACCOUNTS}`,
    countOnly: true,
    label: "Invitation history, unlinked from the profile",
  },
  {
    table: "employee_invitation_attempts",
    condition: `actor_user_id IN ${ACCOUNTS} AND employee_id IS NOT ?1`,
    countOnly: true,
    label: "Invitations sent by this person, sender cleared",
  },
  { table: "users", condition: "employee_id=?1", label: "System account" },
  { table: "employees", condition: "id=?1", label: "Employee profile" },
];

const compact = (sql: string) => sql.replace(/\s+/g, " ").trim();

export const employeeDeletionCleanupStatements = steps
  .filter((step) => !step.countOnly)
  .map((step) =>
    compact(
      `${step.clear ? `UPDATE ${step.table} SET ${step.clear}=NULL` : `DELETE FROM ${step.table}`}
        WHERE (${step.condition}) AND ${PROCEED}`,
    ),
  );

/**
 * Counts for the confirmation dialog, using the very conditions the cleanup
 * runs, so the preview matches what happens. Bind ?1 employee id, ?2 email.
 */
export type EmployeeDeletionOutcomeCount = {
  label: string;
  outcome: "removed" | "retained";
  sql: string;
};

export const employeeDeletionOutcomeCounts: EmployeeDeletionOutcomeCount[] =
  steps.map((step) => ({
    label: step.label,
    outcome: step.clear || step.countOnly ? "retained" : "removed",
    sql: compact(
      `SELECT COUNT(*) AS count FROM ${step.table} WHERE (${step.condition})`,
    ),
  }));

/** Highest ?N in a statement: D1 needs exactly that many bound values. */
export function highestParameter(sql: string) {
  return Math.max(0, ...[...sql.matchAll(/\?(\d+)/g)].map((m) => Number(m[1])));
}

/** Audit key that ties a deletion request to one profile. */
export function employeeDeletionAuditKey(
  employeeId: number,
  requestId: string,
) {
  return `${employeeId}:${requestId}`;
}
