import assert from "node:assert/strict";
import test from "node:test";
import {
  buildLeaveHistory,
  parseBalanceAuditDetails,
} from "../modules/leave/history.ts";

const request = (id, startDate, days, status = "approved", extra = {}) => ({
  id,
  startDate,
  endDate: startDate,
  days,
  status,
  reviewedAt: null,
  createdAt: `${startDate} 08:00:00`,
  ...extra,
});

test("parses balance audit details", () => {
  assert.deepEqual(parseBalanceAuditDetails("Allowance 20, adjustment -1.5"), {
    allowance: 20,
    adjustment: -1.5,
  });
  assert.deepEqual(
    parseBalanceAuditDetails("Allowance 18, adjustment 2 via mobile"),
    { allowance: 18, adjustment: 2 },
  );
  assert.equal(parseBalanceAuditDetails("something else"), null);
});

test("history shows the balance after each operation, newest first", () => {
  const history = buildLeaveHistory({
    year: 2026,
    tracksBalance: true,
    balance: { allowance: 20, adjustment: 2, updatedAt: "2026-03-01 10:00:00" },
    accrualDate: "2026-01-01",
    audits: [
      {
        id: 1,
        createdAt: "2026-03-01 10:00:00",
        allowance: 20,
        adjustment: 2,
      },
    ],
    ledger: [
      {
        id: 10,
        delta: 5,
        eventType: "request_approved",
        createdAt: "2026-04-01 09:00:00",
        sourceRequestId: 100,
      },
      {
        id: 11,
        delta: 1.5,
        eventType: "request_approved",
        createdAt: "2026-05-01 09:00:00",
        sourceRequestId: 101,
      },
      {
        id: 12,
        delta: -1.5,
        eventType: "request_withdrawn",
        createdAt: "2026-05-03 09:00:00",
        sourceRequestId: 101,
      },
    ],
    requests: [
      request(100, "2026-04-06", 5),
      request(101, "2026-05-11", 1.5, "withdrawn", {
        reviewedAt: "2026-05-03T09:00:00.000Z",
      }),
    ],
  });

  assert.deepEqual(
    history.rows.map((row) => [
      row.date,
      row.kind,
      row.used,
      row.accrued,
      row.balanceAfter,
    ]),
    [
      ["2026-05-03", "return", 0, 1.5, 17],
      ["2026-05-01", "usage", -1.5, 0, 15.5],
      ["2026-04-01", "usage", -5, 0, 17],
      ["2026-03-01", "adjustment", 0, 2, 22],
      ["2026-01-01", "accrual", 0, 20, 20],
    ],
  );
  assert.equal(history.totalUsed, 5);
  assert.equal(history.totalAdjustments, 2);
});

test("history ends at the stored balance even without an audit trail", () => {
  const history = buildLeaveHistory({
    year: 2026,
    tracksBalance: true,
    balance: {
      allowance: 18,
      adjustment: -1,
      updatedAt: "2026-06-01 10:00:00",
    },
    accrualDate: "2026-02-15",
    audits: [],
    ledger: [
      {
        id: 1,
        delta: 3,
        eventType: "opening_usage",
        createdAt: "2026-01-20 00:00:00",
        sourceRequestId: null,
      },
    ],
    requests: [],
  });
  assert.equal(history.rows[0].balanceAfter, 18 - 1 - 3);
  assert.equal(history.rows[0].kind, "adjustment");
  assert.equal(history.rows[0].used, -1);
  assert.equal(history.totalAdjustments, -1);
});

test("unpaid history lists approved usage without a balance", () => {
  const history = buildLeaveHistory({
    year: 2026,
    tracksBalance: false,
    balance: null,
    accrualDate: "2026-01-01",
    audits: [],
    ledger: [],
    requests: [
      request(1, "2026-02-02", 1),
      request(2, "2026-03-02", 2, "rejected"),
      request(3, "2026-04-02", 0.5),
    ],
  });
  assert.deepEqual(
    history.rows.map((row) => [row.date, row.used, row.balanceAfter]),
    [
      ["2026-04-02", -0.5, null],
      ["2026-02-02", -1, null],
    ],
  );
  assert.equal(history.totalUsed, 1.5);
});

test("forecast keeps today's balance and grants next year's allowance", async () => {
  const { buildLeaveForecast } = await import("../modules/leave/forecast.ts");
  const forecast = buildLeaveForecast({
    today: "2026-12-01",
    currentBalance: { allowance: 20, adjustment: 1, used: 19 },
    nextBalance: null,
    defaultAllowance: 20,
    employeeStartDate: "2024-03-01",
  });
  assert.equal(forecast.current.startDate, "2026-12-01");
  assert.equal(forecast.current.endDate, "2026-12-31");
  assert.equal(forecast.current.available, 2);
  assert.equal(forecast.current.projected, 2);
  assert.equal(forecast.current.accrued, null);
  assert.equal(forecast.next.startDate, "2027-01-01");
  assert.equal(forecast.next.accrued, 20);
  assert.equal(forecast.next.projected, 20);
  assert.deepEqual(
    forecast.next.rows.map((row) => [row.kind, row.accrued, row.balance]),
    [
      ["accrual", 20, 20],
      ["carry_over", -2, 0],
    ],
  );

  const planned = buildLeaveForecast({
    today: "2026-12-01",
    currentBalance: null,
    nextBalance: { allowance: 18, adjustment: -1, used: 5 },
    defaultAllowance: 20,
    employeeStartDate: "2024-03-01",
  });
  assert.equal(planned.current.projected, 0);
  assert.deepEqual(
    planned.next.rows.map((row) => [row.kind, row.accrued, row.balance]),
    [
      ["planned_usage", -5, 12],
      ["adjustment", -1, 17],
      ["accrual", 18, 18],
    ],
  );
});

test("leave requests may be filed by self, HR, Super Admin or the direct manager", async () => {
  const { canCreateLeaveRequestFor, canManageLeaveRecords } =
    await import("../modules/leave/policy.ts");
  const report = { id: 7, managerId: 3 };
  const full = { approveLeave: true, viewSensitiveData: true };
  const can = (actor, access = full) =>
    canCreateLeaveRequestFor(actor, access, report);
  assert.equal(can({ role: "employee", employeeId: 7 }), true);
  assert.equal(can({ role: "hr_admin", employeeId: 1 }), true);
  assert.equal(can({ role: "super_admin", employeeId: null }), true);
  assert.equal(can({ role: "manager", employeeId: 3 }), true);
  assert.equal(can({ role: "manager", employeeId: 4 }), false);
  assert.equal(can({ role: "employee", employeeId: 3 }), false);
  assert.equal(can({ role: "manager", employeeId: null }), false);
  assert.equal(
    can({ role: "hr_admin", employeeId: 1, isPreview: true }),
    false,
  );
  // The configurable access policy is respected, not only the role.
  assert.equal(
    can(
      { role: "manager", employeeId: 3 },
      { approveLeave: false, viewSensitiveData: false },
    ),
    false,
  );
  assert.equal(
    can(
      { role: "hr_admin", employeeId: 1 },
      { approveLeave: true, viewSensitiveData: false },
    ),
    false,
  );
  // Self-service does not depend on reviewer permissions.
  assert.equal(
    can(
      { role: "employee", employeeId: 7 },
      { approveLeave: false, viewSensitiveData: false },
    ),
    true,
  );
  assert.equal(canManageLeaveRecords({ role: "hr_admin" }, full), true);
  assert.equal(
    canManageLeaveRecords(
      { role: "hr_admin" },
      { approveLeave: true, viewSensitiveData: false },
    ),
    false,
  );
  assert.equal(canManageLeaveRecords({ role: "manager" }, full), false);
  assert.equal(
    canManageLeaveRecords({ role: "super_admin", isPreview: true }, full),
    false,
  );
});

test("leave request delete is HR-only and never removes balance history", async () => {
  const { readFile } = await import("node:fs/promises");
  const route = await readFile(
    new URL("../app/api/leave/requests/[id]/route.ts", import.meta.url),
    "utf8",
  );
  assert.match(route, /export async function DELETE/);
  assert.match(
    route,
    /!canManageLeaveRecords\(user, await getAccessPolicy\(user\)\)/,
  );
  assert.match(route, /status<>'approved'/);
  assert.match(route, /NOT EXISTS \(SELECT 1 FROM leave_ledger/);
  assert.match(route, /'leave\.deleted'/);
  assert.match(route, /canCreateLeaveRequestFor\(user, access, \{/);
});

test("manual adjustments appear in history with their comment and date", () => {
  const history = buildLeaveHistory({
    year: 2026,
    tracksBalance: true,
    balance: {
      allowance: 20,
      adjustment: 1.5,
      updatedAt: "2026-06-02 10:00:00",
    },
    accrualDate: "2026-01-01",
    audits: [],
    adjustments: [
      {
        id: 1,
        createdAt: "2026-06-02 10:00:00",
        effectiveDate: "2026-05-15",
        amount: 2,
        comment: "Overtime",
        attachmentFileId: "file-1",
      },
      {
        id: 2,
        createdAt: "2026-06-02 11:00:00",
        effectiveDate: "2026-06-01",
        amount: -0.5,
        comment: "",
        attachmentFileId: null,
      },
    ],
    ledger: [],
    requests: [],
  });
  assert.deepEqual(
    history.rows.map((row) => [
      row.date,
      row.kind,
      row.used,
      row.accrued,
      row.balanceAfter,
      row.note,
    ]),
    [
      ["2026-06-01", "adjustment", -0.5, 0, 21.5, undefined],
      ["2026-05-15", "adjustment", 0, 2, 22, "Overtime"],
      ["2026-01-01", "accrual", 0, 20, 20, undefined],
    ],
  );
  assert.equal(history.rows[1].attachmentFileId, "file-1");
  assert.equal(history.totalAdjustments, 1.5);
});

test("leave adjustments are HR-only, atomic and keep a private file kind", async () => {
  const { readFile } = await import("node:fs/promises");
  const read = (path) =>
    readFile(new URL(`../${path}`, import.meta.url), "utf8");
  const command = await read("modules/leave/adjustments.ts");
  const route = await read("app/api/employees/[id]/leave-adjustments/route.ts");
  const migration = await read("migrations/0074_leave_balance_adjustments.sql");
  const authorization = await read("modules/files/authorization.ts");
  assert.match(
    command,
    /canManageLeaveRecords\(user, await getAccessPolicy\(user\)\)/,
  );
  // The attachment is linked inside the batch, never after it.
  assert.match(
    command,
    /UPDATE stored_files\s+SET related_entity_type = 'leave_balance_adjustment'/,
  );
  assert.doesNotMatch(command, /attachStoredFile/);
  assert.match(command, /d1\.batch\(\[/);
  assert.match(command, /adjustment = adjustment \+ \?/);
  assert.match(command, /'leave\.balance_adjusted'/);
  assert.match(command, /deleteStoredFile\(stored\.id, user\)/);
  assert.match(route, /await canAdjustLeaveBalance\(user\)/);
  assert.match(route, /validatePrivateFile\(value\)/);
  assert.match(migration, /'leave_adjustment_attachment'/);
  assert.match(migration, /'compensation_attachment'/);
  assert.match(
    migration,
    /CREATE TABLE IF NOT EXISTS leave_balance_adjustments/,
  );
  assert.match(
    authorization,
    /record\.kind === "leave_adjustment_attachment" &&\s+access\.approveLeave &&\s+user\.employeeId !== null/,
  );
});

test("admin balance edits cannot overwrite profile adjustments made meanwhile", async () => {
  const { readFile } = await import("node:fs/promises");
  const read = (path) =>
    readFile(new URL(`../${path}`, import.meta.url), "utf8");
  const web = await read("app/api/admin/leave-balances/[id]/route.ts");
  const mobile = await read("app/api/v1/admin/balances/[id]/route.ts");
  const dialog = await read("components/admin/AdminSettingsEditors.tsx");
  assert.match(web, /eq\(leaveBalances\.adjustment, expectedAdjustment\)/);
  assert.match(web, /body\.expectedAdjustment === undefined/);
  assert.match(web, /status: 409/);
  assert.match(mobile, /eq\(leaveBalances\.adjustment, expectedAdjustment\)/);
  assert.match(dialog, /expectedAdjustment: balance\.adjustment/);
});
