# Login as Employee

A Super Admin or HR Admin can sign in as an employee to see and do exactly what that employee can: check a problem they report, fill something in on their behalf, or verify their access. The administrator acts with the employee's own role, scope and permissions; administrator rights do not carry over. Every change made this way is credited to the administrator in the audit log.

Trello: [Login as Employee](https://trello.com/c/GJ8NPLlK). Released in PR #58 with migration `0079_audit_impersonator`.

## Using it

1. Open the employee's profile (`/employees/<id>`) and choose **Увійти як [ім'я]** in the profile actions menu.
2. The app reloads as that employee. A banner at the top reads **Ви увійшли як <ім'я та прізвище>**.
3. Work as usual: every page and action available to the employee is available.
4. Click **Повернутися до свого акаунту** in the banner to return to your own account on the profile you started from.

Signing out while signed in as an employee ends the employee login first. If the login ends on its own (see [Ending](#ending)), any page shows **Сесію працівника завершено** with the same return button.

## Who can sign in as whom

| Administrator | Can sign in as                      |
| ------------- | ----------------------------------- |
| Super Admin   | HR Admin, Manager, Employee         |
| HR Admin      | another HR Admin, Manager, Employee |
| Manager       | nobody                              |
| Employee      | nobody                              |

The target role must be the same as or lower than the administrator's (`canPreviewTargetRole`, ranks: employee 0, manager 1, HR Admin 2, Super Admin 3). In addition the target must be:

- not a Super Admin and not a protected admin account;
- not the administrator themselves;
- an enabled account linked to exactly one active employee whose work email matches the account email (`isEligiblePreviewTarget`).

The menu item is shown only when these rules pass; the API checks them again.

## What differs from the employee's own session

The administrator gets the employee's access, with these exceptions so that signing in as someone never adds rights:

- **No approving your own requests.** An administrator signed in as their manager or another HR Admin cannot approve or reject their own leave request, and it is left out of the pending approvals list (`isOwnRecord`).
- **No extra project rights.** The **Manage projects** grant applies only if both the employee and the administrator hold it. Super Admins hold it by role.
- **Private details follow the administrator's grant.** Tax code, contract end, passport and legal entity in the employee's own profile are shown only if the administrator's role has **View sensitive data** (`previewActorViewSensitiveData`, `canReadEmployeePrivateDetails`); otherwise they read **Обмежено**.
- **Private one-on-one notes stay private.** The employee's private notes (`private_author`) and their unshared legacy meeting notes are hidden, and private notes cannot be created or edited.
- **No nested logins.** Starting another employee login from inside one is rejected.
- **Super Admin-only operations** (permanent employee deletion, the announcement preview policy) stay unavailable, because the target is never a Super Admin.

## Ending

The employee login ends when:

- the administrator clicks **Повернутися до свого акаунту** or signs out;
- the administrator's own web session expires or is revoked (there is no separate time limit);
- the administrator or the target no longer qualifies: role changed, account disabled, the target became protected or a Super Admin, the employee was terminated or unlinked. This is checked on every request.

An ended login cannot be resumed; start a new one from the profile.

## Audit

Everything is visible in **Налаштування → Журнал аудиту**:

- `employee.login_as_started`, `employee.login_as_ended` and `employee.login_as_expired`, with the administrator as the actor and the employee's email in the details;
- every change made while signed in as an employee shows the employee as the actor with the administrator alongside: `employee@… (через admin@…)`. The administrator is stored in `audit_events.impersonator_email` and is also searchable and sortable.

A separate technical log, `employee_view_preview_audit`, records `preview_started`, `preview_ended`, `preview_expired` and denied attempts (`unauthorized_preview_attempt`) with a hash of the session reference, never the session id itself.

Rows in domain tables (for example `reviewer_email` on a leave request) record the employee, as if they had acted themselves. Use the audit log to tell who actually acted.

## How it works

- **Storage:** `employee_view_previews` holds one row per login, bound to the administrator's `web_sessions` row (`actor_web_session_id`). Status is `active`, `ended` or `expired`.
- **Start / exit:** `POST /api/view-as` with `{ "employeeId": <id> }` and `POST /api/view-as/exit` (`app/api/view-as/`). Both require a same-origin request and the administrator's own session (`getPreviewSessionOwner` in `lib/auth.ts`). Domain logic is in `modules/view-as/commands.ts`.
- **Identity swap:** `getCurrentUser` resolves the active login (`resolvePreviewSession`, `modules/view-as/session.ts`) and returns the employee as the current user, with `isPreview`, `previewActorEmail`, `previewActorEmployeeId` and `previewActorManageProjects` set. All authorization then runs against the employee.
- **Worker gate:** `decidePreviewRequest` (`modules/view-as/policy.ts`, used by `worker/index.ts`) allows everything while the login is active, except starting a nested login. Once expired it allows only static files, `/view-as-expired` and the exit call; other pages redirect to `/view-as-expired` and other APIs return 403.
- **UI:** the menu item is in `components/EmployeeProfileActions.tsx`, the banner in `components/AppShell.tsx` (`PreviewBanner`), the expired page in `app/view-as-expired/page.tsx`.
- **Demo mode** (`APP_MODE=demo`) has no Google session, so a local `web_sessions` row `demo-session-<userId>` is created when a login starts. The demo user's state is shared by everyone using that demo.

## Adding new code

- **Audit inserts** must set `impersonatorEmail: user.previewActorEmail ?? null` (raw SQL: the `impersonator_email` column). `tests/view-as.test.mjs` fails on any audit insert without it, apart from the listed exempt files.
- **Rules against acting on your own records** should use `isOwnRecord(user, employeeId)` rather than comparing `user.employeeId` alone.
- **Personal grants** like `manage_projects` must be capped by the administrator's own grant, as in `canManageProjects`.
- **Content private to the employee** should check `user.isPreview` to stay hidden.

## Tests

- `tests/view-as.test.mjs`: role and target rules, the worker gate, Ukrainian texts, audit attribution on every insert, the self-approval, project-grant and private-note safeguards.
- `tests/database-integration.test.mjs`: start, exit and expiry against D1, HR Admin targets, denied attempts, role demotion ending the login, audit rows.
