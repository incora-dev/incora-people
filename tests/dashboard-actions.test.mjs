// "Needs your action" runs against the migrations and demo seed plus a few
// synthetic rows: each role sees only what its pages let it act on.
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { env } from "./support/cloudflare-workers.mjs";
import { d1From } from "./support/d1.mjs";

const root = new URL("../", import.meta.url);
const db = new DatabaseSync(":memory:");
for (const file of (await readdir(new URL("migrations/", root)))
  .filter((name) => name.endsWith(".sql"))
  .sort()) {
  const sql = await readFile(new URL(`migrations/${file}`, root), "utf8");
  const wrap = /^006[58]_employee_profile_compensation\.sql$/.test(file);
  db.exec(wrap ? `BEGIN;${sql};COMMIT;` : sql);
}
db.exec(await readFile(new URL("db/demo-seed.sql", root), "utf8"));
Object.assign(env, { DB: d1From(db), APP_MODE: "demo" });

const one = (sql, ...args) => db.prepare(sql).get(...args);
// A manager with a direct report, an outsider, and an HR Admin.
const manager = one(`SELECT u.email, u.employee_id id FROM users u
  JOIN employees r ON r.manager_id = u.employee_id AND r.status = 'active'
  WHERE u.role = 'manager' AND u.enabled = 1 ORDER BY u.id LIMIT 1`);
const report = one(
  "SELECT id FROM employees WHERE manager_id = ? AND status = 'active' ORDER BY id LIMIT 1",
  manager.id,
);
const employee = one(
  `SELECT u.id userId, u.email, u.employee_id id FROM users u
  JOIN employees e ON e.id = u.employee_id
  WHERE u.role = 'employee' AND u.enabled = 1 AND e.status = 'active'
    AND e.manager_id IS NOT ? AND e.id <> ?
  ORDER BY u.id LIMIT 1`,
  manager.id,
  report.id,
);
const hr = one(
  `SELECT u.id, u.email FROM users u JOIN employees e ON e.id = u.employee_id
  WHERE u.role = 'employee' AND u.enabled = 1 AND e.status = 'active'
    AND u.id <> ? AND e.id <> ? ORDER BY u.id DESC LIMIT 1`,
  employee.userId,
  report.id,
);
db.prepare("UPDATE users SET role = 'hr_admin' WHERE id = ?").run(hr.id);

const leaveType = one("SELECT id FROM leave_types ORDER BY id LIMIT 1").id;
const addLeave = (employeeId) =>
  db
    .prepare(
      `INSERT INTO leave_requests (employee_id, leave_type_id, start_date, end_date, days, status)
       VALUES (?, ?, '2026-12-20', '2026-12-21', 2, 'pending')`,
    )
    .run(employeeId, leaveType);
addLeave(report.id);
addLeave(manager.id);
addLeave(employee.id);
db.prepare(
  `INSERT INTO people_tasks (title, assignee_employee_id, due_date, status, created_by_email)
   VALUES ('Read the handbook', ?, NULL, 'todo', 'hr@example.test'),
          ('Plan the trip', ?, '2026-12-20', 'todo', 'hr@example.test'),
          ('Sign the policy', ?, '2026-12-01', 'todo', 'hr@example.test'),
          ('Done already', ?, NULL, 'done', 'hr@example.test')`,
).run(employee.id, employee.id, employee.id, employee.id);
const announcement = db
  .prepare(
    `INSERT INTO announcements (title, body, published_at, created_by_email)
     VALUES ('Lunch', '<p>Pick</p>', '2026-01-01T00:00:00Z', 'hr@example.test')`,
  )
  .run().lastInsertRowid;
const poll = db
  .prepare(
    `INSERT INTO announcement_polls (announcement_id, question, options_json)
     VALUES (?, 'Pizza or soup?', '["Pizza","Soup"]')`,
  )
  .run(announcement).lastInsertRowid;
// The report's invitation was sent ten days ago and never redeemed.
const reportAccount = one(
  "SELECT id, email FROM users WHERE employee_id = ?",
  report.id,
);
db.prepare("UPDATE users SET access_activated_at = NULL WHERE id = ?").run(
  reportAccount.id,
);
db.prepare(
  `INSERT INTO employee_invitation_attempts
     (id, employee_id, account_user_id, target_email, status, payload_json,
      requested_at, updated_at, accepted_at, actor_email)
   VALUES ('inv-1', ?, ?, ?, 'sent', '{"url":"__INVITATION_KEY__"}',
     strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-10 days'),
     strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-10 days'),
     strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-10 days'), 'hr@example.test')`,
).run(report.id, reportAccount.id, reportAccount.email);

const { getCurrentUser, getAccessPolicy } = await import("../lib/auth.ts");
const { getActionItems } = await import("../modules/dashboard/actions.ts");
const itemsFor = async (email) => {
  env.DEMO_USER_EMAIL = email;
  const user = await getCurrentUser();
  return getActionItems(
    user,
    await getAccessPolicy(user),
    new Date("2026-12-14T10:00:00Z"),
  );
};
const keys = (items, kind) =>
  items.filter((item) => item.kind === kind).map((item) => item.key);

test("an employee sees open tasks and unanswered polls, no approvals", async () => {
  const items = await itemsFor(employee.email);
  assert.deepEqual(
    items.map((item) => [item.kind, item.title, item.overdue]),
    [
      ["task", "Sign the policy", true],
      ["task", "Plan the trip", false],
      ["task", "Read the handbook", false],
      ["poll", "Pizza or soup?", false],
    ],
  );
  db.prepare(
    `INSERT INTO announcement_poll_responses (poll_id, user_email, user_id, option_index)
     VALUES (?, ?, ?, 0)`,
  ).run(poll, employee.email, employee.userId);
  assert.deepEqual(keys(await itemsFor(employee.email), "poll"), []);
});

test("a manager approves only direct reports, never own requests", async () => {
  const items = await itemsFor(manager.email);
  const reportLeave = one(
    "SELECT id FROM leave_requests WHERE employee_id = ?",
    report.id,
  ).id;
  assert.deepEqual(keys(items, "leave"), [`leave-${reportLeave}`]);
  assert.deepEqual(keys(items, "invitation"), []);
});

test("HR sees every pending leave but its own, and expired invitations", async () => {
  const items = await itemsFor(hr.email);
  assert.equal(keys(items, "leave").length, 3);
  assert.deepEqual(keys(items, "invitation"), [`invitation-${report.id}`]);
  assert.equal(items[0].overdue, true);
});

test("leave approval needs the manager role or HR, not the policy switch alone", async () => {
  db.prepare(
    "UPDATE access_policies SET approve_leave = 1 WHERE role = 'employee'",
  ).run();
  const demoted = one(
    "SELECT email FROM users WHERE employee_id = ?",
    manager.id,
  );
  db.prepare("UPDATE users SET role = 'employee' WHERE email = ?").run(
    demoted.email,
  );
  assert.deepEqual(keys(await itemsFor(demoted.email), "leave"), []);
});
