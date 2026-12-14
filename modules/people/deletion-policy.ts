import { z } from "zod";

export const deleteErroneousEmployeeSchema = z.object({
  requestId: z.string().uuid(),
  confirmationName: z.string().trim().min(1).max(240),
  confirmsErroneousTestRecord: z.literal(true),
});

export type EmployeeDeletionForeignKey = {
  parent: string;
  table: string;
  column: string;
};

/**
 * block  – the rows must be resolved by people before the profile can go.
 * delete – the rows are removed together with the profile.
 * unlink – the rows belong to someone else and only lose the reference.
 */
export type EmployeeDeletionReferenceDisposition =
  "block" | "delete" | "unlink";

type ReferencePolicy = {
  disposition: EmployeeDeletionReferenceDisposition;
  category: string;
  /** Extra SQL appended to the blocking count; ?1 is the employee id. */
  countFilter?: string;
};

const block = (category: string, countFilter?: string): ReferencePolicy => ({
  disposition: "block",
  category,
  countFilter,
});
const remove = (category: string): ReferencePolicy => ({
  disposition: "delete",
  category,
});
const unlink = (category: string): ReferencePolicy => ({
  disposition: "unlink",
  category,
});

const TIMEKEEPING = "Timekeeping records";
const ONE_ON_ONE = "1:1 records";
const SESSIONS = "Sign-in sessions and devices";
const ANNOUNCEMENTS = "Announcement comments, reactions and votes";
const PREVIEWS = "View-as preview sessions";
const INVITATIONS = "Invitation history, unlinked from the profile";

/**
 * Every foreign key to employees or users that deletion knows how to handle.
 * Keys are parent.table.column. Anything missing blocks (fail closed), and
 * every "delete" or "unlink" entry needs a statement in deletion-plan.ts.
 */
const referencePolicies: Record<string, ReferencePolicy> = {
  // Blocking: people must resolve these first.
  "employees.employees.manager_id": block("Subordinates"),
  "employees.employment_history.manager_id": block(
    "Manager in other employees' history",
  ),
  "employees.org_units.lead_employee_id": block(
    "Team or department leadership",
  ),
  "employees.people_tasks.assignee_employee_id": block("Assigned tasks"),
  "employees.leave_requests.employee_id": block("Leave records"),
  "employees.leave_ledger.employee_id": block("Leave records"),
  "employees.leave_balance_adjustments.employee_id": block("Leave records"),
  "employees.leave_balances.employee_id": block(
    "Leave records",
    " AND (used<>0 OR adjustment<>0)",
  ),
  "employees.reimbursement_requests.employee_id": block("Expense records"),
  "employees.employee_document_folders.employee_id": block(
    "Retained documents or files",
  ),
  "employees.stored_files.owner_employee_id": block(
    "Retained documents or files",
  ),
  "employees.asset_events.next_employee_id": block("Asset records"),
  "employees.asset_events.previous_employee_id": block("Asset records"),
  "employees.company_assets.assigned_employee_id": block("Asset records"),
  "employees.inventory_items.assigned_employee_id": block("Asset records"),
  "employees.inventory_item_assignments.employee_id": block("Asset records"),
  "employees.bug_reports.employee_id": block("Bug reports"),
  "users.bug_reports.reporter_user_id": block("Bug reports"),
  // Append-only in the database: it cannot be deleted or unlinked.
  "users.employee_view_preview_audit.actor_user_id": block("View-as audit log"),
  "users.protected_admin_accounts.user_id": block("Administrator protection"),

  // Deleted with the profile.
  "employees.users.employee_id": remove("System account"),
  "employees.employment_history.employee_id": remove(
    "Employment or termination history",
  ),
  "employees.employee_terminations.employee_id": remove(
    "Employment or termination history",
  ),
  "employees.employee_compensations.employee_id": remove(
    "Compensation or payroll history",
  ),
  "employees.one_on_one_plans.employee_id": remove(ONE_ON_ONE),
  "employees.one_on_one_meetings.employee_id": remove(ONE_ON_ONE),
  "users.one_on_one_conversation_notes.author_user_id": remove(ONE_ON_ONE),
  "users.one_on_one_note_recipients.user_id": remove(ONE_ON_ONE),
  "users.one_on_one_note_recipients.granted_by_user_id": remove(ONE_ON_ONE),
  "employees.time_entries.employee_id": remove(TIMEKEEPING),
  "employees.time_corrections.employee_id": remove(TIMEKEEPING),
  "employees.timesheet_periods.employee_id": remove(TIMEKEEPING),
  "employees.work_schedules.employee_id": remove(TIMEKEEPING),
  "employees.work_mode_entries.employee_id": remove("Work mode records"),
  "employees.employee_private_details.employee_id": remove(
    "Private personal details",
  ),
  "employees.employee_profile_records.employee_id": remove(
    "Employee profile records",
  ),
  "employees.game_scores.employee_id": remove("Game scores"),
  "employees.knowledge_article_access.employee_id": remove(
    "Knowledge base article access",
  ),
  "employees.asset_page_access.employee_id": remove(
    "Company assets access grants",
  ),
  "employees.announcement_managers.employee_id": remove(
    "Announcement manager grants",
  ),
  "employees.time_project_members.employee_id": remove("Project assignments"),
  "users.web_sessions.user_id": remove(SESSIONS),
  "users.client_sessions.user_id": remove(SESSIONS),
  "users.oauth_authorization_codes.user_id": remove(SESSIONS),
  "users.mobile_push_tokens.user_id": remove(SESSIONS),
  "users.notifications.user_id": remove("In-app notifications"),
  "users.notification_outbox.user_id": remove("Pending notification records"),
  "users.announcement_comments.user_id": remove(ANNOUNCEMENTS),
  "users.announcement_reactions.user_id": remove(ANNOUNCEMENTS),
  "users.announcement_poll_responses.user_id": remove(ANNOUNCEMENTS),
  "users.announcement_dismissals.user_id": remove(ANNOUNCEMENTS),
  "employees.employee_view_previews.target_employee_id": remove(PREVIEWS),
  "users.employee_view_previews.target_user_id": remove(PREVIEWS),
  "users.employee_view_previews.actor_user_id": remove(PREVIEWS),

  // Other people's records: kept, only the reference is cleared.
  "employees.employee_terminations.task_transfer_employee_id": unlink(
    "Other employees' terminations, task recipient cleared",
  ),
  "employees.announcements.created_by_employee_id": unlink(
    "Announcements, author cleared",
  ),
  "users.protected_admin_accounts.granted_by_user_id": unlink(
    "Administrator protection grants, grantor cleared",
  ),
  "users.one_on_one_meetings.creator_user_id": unlink(
    "Other employees' 1:1 meetings, creator cleared",
  ),
  "employees.employee_invitation_attempts.employee_id": unlink(INVITATIONS),
  "users.employee_invitation_attempts.account_user_id": unlink(INVITATIONS),
  "users.employee_invitation_attempts.actor_user_id": unlink(
    "Invitations sent by this person, sender cleared",
  ),
};

function referencePolicy(reference: EmployeeDeletionForeignKey) {
  return referencePolicies[
    `${reference.parent}.${reference.table}.${reference.column}`
  ];
}

export function classifyEmployeeDeletionReference(
  reference: EmployeeDeletionForeignKey,
): EmployeeDeletionReferenceDisposition {
  return referencePolicy(reference)?.disposition ?? "block";
}

export function employeeDeletionReferenceCategory(
  reference: EmployeeDeletionForeignKey,
) {
  return (
    referencePolicy(reference)?.category ?? "Other linked business records"
  );
}

export function employeeDeletionReferenceCountFilter(
  reference: EmployeeDeletionForeignKey,
) {
  return referencePolicy(reference)?.countFilter ?? "";
}

export type EmployeeDeletionBlockingRecord = {
  category: string;
  count: number;
};

export type EmployeeDeletionOutcome = {
  label: string;
  count: number;
};

/** Merges per-table counts into one entry per category, largest first. */
export function summarizeEmployeeDeletionBlockers(
  entries: { category: string; count: number }[],
): EmployeeDeletionBlockingRecord[] {
  const totals = new Map<string, number>();
  for (const { category, count } of entries) {
    if (count > 0) totals.set(category, (totals.get(category) ?? 0) + count);
  }
  return [...totals.entries()]
    .map(([category, count]) => ({ category, count }))
    .sort((a, b) => b.count - a.count || a.category.localeCompare(b.category));
}

export type EmployeeDeletionCandidate = {
  actorUserId: number | null;
  /** Accounts linked to the profile; none is allowed. */
  targetUserIds: number[];
  targetRoles: string[];
  protectedIdentity: boolean;
  blockedReferenceCount: number;
  confirmationName: string;
  employeeName: string;
  confirmsErroneousTestRecord: boolean;
};

export type EmployeeDeletionBlocker =
  "self" | "protected" | "linked_records" | "confirmation";

export function employeeDeletionBlocker(
  candidate: EmployeeDeletionCandidate,
): EmployeeDeletionBlocker | null {
  if (
    candidate.actorUserId !== null &&
    candidate.targetUserIds.includes(candidate.actorUserId)
  ) {
    return "self";
  }
  if (
    candidate.protectedIdentity ||
    candidate.targetRoles.includes("super_admin")
  ) {
    return "protected";
  }
  if (candidate.blockedReferenceCount > 0) return "linked_records";
  if (
    !isEmployeeDeletionConfirmed(
      candidate.confirmationName,
      candidate.employeeName,
      candidate.confirmsErroneousTestRecord,
    )
  ) {
    return "confirmation";
  }
  return null;
}

export function employeeDeletionError(blocker: EmployeeDeletionBlocker) {
  const messages: Record<EmployeeDeletionBlocker, string> = {
    self: "You cannot delete your own account.",
    protected: "Protected administrator identities cannot be deleted.",
    linked_records:
      "This profile has linked records that block permanent deletion.",
    confirmation:
      "Confirm that this is an erroneous or test employee and type the employee name exactly.",
  };
  return messages[blocker];
}

export function isEmployeeDeletionConfirmed(
  confirmationName: string,
  employeeName: string,
  attested: boolean,
) {
  const normalize = (value: string) =>
    value.trim().replace(/\s+/g, " ").toLocaleLowerCase("uk-UA");
  const entered = confirmationName.trim();
  return (
    attested &&
    entered.length > 0 &&
    entered.length <= 240 &&
    normalize(entered) === normalize(employeeName)
  );
}
