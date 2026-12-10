import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { withStaffingAccess } from "../modules/people/directory.ts";
import { canViewReimbursements } from "../modules/reimbursements/access.ts";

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
      /if \(!access\.managePeople\)\s*(\{\s*const \{ t \} = await getServerI18n\(\);\s*)?return \(\s*<section className="panel forbidden-panel">[\s\S]*(getOrgPeople|getOneOnOneWorkspace)\(/,
    );
  assert.match(
    oneOnOneApi,
    /getAccessPolicy\(user\);\s*if \(!access\.managePeople\) return forbidden\(\);/,
  );
  assert.match(
    expenses,
    /if \(!canViewReimbursements\(access\)\)\s*return \(\s*<section className="panel forbidden-panel">[\s\S]*await getReimbursementOverview\(/,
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

test("level, team and technologies are hidden from the Employee role only", () => {
  const person = {
    id: 1,
    location: "Lviv",
    level: "Middle",
    team: "Platform",
    technologies: "React",
  };
  assert.deepEqual(withStaffingAccess(person, "employee"), {
    id: 1,
    location: "Lviv",
    level: null,
    team: null,
    technologies: null,
  });
  for (const role of ["manager", "hr_admin", "super_admin"])
    assert.deepEqual(withStaffingAccess(person, role), person);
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
  // Full details only for the person themselves or a permitted role.
  assert.match(
    detail,
    /if \(\s*client\.user\.employeeId === employeeId \|\|\s*canViewStaffingDetails\(client\.user\.role\)\s*\)\s*return Response\.json\(\{ employee, records \}\);/,
  );
  assert.match(detail, /withStaffingAccess\(employee, client\.user\.role\)/);
  assert.match(detail, /record\.kind !== "skill"/);
});

test("employees see technologies only in their own web profile", async () => {
  const profile = await source("app/employees/[id]/page.tsx");
  assert.match(
    profile,
    /canViewTechnologies = isSelf \|\| canViewStaffingDetails\(user\.role\)/,
  );
  // Dropped on load, so no block or client prop receives them.
  assert.match(
    profile,
    /getEmployeeProfileRecords\([^)]*\)\.then\(\(records\) =>\s*canViewTechnologies\s*\? records\s*: records\.filter\(\(record\) => record\.kind !== "skill"\)/,
  );
  assert.match(
    profile,
    /\{canViewTechnologies && \(\s*<EmployeeProfileRecords[^>]*visibleKinds=\{\["skill"\]\}/,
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
