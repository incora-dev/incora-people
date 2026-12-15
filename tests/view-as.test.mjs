import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  canPreviewTargetRole,
  decidePreviewRequest,
  isEligiblePreviewActor,
  isEligiblePreviewTarget,
  isOwnRecord,
} from "../modules/view-as/policy.ts";
import { canViewInactiveEmployees } from "../modules/people/directory.ts";
import { translate } from "../lib/i18n.ts";

const root = new URL("../", import.meta.url);
const employeeTarget = {
  userId: 12,
  employeeId: 34,
  email: " Viewer@Example.Test ",
  employeeEmail: "viewer@example.test",
  role: "employee",
  enabled: true,
  protectedAdmin: false,
  employeeStatus: "active",
};

test("Super Admin and HR Admin can sign in as an employee", () => {
  assert.equal(
    isEligiblePreviewActor({ userId: 1, role: "super_admin" }),
    true,
  );
  assert.equal(isEligiblePreviewActor({ userId: 1, role: "hr_admin" }), true);
  assert.equal(isEligiblePreviewActor({ userId: 1, role: "manager" }), false);
  assert.equal(isEligiblePreviewActor({ userId: 1, role: "employee" }), false);
  assert.equal(
    isEligiblePreviewActor({ userId: null, role: "super_admin" }),
    false,
  );
});

test("an administrator signs in only as someone with the same or a lower role", () => {
  assert.equal(canPreviewTargetRole("super_admin", "hr_admin"), true);
  assert.equal(canPreviewTargetRole("super_admin", "manager"), true);
  assert.equal(canPreviewTargetRole("super_admin", "employee"), true);
  assert.equal(canPreviewTargetRole("super_admin", "super_admin"), false);
  assert.equal(canPreviewTargetRole("hr_admin", "hr_admin"), true);
  assert.equal(canPreviewTargetRole("hr_admin", "manager"), true);
  assert.equal(canPreviewTargetRole("hr_admin", "employee"), true);
  assert.equal(canPreviewTargetRole("hr_admin", "super_admin"), false);
  assert.equal(canPreviewTargetRole("hr_admin", "unknown"), false);
});

test("login-as texts follow the task wording in Ukrainian", () => {
  assert.equal(translate("uk", "Log in as"), "Увійти як");
  assert.equal(translate("uk", "You are signed in as"), "Ви увійшли як");
  assert.equal(
    translate("uk", "Return to my account"),
    "Повернутися до свого акаунту",
  );
});

test("inactive employee discovery follows the same role scope as the directory", () => {
  assert.equal(canViewInactiveEmployees("super_admin"), true);
  assert.equal(canViewInactiveEmployees("hr_admin"), false);
  assert.equal(canViewInactiveEmployees("manager"), false);
  assert.equal(canViewInactiveEmployees("employee"), false);
});

test("preview target must be an enabled, linked, non-protected employee identity", () => {
  assert.equal(isEligiblePreviewTarget(employeeTarget), true);
  assert.equal(
    isEligiblePreviewTarget({ ...employeeTarget, employeeStatus: "on_leave" }),
    true,
  );
  assert.equal(
    isEligiblePreviewTarget({
      ...employeeTarget,
      employeeEmail: "other@example.test",
    }),
    false,
  );
  assert.equal(
    isEligiblePreviewTarget({
      ...employeeTarget,
      email: " ",
      employeeEmail: " ",
    }),
    false,
  );
  assert.equal(
    isEligiblePreviewTarget({ ...employeeTarget, enabled: false }),
    false,
  );
  assert.equal(
    isEligiblePreviewTarget({ ...employeeTarget, employeeStatus: "inactive" }),
    false,
  );
  assert.equal(
    isEligiblePreviewTarget({
      ...employeeTarget,
      employeeStatus: "terminated",
    }),
    false,
  );
  assert.equal(
    isEligiblePreviewTarget({ ...employeeTarget, role: "super_admin" }),
    false,
  );
  assert.equal(
    isEligiblePreviewTarget({ ...employeeTarget, protectedAdmin: true }),
    false,
  );
});

test("an active session can use every page and API as the employee", () => {
  for (const method of ["GET", "POST", "PUT", "PATCH", "DELETE"]) {
    for (const pathname of [
      "/",
      "/settings",
      "/settings.rsc",
      "/knowledge",
      "/projects",
      "/api/inventory",
      "/api/files/synthetic-file",
      "/api/time/export",
      "/api/bug-reports",
      "/api/auth/logout",
    ]) {
      assert.equal(
        decidePreviewRequest({ method, pathname }),
        "allow",
        `${method} ${pathname}`,
      );
    }
  }
  assert.equal(
    decidePreviewRequest({ method: "POST", pathname: "/api/view-as/exit" }),
    "allow",
  );
  assert.equal(
    decidePreviewRequest({ method: "POST", pathname: "/api/view-as" }),
    "deny",
    "no nested sessions",
  );
});

test("an expired session only shows the expired page and can exit", () => {
  assert.equal(
    decidePreviewRequest({
      method: "GET",
      pathname: "/employees",
      expired: true,
    }),
    "redirect-expired",
  );
  assert.equal(
    decidePreviewRequest({ method: "GET", pathname: "/api/me", expired: true }),
    "deny",
  );
  assert.equal(
    decidePreviewRequest({
      method: "GET",
      pathname: "/view-as-expired",
      expired: true,
    }),
    "allow",
  );
  assert.equal(
    decidePreviewRequest({
      method: "POST",
      pathname: "/api/view-as/exit",
      expired: true,
    }),
    "allow",
  );
  assert.equal(
    decidePreviewRequest({
      method: "PATCH",
      pathname: "/api/inventory",
      expired: true,
    }),
    "deny",
  );
});

test("login-as UI uses the employee's own permissions and keeps a return banner", async () => {
  const [
    auth,
    shell,
    worker,
    actions,
    search,
    profile,
    startRoute,
    exitRoute,
    peopleQueries,
  ] = await Promise.all(
    [
      "lib/auth.ts",
      "components/AppShell.tsx",
      "worker/index.ts",
      "components/EmployeeProfileActions.tsx",
      "app/api/search/route.ts",
      "app/employees/[id]/page.tsx",
      "app/api/view-as/route.ts",
      "app/api/view-as/exit/route.ts",
      "modules/people/queries.ts",
    ].map((path) => readFile(new URL(path, root), "utf8")),
  );
  assert.match(auth, /resolvePreviewSession\(/);
  assert.match(auth, /userId: preview\.targetUserId/);
  assert.match(auth, /role: preview\.targetRole/);
  assert.match(
    auth,
    /if \(preview\?\.state === "expired"\)\s*\{\s*redirect\("\/view-as-expired"\)/,
  );
  assert.match(worker, /decidePreviewRequest\(/);
  assert.match(worker, /cache-control.*private, no-store/);
  assert.match(worker, /trustedHeaders\.delete\(header\)/);
  assert.match(shell, /view-as-banner/);
  assert.match(shell, /api\/view-as\/exit/);
  assert.match(shell, /You are signed in as/);
  assert.match(shell, /Return to my account/);
  assert.match(
    shell,
    /setPreviewInfo\(null\);\s*setSession\(null\);\s*window\.location\.assign\(result\.returnPath \?\? "\/employees"\)/,
  );
  assert.match(
    shell,
    /fetch\("\/api\/me"\)[\s\S]*?response\.ok[\s\S]*?if \(!data\) return;[\s\S]*?setPreviewInfo\(data\.preview \?\? null\)/,
  );
  assert.match(actions, /t\("Log in as"\)\} \$\{employeeName\}/);
  assert.match(search, /canViewInactiveEmployees\(user\.role\)/);
  assert.match(search, /ne\(employees\.status, "inactive"\)/);
  assert.match(startRoute, /getPreviewSessionOwner\(/);
  assert.match(startRoute, /isEligiblePreviewActor\(actor\)/);
  assert.match(exitRoute, /endEmployeePreview\(/);
  // The menu item is offered only outside a session, for an eligible target.
  assert.match(profile, /!isPreview &&\s*isEligiblePreviewActor\(user\)/);
  assert.match(
    profile,
    /canPreviewTargetRole\(user\.role, accountAccess\.role\)/,
  );
  assert.match(profile, /accountAccess\.userId !== user\.userId/);
  assert.match(profile, /canReadEmployeeSensitiveData\(/);
  assert.match(profile, /canReadEmployeePrivateDetails\(/);
  // Private fields need the grant: "log in as" is not the owner reading them.
  assert.match(
    profile,
    /canViewPrivateDetails\s*\?\s*getEmployeePrivateDetails\(employee\.id\)/,
  );
  assert.match(
    profile,
    /getEmployee\(\s*employeeId,\s*canReadRequestedEmployeePrivateFields/,
  );
  assert.match(peopleQueries, /personalEmail: includeSensitive[\s\S]*?NULL/);
});

test("audit rows credit the administrator who acted as an employee", async () => {
  const { execFileSync } = await import("node:child_process");
  const files = execFileSync(
    "grep",
    [
      "-rlE",
      "insert\\(auditEvents\\)|INSERT INTO audit_events",
      "app",
      "modules",
      "lib",
    ],
    { cwd: new URL(".", root), encoding: "utf8" },
  )
    .trim()
    .split("\n");
  // Rows that can never be written while signed in as an employee: Super
  // Admin only actions, system jobs, a person accepting their own
  // invitation, and the login records, which the administrator writes.
  const exempt = new Set([
    "modules/announcements/preview-policy.ts",
    "modules/people/deletion-plan.ts",
    "modules/files/scanning.ts",
    "modules/invitations/acceptance.ts",
    "modules/view-as/commands.ts",
    "modules/view-as/session.ts",
  ]);
  const missing = [];
  for (const file of files) {
    const source = await readFile(new URL(file, root), "utf8");
    for (const match of source.matchAll(
      /INSERT INTO audit_events\s*\(([^)]*)\)/g,
    )) {
      if (match[1].includes("impersonator_email") || exempt.has(file)) continue;
      missing.push(`${file}: ${match[0]}`);
    }
    for (const match of source.matchAll(
      /insert\(auditEvents\)\s*\.values\(/g,
    )) {
      const values = source.slice(match.index, match.index + 500);
      if (/impersonatorEmail:/.test(values)) continue;
      if (exempt.has(file)) continue;
      missing.push(`${file}: insert(auditEvents)`);
    }
  }
  assert.deepEqual(missing, []);
  const auth = await readFile(new URL("lib/auth.ts", root), "utf8");
  assert.match(auth, /previewActorEmail: preview\.actorEmail/);
});

test("signing in as someone cannot approve the administrator's own requests", async () => {
  const asManager = { employeeId: 7, previewActorEmployeeId: 3 };
  assert.equal(isOwnRecord(asManager, 3), true);
  assert.equal(isOwnRecord(asManager, 7), true);
  assert.equal(isOwnRecord(asManager, 9), false);
  assert.equal(isOwnRecord({ employeeId: null }, null), false);
  assert.equal(isOwnRecord({ employeeId: 5 }, 5), true);

  for (const file of [
    "app/api/leave/requests/[id]/route.ts",
    "modules/approvals/client-reviews.ts",
  ]) {
    const source = await readFile(new URL(file, root), "utf8");
    assert.match(source, /isOwnRecord\(user, leave\.employeeId\)/, file);
  }
  const queries = await readFile(
    new URL("modules/leave/queries.ts", root),
    "utf8",
  );
  assert.equal(
    queries.match(
      /ne\(leaveRequests\.employeeId, user\.previewActorEmployeeId/g,
    )?.length,
    2,
  );
});

test("signing in as someone grants no project rights the administrator lacks", async () => {
  const auth = await readFile(new URL("lib/auth.ts", root), "utf8");
  assert.match(
    auth,
    /canManageProjects\(user: CurrentUser\) \{\s*\/\/[^\n]*\n\s*if \(user\.isPreview && !user\.previewActorManageProjects\) return false;/,
  );
  const session = await readFile(
    new URL("modules/view-as/session.ts", root),
    "utf8",
  );
  assert.match(
    session,
    /actorManageProjects:\s*row\.actor_role === "super_admin" \|\| row\.actor_manage_projects === 1/,
  );
  assert.match(
    session,
    /actorViewSensitiveData:\s*row\.actor_view_sensitive_data === 1/,
  );
  assert.match(
    session,
    /actorManageInventory:\s*row\.actor_role === "super_admin" \|\| row\.actor_manage_inventory === 1/,
  );
  assert.match(
    auth,
    /user\.isPreview && !user\.previewActorManageInventory\)\s*return \{ \.\.\.policy, manageInventory: false \};/,
  );
});

test("private one-on-one notes stay hidden while signed in as someone", async () => {
  const queries = await readFile(
    new URL("modules/one-on-one/queries.ts", root),
    "utf8",
  );
  assert.match(queries, /\(isAuthor && !user\.isPreview\)/);
  assert.match(
    queries,
    /user\.isPreview && note\.noteType === "private_author"/,
  );
  const route = await readFile(
    new URL("app/api/one-on-one/route.ts", root),
    "utf8",
  );
  assert.match(
    route,
    /user\.isPreview &&\s*\(command\.noteType === "private_author" \|\|\s*existing\?\.noteType === "private_author"\)\s*\)\s*return forbidden\(\);/,
  );
});
