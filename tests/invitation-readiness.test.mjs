import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { assessInvitationReadiness } from "../modules/invitations/readiness.ts";

const account = (overrides) => ({
  enabled: true,
  employeeId: null,
  employeeStatus: null,
  protectedAdmin: false,
  accessActivatedAt: null,
  role: "employee",
  ...overrides,
});
const employee = (id, email, status = "active") => ({
  id,
  firstName: `First${id}`,
  lastName: `Last${id}`,
  email,
  status,
});

test("readiness lists accounts that sign in today but cannot be invited", () => {
  const employees = [
    employee(1, "ok@example.test"),
    employee(2, "new@example.test"),
    employee(3, "dup@example.test"),
    employee(4, "gone@example.test", "inactive"),
    employee(5, "orphan@example.test"),
  ];
  const result = assessInvitationReadiness(
    [
      // Activated or exempt: never locked out.
      account({ id: 1, email: "root@example.test", role: "super_admin" }),
      account({
        id: 2,
        email: "hr@example.test",
        role: "hr_admin",
        accessActivatedAt: "2026-12-02T00:00:00.000Z",
      }),
      account({
        id: 3,
        email: "prot@example.test",
        role: "manager",
        protectedAdmin: true,
      }),
      // Invitable: one clean match.
      account({
        id: 4,
        email: "OK@example.test ",
        employeeId: 1,
        employeeStatus: "active",
      }),
      // Linked, but the account kept an old email.
      account({
        id: 5,
        email: "old@example.test",
        employeeId: 2,
        employeeStatus: "active",
      }),
      // Two accounts for one employee: one linked, one by email.
      account({
        id: 6,
        email: "dup-old@example.test",
        employeeId: 3,
        employeeStatus: "active",
      }),
      account({ id: 7, email: "dup@example.test" }),
      // No employee profile at all.
      account({ id: 8, email: "nobody@example.test", role: "manager" }),
      // Unlinked, but the email matches one employee: the link is missing.
      account({ id: 9, email: "orphan@example.test" }),
      // Cannot sign in today: not counted.
      account({ id: 10, email: "off@example.test", enabled: false }),
      account({
        id: 11,
        email: "gone@example.test",
        employeeId: 4,
        employeeStatus: "inactive",
      }),
    ],
    employees,
  );

  assert.equal(result.admitted, 9);
  assert.equal(result.activated, 3);
  assert.equal(result.invitable, 1);
  assert.deepEqual(
    result.blocked.map((item) => [item.userId, item.reason, item.employeeId]),
    [
      [6, "identity_ambiguous", 3],
      [7, "identity_ambiguous", 3],
      [8, "employee_missing", null],
      [5, "email_mismatch", 2],
      [9, "email_mismatch", 5],
    ],
  );
  assert.equal(result.blocked[0].employeeName, "First3 Last3");
});

test("readiness check is Super Admin only and shown in settings", async () => {
  const [page, settings] = await Promise.all([
    readFile(new URL("../app/settings/page.tsx", import.meta.url), "utf8"),
    readFile(
      new URL("../components/AdminSettings.tsx", import.meta.url),
      "utf8",
    ),
  ]);
  assert.match(
    page,
    /user\.role === "super_admin" && !user\.isPreview\s*\?\s*getInvitationReadiness\(\)/,
  );
  assert.match(settings, /isSuperAdmin && invitationReadiness &&/);
});
