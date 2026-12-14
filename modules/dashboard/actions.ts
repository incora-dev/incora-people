import {
  and,
  asc,
  eq,
  gte,
  inArray,
  isNull,
  lte,
  ne,
  notExists,
  or,
  sql,
  type Column,
} from "drizzle-orm";
import { getD1, getDb } from "@/db";
import {
  announcementPollResponses,
  announcementPolls,
  announcements,
  employees,
  leaveRequests,
  oneOnOneMeetings,
  oneOnOnePlans,
  peopleTasks,
  reimbursementRequests,
} from "@/db/schema";
import {
  hasOrganizationScope,
  type AccessPolicy,
  type CurrentUser,
} from "@/lib/auth";
import { announcementTitleText } from "@/modules/announcements/content";
import { employeeInvitationStateSql } from "@/modules/invitations/state-sql";
import { classifyOneOnOnePlan } from "@/modules/one-on-one/domain";
import { dueDateForPlan } from "@/modules/one-on-one/queries";
import { getPendingCorrections } from "@/modules/time/queries";
import { getDateContext } from "@/modules/shared/date";

export type ActionItem = {
  key: string;
  kind:
    | "task"
    | "leave"
    | "expense"
    | "correction"
    | "one_on_one"
    | "poll"
    | "invitation";
  title: string;
  /** Due date for tasks and 1:1s, otherwise the request's own date. */
  date: string | null;
  overdue: boolean;
  href: string;
};

/**
 * What waits on the user: open tasks, approvals within their manager or HR
 * scope, overdue 1:1s they run, unanswered polls and, for HR, expired
 * invitations. Own requests are never listed. Overdue items come first.
 */
export async function getActionItems(
  user: CurrentUser,
  access: AccessPolicy,
  at: Date = new Date(),
): Promise<ActionItem[]> {
  const db = getDb();
  const date = getDateContext(at);
  const now = at.toISOString();
  const me = user.employeeId ?? -1;
  // While signed in as someone, the administrator's own requests stay hidden.
  const actor = user.previewActorEmployeeId ?? -1;
  const orgScope = hasOrganizationScope(user);
  const inScope = (employeeId: Column) =>
    and(
      ne(employeeId, me),
      ne(employeeId, actor),
      orgScope ? undefined : eq(employees.managerId, me),
    );
  const none = Promise.resolve([]);

  const [tasks, leave, expenses, corrections, plans, polls, invitations] =
    await Promise.all([
      db
        .select({
          id: peopleTasks.id,
          title: peopleTasks.title,
          dueDate: peopleTasks.dueDate,
        })
        .from(peopleTasks)
        .where(
          and(
            eq(peopleTasks.assigneeEmployeeId, me),
            ne(peopleTasks.status, "done"),
          ),
        )
        .orderBy(
          sql`${peopleTasks.dueDate} IS NULL`,
          asc(peopleTasks.dueDate),
          asc(peopleTasks.id),
        ),
      // The same rule as the Leave page's approvals list.
      access.approveLeave && (orgScope || user.role === "manager")
        ? db
            .select({
              id: leaveRequests.id,
              firstName: employees.firstName,
              lastName: employees.lastName,
              startDate: leaveRequests.startDate,
            })
            .from(leaveRequests)
            .innerJoin(employees, eq(leaveRequests.employeeId, employees.id))
            .where(
              and(
                eq(leaveRequests.status, "pending"),
                inScope(leaveRequests.employeeId),
              ),
            )
            .orderBy(asc(leaveRequests.startDate))
        : none,
      // The same rule as the Reimbursements page's approve switch.
      access.approveExpenses && (orgScope || user.role === "manager")
        ? db
            .select({
              id: reimbursementRequests.id,
              firstName: employees.firstName,
              lastName: employees.lastName,
              expenseDate: reimbursementRequests.expenseDate,
            })
            .from(reimbursementRequests)
            .innerJoin(
              employees,
              eq(reimbursementRequests.employeeId, employees.id),
            )
            .where(
              and(
                eq(reimbursementRequests.status, "pending"),
                inScope(reimbursementRequests.employeeId),
              ),
            )
            .orderBy(asc(reimbursementRequests.expenseDate))
        : none,
      access.approveTime ? getPendingCorrections(user) : none,
      // The 1:1 page is for people managers; list the plans they run.
      access.managePeople
        ? db
            .select({
              plan: oneOnOnePlans,
              firstName: employees.firstName,
              lastName: employees.lastName,
            })
            .from(oneOnOnePlans)
            .innerJoin(employees, eq(oneOnOnePlans.employeeId, employees.id))
            .where(
              and(
                eq(oneOnOnePlans.active, true),
                sql`lower(${oneOnOnePlans.facilitatorEmail}) = ${user.email.trim().toLowerCase()}`,
                inArray(employees.status, ["active", "on_leave"]),
              ),
            )
        : none,
      db
        .select({
          announcementId: announcements.id,
          title: announcements.title,
          question: announcementPolls.question,
          publishedAt: announcements.publishedAt,
        })
        .from(announcementPolls)
        .innerJoin(
          announcements,
          eq(announcementPolls.announcementId, announcements.id),
        )
        .where(
          and(
            eq(announcementPolls.active, true),
            eq(announcements.active, true),
            lte(announcements.publishedAt, now),
            or(
              isNull(announcements.expiresAt),
              gte(announcements.expiresAt, now),
            ),
            notExists(
              db
                .select({ id: announcementPollResponses.id })
                .from(announcementPollResponses)
                .where(
                  and(
                    eq(announcementPollResponses.pollId, announcementPolls.id),
                    user.userId
                      ? or(
                          eq(announcementPollResponses.userId, user.userId),
                          eq(announcementPollResponses.userEmail, user.email),
                        )
                      : eq(announcementPollResponses.userEmail, user.email),
                  ),
                ),
            ),
          ),
        )
        .orderBy(asc(announcements.publishedAt)),
      access.managePeople
        ? getD1()
            .prepare(
              `SELECT id, first_name AS firstName, last_name AS lastName
                 FROM employees
                WHERE status IN ('active', 'on_leave')
                  AND ${employeeInvitationStateSql("employees.id")} = 'expired'
                ORDER BY first_name, last_name, id`,
            )
            .all<{ id: number; firstName: string; lastName: string }>()
            .then(({ results }) => results)
        : none,
    ]);

  const planIds = plans.map(({ plan }) => plan.id);
  const meetings = planIds.length
    ? await db
        .select()
        .from(oneOnOneMeetings)
        .where(
          and(
            inArray(oneOnOneMeetings.planId, planIds),
            isNull(oneOnOneMeetings.deletedAt),
          ),
        )
    : [];

  const name = (person: { firstName: string; lastName: string }) =>
    `${person.firstName} ${person.lastName}`;
  const items: ActionItem[] = [
    ...tasks.map((task) => ({
      key: `task-${task.id}`,
      kind: "task" as const,
      title: task.title,
      date: task.dueDate,
      overdue: Boolean(task.dueDate && task.dueDate < date.today),
      href: "/tasks",
    })),
    ...leave.map((request) => ({
      key: `leave-${request.id}`,
      kind: "leave" as const,
      title: name(request),
      date: request.startDate,
      overdue: false,
      href: "/leave#approvals",
    })),
    ...expenses.map((request) => ({
      key: `expense-${request.id}`,
      kind: "expense" as const,
      title: name(request),
      date: request.expenseDate,
      overdue: false,
      href: "/expenses",
    })),
    ...corrections
      .filter(
        (correction) =>
          correction.employeeId !== me && correction.employeeId !== actor,
      )
      .map((correction) => ({
        key: `correction-${correction.id}`,
        kind: "correction" as const,
        title: `${correction.employeeFirstName} ${correction.employeeLastName}`,
        date: correction.requestedClockIn.slice(0, 10),
        overdue: false,
        href: "/time/team",
      })),
    ...plans.flatMap(({ plan, ...person }) => {
      const dueAt = dueDateForPlan(
        plan,
        meetings.filter((meeting) => meeting.planId === plan.id),
      );
      return classifyOneOnOnePlan({ ...plan, dueAt }, date.today) === "overdue"
        ? [
            {
              key: `one-on-one-${plan.id}`,
              kind: "one_on_one" as const,
              title: name(person),
              date: dueAt,
              overdue: true,
              href: "/one-on-one",
            },
          ]
        : [];
    }),
    ...polls.map((poll) => ({
      key: `poll-${poll.announcementId}`,
      kind: "poll" as const,
      title: poll.question || announcementTitleText(poll.title),
      date: poll.publishedAt.slice(0, 10),
      overdue: false,
      href: `/announcements/${poll.announcementId}`,
    })),
    ...invitations.map((person) => ({
      key: `invitation-${person.id}`,
      kind: "invitation" as const,
      title: name(person),
      date: null,
      overdue: true,
      href: `/employees/${person.id}`,
    })),
  ];
  // Stable sort keeps each group's own order.
  return items.sort((a, b) => Number(b.overdue) - Number(a.overdue));
}
