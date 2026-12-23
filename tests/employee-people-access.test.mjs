import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  isColleagueView,
  toColleagueProfile,
  withStaffingAccess,
} from "../modules/people/directory.ts";
import { canViewReimbursements } from "../modules/reimbursements/access.ts";
import { withoutTerminated } from "../modules/people/org-chart.ts";

const root = new URL("../", import.meta.url);
const source = (path) => readFile(new URL(path, root), "utf8");

test("people without managePeople get a flat People link and no org chart or 1:1, and reimbursements only as approvers", async () => {
  const [shell, mobile] = await Promise.all([
    source("components/AppShell.tsx"),
    source("components/MobileAppMenu.tsx"),
  ]);
  assert.match(
    shell,
    /!session\?\.access\.managePeople \? \(\s*<NavLink\s+href="\/employees"/,
  );
  for (const menu of [shell, mobile])
    assert.match(
      menu,
      /item\.href === "\/one-on-one" && !session\?\.access\.managePeople\) &&\s*!\(\s*item\.href === "\/expenses" &&\s*!session\?\.access\.managePeople &&\s*!session\?\.access\.approveExpenses/,
    );
  assert.match(
    mobile,
    /session\?\.access\.managePeople && \(\s*<Link[^>]*\s+href="\/org"/,
  );
});

test("org chart, 1:1 and reimbursements refuse direct access without the right", async () => {
  const [org, oneOnOne, oneOnOneApi, expenses, expensesApi, expenseReview] =
    await Promise.all([
      source("app/org/page.tsx"),
      source("app/one-on-one/page.tsx"),
      source("app/api/one-on-one/route.ts"),
      source("app/expenses/page.tsx"),
      source("app/api/reimbursements/route.ts"),
      source("app/api/reimbursements/[id]/route.ts"),
    ]);
  for (const page of [org, oneOnOne])
    assert.match(
      page,
      // The check comes before any data is loaded.
      /if \(!access\.managePeople\)\s*(\{\s*const \{ t \} = await getServerI18n\(\);\s*)?return \(\s*<section className="panel forbidden-panel p-5">[\s\S]*(getOrgPeople|getOneOnOneWorkspace)\(/,
    );
  assert.match(
    oneOnOneApi,
    /getAccessPolicy\(user\);\s*if \(!access\.managePeople\) return forbidden\(\);/,
  );
  assert.match(
    expenses,
    /if \(!canViewReimbursements\(access\)\)\s*return \(\s*<section className="panel forbidden-panel p-5">[\s\S]*await getReimbursementOverview\(/,
  );
  // GET and POST both check before reading or storing anything.
  assert.equal(
    expensesApi.match(
      /getCurrentUser\(\);\s*if \(!canViewReimbursements\(await getAccessPolicy\(user\)\)\)\s*return Response\.json\([^;]*status: 403/g,
    )?.length,
    2,
  );
  assert.match(
    expenseReview,
    /getAccessPolicy\(user\);\s*if \(!canViewReimbursements\(access\)\)\s*return Response\.json\([^;]*status: 403/,
  );
});

test("client API applies the same org chart and reimbursement rules", async () => {
  const [organization, overview, submit, reviews] = await Promise.all([
    source("app/api/v1/organization/route.ts"),
    source("app/api/v1/expenses/route.ts"),
    source("app/api/v1/expenses/submit/route.ts"),
    source("modules/approvals/client-reviews.ts"),
  ]);
  assert.match(
    organization,
    /if \(!access\.managePeople\)\s*return Response\.json\([^;]*status: 403[\s\S]*getOrgPeople\(/,
  );
  const denied =
    /if \(!canViewReimbursements\(await getAccessPolicy\(clientUser\.user\)\)\)\s*return Response\.json\([^;]*status: 403[\s\S]*(await getReimbursementOverview|request\.formData)\(/;
  assert.match(overview, denied);
  assert.match(submit, denied);
  // Covers withdrawal too, before the request is loaded.
  assert.match(
    reviews,
    /function reviewExpenseForClient\([\s\S]*?getAccessPolicy\(user\);\s*if \(!canViewReimbursements\(access\)\)\s*throw new ApprovalError\([^;]*403\);/,
  );
});

test("reimbursements open for HR and approving managers, not employees", () => {
  const can = (managePeople, approveExpenses) =>
    canViewReimbursements({ managePeople, approveExpenses });
  assert.equal(can(true, false), true);
  assert.equal(can(false, true), true);
  assert.equal(can(false, false), false);
});

test("staffing, probation and termination details are hidden from the Employee role only", () => {
  const person = {
    id: 1,
    location: "Lviv",
    level: "Middle",
    team: "Platform",
    technologies: "React",
    probationEnd: "2027-01-01",
    lifecycleStatus: "probation",
    lastWorkingDay: "2025-01-01",
    terminationType: "resignation",
    terminationReasons: "[]",
    rehireEligible: true,
  };
  assert.deepEqual(withStaffingAccess(person, "employee"), {
    id: 1,
    location: "Lviv",
    level: null,
    team: null,
    technologies: null,
    probationEnd: null,
    lifecycleStatus: "working",
    lastWorkingDay: null,
    terminationType: null,
    terminationReasons: null,
    rehireEligible: null,
  });
  for (const role of ["manager", "hr_admin", "super_admin"])
    assert.deepEqual(withStaffingAccess(person, role), person);
});

test("only the Employee role gets the colleague view, and never of themselves", () => {
  const viewer = (role, employeeId = 7) => ({ role, employeeId });
  assert.equal(isColleagueView(viewer("employee"), 8), true);
  assert.equal(isColleagueView(viewer("employee", null), 8), true);
  assert.equal(isColleagueView(viewer("employee"), 7), false);
  for (const role of ["manager", "hr_admin", "super_admin"])
    assert.equal(isColleagueView(viewer(role), 8), false);
});

test("colleague profile keeps the level and drops everything not listed", () => {
  const allowed = {
    id: 1,
    firstName: "Synthetic",
    lastName: "Person",
    email: "person@example.test",
    workPhone: "+380000000001",
    jobTitle: "Engineer",
    employmentType: "Full-time",
    level: "Middle",
    department: "Engineering",
    division: "Ukraine",
    location: "Lviv",
    managerId: 2,
    managerName: "Synthetic Manager",
    startDate: "2024-01-01",
    status: "active",
    photoFileId: null,
  };
  assert.deepEqual(
    toColleagueProfile({
      ...allowed,
      phone: "+380000000000",
      probationEnd: "2024-04-01",
      lifecycleStatus: "working",
      rehireEligible: true,
      technologies: "React",
    }),
    allowed,
  );
});

test("People page and client API apply the staffing rule", async () => {
  const [page, directory, list, detail] = await Promise.all([
    source("app/employees/page.tsx"),
    source("components/EmployeeDirectory.tsx"),
    source("app/api/v1/people/route.ts"),
    source("app/api/v1/people/[id]/route.ts"),
  ]);
  assert.match(
    page,
    /visibleEmployees = employees\.map\(\(employee\) =>\s*withStaffingAccess\(employee, user\.role\),?\s*\);\s*const directoryEmployees = visibleEmployees\.map\(/,
  );
  assert.match(page, /showStaffing=\{canViewStaffingDetails\(user\.role\)\}/);
  const employeeColumns = directory.match(
    /const employeeRoleColumns = \[([^\]]*)\]/,
  )[1];
  assert.deepEqual(employeeColumns.match(/\w+/g), [
    "person",
    "position",
    "department",
    "location",
    "manager",
    "hireDate",
    "open",
  ]);
  assert.match(
    directory,
    /showStaffing\s*\? allColumns\s*: allColumns\s*\.filter\(\(\{ key \}\) => employeeRoleColumns\.includes\(key\)\)/,
  );
  // Shown on laptops too, not only on wide screens.
  for (const key of [
    "position",
    "level",
    "department",
    "technologies",
    "team",
    "location",
    "manager",
    "hireDate",
  ])
    assert.match(
      directory,
      new RegExp(`key: "${key}",[^}]*?hideBelow: phone`),
      key,
    );
  // Redacted before the search, which also matches the team name.
  assert.match(
    list,
    /withStaffingAccess\(person, clientUser\.user\.role\)[\s\S]*person\.team/,
  );
  // The colleague view returns before any profile record is loaded.
  assert.match(
    detail,
    /if \(isColleagueView\(client\.user, employeeId\)\)\s*return Response\.json\(\{\s*employee: toColleagueProfile\([\s\S]*?records: \[\],[\s\S]*getEmployeeProfileRecords\(/,
  );
});

test("web profile shows the Employee role only the colleague tabs", async () => {
  const [profile, tabs, files] = await Promise.all([
    source("app/employees/[id]/page.tsx"),
    source("components/profile/ColleagueProfileTabs.tsx"),
    source("modules/files/authorization.ts"),
  ]);
  assert.match(
    profile,
    /colleagueView = isColleagueView\(user, employee\.id\)/,
  );
  assert.match(profile, /content: colleagueView \? \(\s*<ColleaguePersonalTab/);
  assert.match(profile, /content: colleagueView \? \(\s*<ColleagueWorkTab/);
  assert.match(
    profile,
    /\.\.\.\(colleagueView\s*\? \[\]\s*: \[\s*\{\s*id: "assets"/,
  );
  // Dropped on load, so no client prop receives them.
  assert.match(
    profile,
    /colleagueView\s*\? records\.filter\(\s*\(record\) =>\s*record\.kind === "experience" \|\|\s*\(canEditEmployee && record\.kind === "skill"\),?\s*\)/,
  );
  // Former colleagues are hidden, as in the People list.
  assert.match(
    profile,
    /if \(colleagueView && employee\.status === "inactive"\) notFound\(\);/,
  );
  // Every other view shows the work phone too.
  assert.match(
    profile,
    /label=\{t\("Work phone"\)\}\s*value=\{phoneLink\(employee\.workPhone\)\}/,
  );
  assert.match(
    profile,
    /colleagueView\s*\? Promise\.resolve\(\[\]\)\s*: getEmployeeAssets\(/,
  );
  const [personal, work] = tabs.split("export function ColleagueWorkTab");
  const labels = (text) =>
    [...text.matchAll(/label=\{t\("([^"]+)"\)\}/g)].map(([, label]) => label);
  assert.deepEqual(labels(personal), [
    "First name",
    "Last name",
    "Work email",
    "Work phone",
    "Work email",
    "Start date",
    "Employment type",
    "Position",
    "Level",
    "Department",
    "Division",
    "Location",
    "Time at company",
  ]);
  assert.deepEqual(labels(work), [
    "Position",
    "Location",
    "Level",
    "Department",
    "Manager",
    "Employment type",
    "Start date",
    "Experience before employment",
    "Time at company",
    "Total work experience",
  ]);
  assert.match(
    files,
    /record\.kind === "certificate_attachment" &&\s*canViewStaffingDetails\(user\.role\)/,
  );
});

test("People table is paged and every filter returns to page 1", async () => {
  const directory = await source("components/EmployeeDirectory.tsx");
  assert.match(directory, /pageSize=\{visible\.length > 0 \? 20 : false\}/);
  assert.match(directory, /page=\{page\}\s*onPageChange=\{setPage\}/);
  for (const setter of [
    "setQuery",
    "setFilters",
    "setLifecycleFilter",
    "setInvitationFilter",
  ])
    assert.match(
      directory,
      new RegExp(`${setter}\\([^;]*\\);\\s*setPage\\(1\\);`),
      setter,
    );
  assert.doesNotMatch(directory, /onChange=\{setFilters\}/);
});

test("an employee sees their own HR-private fields but not HR-only documents", async () => {
  const [page, clientProfile] = await Promise.all([
    source("app/employees/[id]/page.tsx"),
    source("app/api/v1/people/[id]/route.ts"),
  ]);
  for (const file of [page, clientProfile])
    assert.match(file, /canReadEmployeePrivateDetails\(\s*employee(\.id|Id),/);
  assert.match(
    page,
    /getEmployeeDocuments\(employee\.id, access\.viewSensitiveData\)/,
  );
  assert.match(
    page,
    /getEmployeeDocumentFolders\(employee\.id, access\.viewSensitiveData\)/,
  );
});

test("only people administrators upload employee documents", async () => {
  const [page, route] = await Promise.all([
    source("app/employees/[id]/page.tsx"),
    source("app/api/employees/[id]/documents/route.ts"),
  ]);
  assert.match(page, /canUpload=\{access\.managePeople\}/);
  assert.match(
    route,
    /export async function POST[\s\S]*?if \(!access\.managePeople\) \{\s*return Response\.json\(\s*\{ error: "People administration access required\." \}/,
  );
});

test("the org chart leaves out terminated employees and keeps their reports attached", async () => {
  const person = (id, managerId, status = "active") => ({
    id,
    managerId,
    status,
  });
  assert.deepEqual(
    withoutTerminated([
      person(1, null),
      person(2, 1, "inactive"),
      person(3, 2, "inactive"),
      person(4, 3),
      person(5, 2),
      person(6, 99),
    ]),
    [person(1, null), person(4, 1), person(5, 1), person(6, 99)],
  );
  // A loop of terminated managers ends at the top, not in an endless walk.
  assert.deepEqual(
    withoutTerminated([
      person(1, 2, "inactive"),
      person(2, 1, "inactive"),
      person(3, 1),
    ]),
    [person(3, null)],
  );
  const route = await source("app/api/v1/organization/route.ts");
  assert.match(route, /includeInactive: true/);
});
