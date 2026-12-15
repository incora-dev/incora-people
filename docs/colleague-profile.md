# Colleague profile and work phone

An employee who opens another person's profile sees a short version of it: who the person is, how to reach them, and their position. Private, HR and termination data is left out on the server, not only hidden on the page. The work phone is a separate field that everyone can see; the mobile phone stays private.

Trello: [card #49](https://trello.com/c/sl7gPah8). Released in PR #66 with migration `0081_employee_work_phone`.

## Who sees what

| Viewer                             | Profile                                                                                                                                                                           |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Employee, someone else's profile   | Colleague profile (below)                                                                                                                                                         |
| Employee, own profile              | Full profile, including tax code, contract end, passport and legal entity; HR-only documents stay hidden. In “log in as” only if the administrator holds the sensitive-data grant |
| Manager, HR Admin, Super Admin     | Full profile, according to their permissions                                                                                                                                      |
| Administrator signed in as someone | The same as that person ([Login as Employee](login-as-employee.md))                                                                                                               |

The rule depends on the role only (`isColleagueView` in `modules/people/directory.ts`). Permissions granted to the Employee role in settings do not turn the full profile on.

## What the colleague profile contains

**Особисте**

| Block               | Fields                                                                                                    |
| ------------------- | --------------------------------------------------------------------------------------------------------- |
| Особиста інформація | First name, last name, work email                                                                         |
| Контакти            | Work phone                                                                                                |
| Головна             | Work email, start date, employment type, position, level, department, division, location, time at company |
| Менеджер            | Photo, name, position                                                                                     |

**Робота**

| Block           | Fields                                                                           |
| --------------- | -------------------------------------------------------------------------------- |
| Посади          | Position, level, department, location, manager                                   |
| Статус роботи   | Employment type                                                                  |
| Цикл зайнятості | Start date, time at company, experience before employment, total work experience |

Experience is shown as a total only, without the previous employers. It is `—` when the person has no dated experience records.

There is no **Активи** tab. An employee who is the person's direct manager still gets **Відпустки**, and **Час** if their role may approve time (`getProfileTabAccess`).

## Related limits for the Employee role

- **Former colleagues:** the profile of a person who has left returns 404. A colleague's manager card can still link to such a profile.
- **Not invited yet:** these profiles also return 404, as for anyone without `managePeople`.
- **People list:** level, team, technologies, probation and termination data are removed (`withStaffingAccess`). Level is visible in the profile but not in the list.
- **Documents:** only roles with `managePeople` upload files, including to the employee's own profile (`POST /api/employees/[id]/documents`).
- **Certificates:** only their own certificate files can be downloaded, including by direct link, unless the role is granted access to sensitive data (`modules/files/authorization.ts`).

## Work phone

- **Seeing it:** **Контакти** in every profile, for all roles. An empty value reads **Не вказано**.
- **Editing it:** **Редагувати профіль → Робочий телефон**, for anyone with `managePeople`. Access to sensitive data is not needed. Up to 50 characters, with no format check.
- **Storage:** `employees.work_phone`. The private mobile number is `employees.phone`; nothing is copied between them.
- **Not covered:** the create form, CSV import and export, and the mobile app's screens.

## API

| Route                       | For the Employee role                                                                                                                                                                   |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/v1/people/[id]`   | Someone else: only the fields listed in `toColleagueProfile`, and `records: []`. Own profile: the full response with `privateDetails` (tax code, contract end, passport, legal entity). |
| `GET /api/v1/people`        | The same fields as before, with the hidden ones set to `null`; `lifecycleStatus` reads `working` during probation.                                                                      |
| `PATCH /api/employees/[id]` | Requires `managePeople`. Omitting `workPhone` keeps the saved number; an empty string clears it.                                                                                        |

`GET /api/v1/people/[id]` returns `workPhone` to every role.

## How it works

- **Page:** `app/employees/[id]/page.tsx` computes `colleagueView` and renders `ColleaguePersonalTab` and `ColleagueWorkTab` (`components/profile/ColleagueProfileTabs.tsx`). Assets are not loaded, and profile records are cut down to experience, which is used only for the totals.
- **Skills in the edit form:** saving a profile replaces all skills. The page therefore keeps skill records when the viewer may edit, even in the colleague profile. Do not remove this, or a save would erase them.

## Adding new code

- **A new profile field** appears only in the full profile. To show it to colleagues, add it to `ColleagueProfileTabs.tsx` and, for the API, to `toColleagueProfile`.
- **A new field in `getEmployeeDirectory`** reaches the Employee role through `GET /api/v1/people`. If it is private, clear it in `withStaffingAccess`.
- **A new profile tab** must check `colleagueView` or go through `getProfileTabAccess`.

## Migration and troubleshooting

Apply the migration before the code. If a profile shows the text `work_phone` instead of a number, the database has no such column: SQLite reads the unknown quoted name as text. Saving a profile fails in that case.

Locally this can happen even after `npm run db:migrate:local:built`. `npm run dev` and the production build can use different local databases, because the database is chosen by `CLOUDFLARE_D1_DATABASE_ID`, and `.env.production.local` applies only to the build. Migrate the database that the dev server uses.

## Tests

- `tests/employee-people-access.test.mjs`: who gets the colleague profile, the exact fields on both tabs and in the API, and the People list limits.
- `tests/employee-work-phone.test.mjs`: saves both phones through the real route on the migrated schema, and checks certificate access per role.
