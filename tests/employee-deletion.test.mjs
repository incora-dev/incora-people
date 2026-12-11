import test from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import {
  classifyEmployeeDeletionReference,
  employeeDeletionBlocker,
  employeeDeletionReferenceCategory,
  employeeDeletionReferenceCountFilter,
  isEmployeeDeletionConfirmed,
  summarizeEmployeeDeletionBlockers,
} from "../modules/people/deletion-policy.ts";
import {
  employeeDeletionAuditKey,
  employeeDeletionAuditStatement,
  employeeDeletionCleanupStatements,
  employeeDeletionOutcomeCounts,
  highestParameter,
} from "../modules/people/deletion-plan.ts";
import { translate } from "../lib/i18n.ts";

const root = new URL("../", import.meta.url);

function eligibleCandidate(overrides = {}) {
  return {
    actorUserId: 1,
    targetUserIds: [2],
    targetRoles: ["employee"],
    protectedIdentity: false,
    blockedReferenceCount: 0,
    confirmationName: "Фіктивний Працівник",
    employeeName: "Фіктивний Працівник",
    confirmsErroneousTestRecord: true,
    ...overrides,
  };
}

const reference = (parent, table, column) => ({ parent, table, column });

test("name and attestation govern both client submission and backend confirmation", () => {
  const name = "Ірина Коваль";
  for (const [input, attested, expected] of [
    ["", true, false],
    ["Ірина", true, false],
    ["Коваль Ірина", true, false],
    ["Ірина Коваль", false, false],
    ["  ірина   КОВАЛЬ  ", true, true],
  ]) {
    assert.equal(isEmployeeDeletionConfirmed(input, name, attested), expected);
    assert.equal(
      employeeDeletionBlocker(
        eligibleCandidate({
          employeeName: name,
          confirmationName: input,
          confirmsErroneousTestRecord: attested,
        }),
      ),
      expected ? null : "confirmation",
    );
  }
});

test("deletion form uses shared visible controls and localized, guarded feedback", async () => {
  const read = (path) => readFile(new URL(path, import.meta.url), "utf8");
  const [actions, directory, css] = await Promise.all([
    read("../components/EmployeeProfileActions.tsx"),
    read("../app/employees/page.tsx"),
    read("../app/globals.css"),
  ]);
  assert.match(
    actions,
    /className="form-grid">\s*<Field\s+label=\{t\("Type the employee name to confirm"\)\}\s+className="employee-delete-confirmation span-two"\s*>\s*<input\s+type="text"/,
  );
  assert.match(
    css,
    /\.form-grid input,[\s\S]*?border: 1px solid var\(--neutral-bg\)/,
  );
  assert.match(
    actions,
    /disabled=\{\s*deleteBusy \|\| !deleteConfirmed \|\| !deletionPreview\?\.deletable\s*\}/,
  );
  assert.match(
    actions,
    /!canDeleteEmployee \|\|\s*deleteBusy \|\|\s*!deleteConfirmed \|\|\s*!deletionPreview\?\.deletable\s*\)\s*return/,
  );
  assert.match(
    actions,
    /fetch\(`\/api\/employees\/\$\{employee\.id\}\/deletion`/,
  );
  assert.match(
    actions,
    /if \(!response.ok \|\| result.ok !== true\)[\s\S]*?setDeleteError[\s\S]*?return;[\s\S]*?setDeletingEmployee\(false\);\s*window.location.replace\("\/employees\?notice=employee-deleted"\)/,
  );
  assert.match(directory, /notice === "employee-deleted"[\s\S]*?role="status"/);
  assert.equal(translate("uk", "Delete permanently"), "Видалити назавжди");
  assert.equal(translate("uk", "Removing…"), "Видаляємо…");
});

test("only self, protected identities, blocking records and confirmation stop deletion", () => {
  assert.equal(employeeDeletionBlocker(eligibleCandidate()), null);
  for (const role of ["employee", "manager", "hr_admin"]) {
    assert.equal(
      employeeDeletionBlocker(eligibleCandidate({ targetRoles: [role] })),
      null,
      role,
    );
  }
  // A profile without an account, or with a differing account email, is fine.
  assert.equal(
    employeeDeletionBlocker(
      eligibleCandidate({ targetUserIds: [], targetRoles: [] }),
    ),
    null,
  );
  assert.equal(
    employeeDeletionBlocker(eligibleCandidate({ targetUserIds: [1] })),
    "self",
  );
  assert.equal(
    employeeDeletionBlocker(eligibleCandidate({ protectedIdentity: true })),
    "protected",
  );
  assert.equal(
    employeeDeletionBlocker(
      eligibleCandidate({ targetRoles: ["super_admin"] }),
    ),
    "protected",
  );
  assert.equal(
    employeeDeletionBlocker(eligibleCandidate({ blockedReferenceCount: 1 })),
    "linked_records",
  );
});

test("the agreed record categories block deletion and the rest are removed or unlinked", () => {
  const blocking = [
    ["employees", "employees", "manager_id", "Subordinates"],
    [
      "employees",
      "employment_history",
      "manager_id",
      "Manager in other employees' history",
    ],
    [
      "employees",
      "org_units",
      "lead_employee_id",
      "Team or department leadership",
    ],
    ["employees", "people_tasks", "assignee_employee_id", "Assigned tasks"],
    ["employees", "leave_requests", "employee_id", "Leave records"],
    ["employees", "leave_ledger", "employee_id", "Leave records"],
    ["employees", "leave_balance_adjustments", "employee_id", "Leave records"],
    ["employees", "leave_balances", "employee_id", "Leave records"],
    ["employees", "reimbursement_requests", "employee_id", "Expense records"],
    [
      "employees",
      "employee_document_folders",
      "employee_id",
      "Retained documents or files",
    ],
    [
      "employees",
      "stored_files",
      "owner_employee_id",
      "Retained documents or files",
    ],
    ["employees", "company_assets", "assigned_employee_id", "Asset records"],
    ["employees", "inventory_items", "assigned_employee_id", "Asset records"],
    ["employees", "asset_events", "next_employee_id", "Asset records"],
    ["employees", "bug_reports", "employee_id", "Bug reports"],
    ["users", "bug_reports", "reporter_user_id", "Bug reports"],
    [
      "users",
      "employee_view_preview_audit",
      "actor_user_id",
      "View-as audit log",
    ],
    [
      "employees",
      "future_table",
      "employee_id",
      "Other linked business records",
    ],
  ];
  for (const [parent, table, column, category] of blocking) {
    const ref = reference(parent, table, column);
    assert.equal(classifyEmployeeDeletionReference(ref), "block", table);
    assert.equal(employeeDeletionReferenceCategory(ref), category, table);
  }
  assert.equal(
    employeeDeletionReferenceCountFilter(
      reference("employees", "leave_balances", "employee_id"),
    ),
    " AND (used<>0 OR adjustment<>0)",
  );

  const removed = [
    ["employees", "employee_compensations", "employee_id"],
    ["employees", "employment_history", "employee_id"],
    ["employees", "employee_terminations", "employee_id"],
    ["employees", "one_on_one_meetings", "employee_id"],
    ["users", "one_on_one_conversation_notes", "author_user_id"],
    ["employees", "time_entries", "employee_id"],
    ["employees", "work_mode_entries", "employee_id"],
    ["employees", "employee_private_details", "employee_id"],
    ["employees", "game_scores", "employee_id"],
    ["employees", "knowledge_article_access", "employee_id"],
    ["employees", "employee_profile_records", "employee_id"],
    ["users", "notification_outbox", "user_id"],
    ["users", "announcement_comments", "user_id"],
    ["users", "employee_view_previews", "actor_user_id"],
  ];
  for (const [parent, table, column] of removed) {
    assert.equal(
      classifyEmployeeDeletionReference(reference(parent, table, column)),
      "delete",
      `${table}.${column}`,
    );
  }
  for (const [parent, table, column] of [
    ["employees", "employee_terminations", "task_transfer_employee_id"],
    ["employees", "announcements", "created_by_employee_id"],
    ["users", "protected_admin_accounts", "granted_by_user_id"],
    ["users", "one_on_one_meetings", "creator_user_id"],
    ["employees", "employee_invitation_attempts", "employee_id"],
  ]) {
    assert.equal(
      classifyEmployeeDeletionReference(reference(parent, table, column)),
      "unlink",
      `${table}.${column}`,
    );
  }
});

test("blocking records are grouped by category with counts", () => {
  const summary = summarizeEmployeeDeletionBlockers([
    { category: "Subordinates", count: 2 },
    { category: "Asset records", count: 1 },
    { category: "Asset records", count: 3 },
    { category: "Leave records", count: 0 },
  ]);
  assert.deepEqual(summary, [
    { category: "Asset records", count: 4 },
    { category: "Subordinates", count: 2 },
  ]);
  for (const category of [
    "Subordinates",
    "Asset records",
    "View-as audit log",
    "Announcement comments, reactions and votes",
    "Other employees' 1:1 meetings, creator cleared",
  ]) {
    assert.notEqual(translate("uk", category), category);
  }
});

test("deletion routes recheck Super Admin and the guarded batch", async () => {
  const read = (path) => readFile(new URL(path, root), "utf8");
  const [route, assessment, preview] = await Promise.all([
    read("app/api/employees/[id]/route.ts"),
    read("modules/people/deletion-assessment.ts"),
    read("app/api/employees/[id]/deletion/route.ts"),
  ]);
  assert.match(preview, /export async function GET/);
  assert.match(preview, /actor\.role !== "super_admin"/);
  assert.doesNotMatch(preview, /DELETE FROM|employeeDeletionCleanupStatements/);
  assert.match(route, /export async function DELETE/);
  assert.match(route, /actor\.role !== "super_admin"/);
  assert.match(route, /assessEmployeeDeletion\(d1, employeeId\)/);
  assert.match(
    route,
    /employeeDeletionAuditStatement\(assessment\.blockingReferences\)/,
  );
  assert.match(route, /\.\.\.employeeDeletionCleanupStatements\.map/);
  assert.match(route, /blockingRecords: assessment\.blockingRecords/);
  assert.match(assessment, /lower\(substr\(name,1,4\)\)<>'_cf_'/);
  assert.match(
    route,
    /Could not verify employee dependencies\. No data was changed\./,
  );
});

// ---------------------------------------------------------------------------
// Executes the real deletion SQL against the migrated schema.

async function migratedDatabase() {
  const db = new DatabaseSync(":memory:");
  const files = (await readdir(new URL("migrations/", root)))
    .filter((file) => file.endsWith(".sql"))
    .sort();
  for (const file of files) {
    const transactional = file === "0065_employee_profile_compensation.sql";
    if (transactional) db.exec("BEGIN;");
    db.exec(await readFile(new URL(`migrations/${file}`, root), "utf8"));
    if (transactional) db.exec("COMMIT;");
  }
  // Insert-time validation needs a full reference catalog; deletion and
  // update guards stay in place.
  for (const { name } of db
    .prepare(
      "SELECT name FROM sqlite_master WHERE type='trigger' AND (sql LIKE '%INSERT ON%' OR tbl_name='employees')",
    )
    .all()) {
    db.exec(`DROP TRIGGER "${name}"`);
  }
  db.exec("PRAGMA foreign_keys=ON");
  return db;
}

const ADMIN = { userId: 9001, employeeId: 9010, email: "admin@example.test" };
const TARGET = { employeeId: 9020, userId: 9002, email: "target@example.test" };
const OTHER = { employeeId: 9030, userId: 9003, email: "other@example.test" };

function seedOrganisation(db) {
  db.exec(`
    INSERT INTO employees (id, first_name, last_name, email, job_title, department, start_date, status) VALUES
      (${ADMIN.employeeId}, 'Admin', 'Person', '${ADMIN.email}', 'Admin', 'Ops', '2024-01-01', 'active'),
      (${TARGET.employeeId}, 'Target', 'Manager', '${TARGET.email}', 'Lead', 'Ops', '2024-01-01', 'active'),
      (${OTHER.employeeId}, 'Other', 'Person', '${OTHER.email}', 'Dev', 'Ops', '2024-01-01', 'active');
    INSERT INTO users (id, email, role, employee_id) VALUES
      (${ADMIN.userId}, '${ADMIN.email}', 'super_admin', ${ADMIN.employeeId}),
      (${TARGET.userId}, '${TARGET.email}', 'manager', ${TARGET.employeeId}),
      (${OTHER.userId}, '${OTHER.email}', 'employee', ${OTHER.employeeId});
  `);
}

/** Records that must not block: removed with the target or only unlinked. */
function seedNonBlockingRecords(db) {
  const t = TARGET;
  db.exec(`
    INSERT INTO employment_history (employee_id, effective_date, job_title, department, location, employment_type, status, change_reason)
      VALUES (${t.employeeId}, '2024-01-01', 'Lead', 'Ops', 'Lviv', 'full_time', 'active', 'Employee created'),
             (${t.employeeId}, '2025-01-01', 'Head', 'Ops', 'Lviv', 'full_time', 'active', 'Promotion');
    INSERT INTO employee_compensations (employee_id, kind, effective_from, amount_cents, currency, period, payment_schedule, created_by_email)
      VALUES (${t.employeeId}, 'base', '2024-01-01', 100000, 'USD', 'month', 'monthly', '${ADMIN.email}');
    INSERT INTO employee_terminations (employee_id, last_working_day, termination_type, terminated_by_email)
      VALUES (${t.employeeId}, '2026-01-01', 'resignation', '${ADMIN.email}');
    INSERT INTO employee_terminations (employee_id, last_working_day, termination_type, terminated_by_email, task_transfer_employee_id)
      VALUES (${OTHER.employeeId}, '2026-01-01', 'resignation', '${ADMIN.email}', ${t.employeeId});
    INSERT INTO employee_private_details (employee_id, updated_by_email) VALUES (${t.employeeId}, '${ADMIN.email}');
    INSERT INTO employee_profile_records (employee_id, kind, title) VALUES (${t.employeeId}, 'skill', 'SQL'), (${t.employeeId}, 'certification', 'Cert');
    INSERT INTO game_scores (employee_id, user_email) VALUES (${t.employeeId}, '${t.email}');
    INSERT INTO knowledge_articles (id, title, body, author_email) VALUES (1, 'Guide', 'Body', '${ADMIN.email}');
    INSERT INTO knowledge_article_access (article_id, employee_id, granted_by_email) VALUES (1, ${t.employeeId}, '${ADMIN.email}');
    INSERT INTO asset_page_access (employee_id, granted_by_email) VALUES (${t.employeeId}, '${ADMIN.email}');
    INSERT INTO announcement_managers (employee_id, granted_by_email) VALUES (${t.employeeId}, '${ADMIN.email}');
    INSERT INTO leave_types (id, code, name, color) VALUES (9100, 'qa_vacation', 'QA vacation', '#000000');
    INSERT INTO leave_balances (employee_id, leave_type_id, year, used, adjustment)
      VALUES (${t.employeeId}, 9100, 2026, 0, 0);
    INSERT INTO time_entries (id, employee_id, clock_in) VALUES (500, ${t.employeeId}, '2026-01-05T09:00:00Z');
    INSERT INTO break_entries (time_entry_id, started_at) VALUES (500, '2026-01-05T12:00:00Z');
    INSERT INTO time_corrections (employee_id, time_entry_id, requested_clock_in, requested_clock_out, reason)
      VALUES (${t.employeeId}, 500, '2026-01-05T09:00:00Z', '2026-01-05T17:00:00Z', 'Forgot');
    INSERT INTO timesheet_periods (employee_id, month) VALUES (${t.employeeId}, '2026-01');
    INSERT INTO work_schedules (employee_id) VALUES (${t.employeeId});
    INSERT INTO work_mode_entries (employee_id, work_date) VALUES (${t.employeeId}, '2026-01-05');
    -- The target's own 1:1 with a manager note, and a note the target wrote
    -- in someone else's meeting that the target also created.
    INSERT INTO one_on_one_plans (id, employee_id, facilitator_email, facilitator_kind) VALUES
      (60, ${t.employeeId}, '${ADMIN.email}', 'hr'),
      (61, ${OTHER.employeeId}, '${t.email}', 'manager');
    INSERT INTO one_on_one_meetings (id, plan_id, employee_id, facilitator_email, held_at, creator_user_id) VALUES
      (70, 60, ${t.employeeId}, '${ADMIN.email}', '2026-01-10', ${ADMIN.userId}),
      (71, 61, ${OTHER.employeeId}, '${t.email}', '2026-01-11', ${t.userId});
    INSERT INTO one_on_one_conversation_notes (id, meeting_id, author_user_id, note_type, body) VALUES
      (80, 70, ${ADMIN.userId}, 'selected_recipients', 'About target'),
      (81, 71, ${t.userId}, 'selected_recipients', 'By target'),
      (82, 71, ${OTHER.userId}, 'selected_recipients', 'By other');
    INSERT INTO one_on_one_note_recipients (note_id, user_id, granted_by_user_id, grant_source) VALUES
      (80, ${t.userId}, ${ADMIN.userId}, 'person'),
      (81, ${OTHER.userId}, ${t.userId}, 'person'),
      (82, ${t.userId}, ${OTHER.userId}, 'person');
    INSERT INTO announcements (id, title, body, published_at, created_by_email) VALUES (90, 'News', 'Body', '2026-01-01', '${ADMIN.email}');
    INSERT INTO announcement_polls (id, announcement_id, question, options_json) VALUES (91, 90, 'Q', '["a","b"]');
    INSERT INTO announcement_comments (announcement_id, user_id, user_email, body) VALUES (90, ${t.userId}, '${t.email}', 'Hi'), (90, ${OTHER.userId}, '${OTHER.email}', 'Hey');
    INSERT INTO announcement_reactions (announcement_id, user_id, user_email, emoji) VALUES (90, ${t.userId}, '${t.email}', '👍');
    INSERT INTO announcement_poll_responses (poll_id, user_id, user_email, option_index) VALUES (91, ${t.userId}, '${t.email}', 0);
    INSERT INTO announcement_dismissals (announcement_id, user_id, user_email) VALUES (90, ${t.userId}, '${t.email}');
    INSERT INTO notifications (user_id, user_email, title, message) VALUES (${t.userId}, '${t.email}', 'T', 'M');
    INSERT INTO notification_outbox (id, user_id, user_email, title, message, dedupe_key) VALUES ('outbox-1', ${t.userId}, '${t.email}', 'T', 'M', 'k1');
    INSERT INTO client_sessions (id, user_id, user_email, client_type, device_id, refresh_token_hash, expires_at)
      VALUES ('client-1', ${t.userId}, '${t.email}', 'mobile', 'device-1', 'hash-1', '2030-01-01');
    INSERT INTO mobile_push_tokens (user_id, user_email, token, platform) VALUES (${t.userId}, '${t.email}', 'token-1', 'ios');
    INSERT INTO web_sessions (id, user_id, provider_subject, expires_at) VALUES ('session-1', ${t.userId}, 'sub', '2030-01-01');
    INSERT INTO protected_admin_accounts (user_id, granted_by_user_id) VALUES (${ADMIN.userId}, ${t.userId});
  `);
}

function deleteEmployee(
  db,
  person,
  { blockingReferences = [], requestId = "req-1", accounts = 1 } = {},
) {
  const employee = db
    .prepare("SELECT first_name, last_name FROM employees WHERE id=?")
    .get(person.employeeId);
  const shared = [
    person.employeeId,
    person.email,
    employeeDeletionAuditKey(person.employeeId, requestId),
    ADMIN.email,
  ];
  db.exec("BEGIN");
  try {
    run(db, employeeDeletionAuditStatement(blockingReferences), [
      ...shared,
      ADMIN.userId,
      null,
      employee.first_name,
      employee.last_name,
      accounts,
      "{}",
      "2026-12-03T00:00:00Z",
    ]);
    const changes = employeeDeletionCleanupStatements.map((sql) =>
      Number(run(db, sql, shared).changes),
    );
    db.exec("COMMIT");
    return changes;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

const deleteTarget = (db, options) =>
  deleteEmployee(db, TARGET, options).at(-1);

const count = (db, sql) => db.prepare(sql).get().count;

/** D1 binds ?NNN by position; node:sqlite needs plain ? placeholders. */
function run(db, sql, values) {
  const ordered = [];
  const positional = sql.replace(/\?(\d+)/g, (_, index) => {
    ordered.push(values[Number(index) - 1]);
    return "?";
  });
  return db.prepare(positional).run(...ordered);
}

test("deleting a manager removes their own records and keeps other people's", async () => {
  const db = await migratedDatabase();
  try {
    seedOrganisation(db);
    seedNonBlockingRecords(db);
    assert.equal(deleteTarget(db), 1);

    const t = TARGET;
    assert.equal(
      count(
        db,
        `SELECT COUNT(*) AS count FROM employees WHERE id=${t.employeeId}`,
      ),
      0,
    );
    assert.equal(
      count(db, `SELECT COUNT(*) AS count FROM users WHERE id=${t.userId}`),
      0,
    );
    for (const table of [
      "employment_history",
      "employee_compensations",
      "employee_private_details",
      "employee_profile_records",
      "game_scores",
      "knowledge_article_access",
      "asset_page_access",
      "announcement_managers",
      "leave_balances",
      "time_entries",
      "time_corrections",
      "timesheet_periods",
      "work_schedules",
      "work_mode_entries",
      "one_on_one_plans",
      "one_on_one_meetings",
    ]) {
      assert.equal(
        count(
          db,
          `SELECT COUNT(*) AS count FROM ${table} WHERE employee_id=${t.employeeId}`,
        ),
        0,
        table,
      );
    }
    assert.equal(count(db, "SELECT COUNT(*) AS count FROM break_entries"), 0);
    // Other people's records stay; only the reference to the target goes.
    assert.deepEqual(
      db
        .prepare(
          "SELECT employee_id, task_transfer_employee_id FROM employee_terminations",
        )
        .all()
        .map((row) => ({ ...row })),
      [{ employee_id: OTHER.employeeId, task_transfer_employee_id: null }],
    );
    assert.equal(
      db
        .prepare("SELECT creator_user_id FROM one_on_one_meetings WHERE id=71")
        .get().creator_user_id,
      null,
    );
    assert.deepEqual(
      db
        .prepare("SELECT id FROM one_on_one_conversation_notes ORDER BY id")
        .all()
        .map((row) => String(row.id)),
      ["82"],
    );
    assert.equal(
      count(db, "SELECT COUNT(*) AS count FROM one_on_one_note_recipients"),
      0,
    );
    assert.equal(
      count(db, "SELECT COUNT(*) AS count FROM announcement_comments"),
      1,
    );
    assert.equal(
      db
        .prepare(
          `SELECT granted_by_user_id FROM protected_admin_accounts WHERE user_id=${ADMIN.userId}`,
        )
        .get().granted_by_user_id,
      null,
    );
    assert.equal(
      count(
        db,
        `SELECT COUNT(*) AS count FROM audit_events WHERE action='employee.permanently_deleted' AND entity_id='${TARGET.employeeId}:req-1'`,
      ),
      1,
    );
    assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
  } finally {
    db.close();
  }
});

test("a profile without an account is deleted", async () => {
  const db = await migratedDatabase();
  try {
    seedOrganisation(db);
    db.exec(`DELETE FROM users WHERE id=${TARGET.userId}`);
    assert.equal(deleteTarget(db, { requestId: "req-2", accounts: 0 }), 1);
    assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
  } finally {
    db.close();
  }
});

test("a blocking record or a protected account leaves everything untouched", async () => {
  const db = await migratedDatabase();
  try {
    seedOrganisation(db);
    seedNonBlockingRecords(db);
    const untouched = () => {
      assert.equal(
        count(
          db,
          `SELECT COUNT(*) AS count FROM employees WHERE id=${TARGET.employeeId}`,
        ),
        1,
      );
      assert.equal(
        count(db, "SELECT COUNT(*) AS count FROM employee_compensations"),
        1,
      );
    };

    db.exec(
      `UPDATE employees SET manager_id=${TARGET.employeeId} WHERE id=${OTHER.employeeId}`,
    );
    const subordinates = {
      ...reference("employees", "employees", "manager_id"),
      countFilter: "",
    };
    assert.equal(
      deleteTarget(db, {
        blockingReferences: [subordinates],
        requestId: "req-3",
      }),
      0,
    );
    untouched();
    assert.equal(
      count(
        db,
        "SELECT COUNT(*) AS count FROM audit_events WHERE entity_id LIKE '%req-3'",
      ),
      0,
    );
    db.exec(
      `UPDATE employees SET manager_id=NULL WHERE id=${OTHER.employeeId}`,
    );

    // Used leave blocks; the unused balance alone would not.
    const leave = {
      ...reference("employees", "leave_balances", "employee_id"),
      countFilter: employeeDeletionReferenceCountFilter(
        reference("employees", "leave_balances", "employee_id"),
      ),
    };
    db.exec(
      `UPDATE leave_balances SET used=1 WHERE employee_id=${TARGET.employeeId}`,
    );
    assert.equal(
      deleteTarget(db, { blockingReferences: [leave], requestId: "req-4" }),
      0,
    );
    untouched();
    db.exec(
      `UPDATE leave_balances SET used=0 WHERE employee_id=${TARGET.employeeId}`,
    );

    db.exec(`UPDATE users SET role='super_admin' WHERE id=${TARGET.userId}`);
    assert.equal(deleteTarget(db, { requestId: "req-5" }), 0);
    untouched();
    db.exec(`UPDATE users SET role='manager' WHERE id=${TARGET.userId}`);

    // With the blockers gone the unused balance no longer stops deletion.
    assert.equal(
      deleteTarget(db, { blockingReferences: [leave], requestId: "req-6" }),
      1,
    );
  } finally {
    db.close();
  }
});

test("another account sharing the email keeps its sessions and notifications", async () => {
  const db = await migratedDatabase();
  try {
    seedOrganisation(db);
    seedNonBlockingRecords(db);
    // An unlinked account that reuses the target's address, plus rows known
    // only by that address.
    db.exec(`
      UPDATE employees SET email='shared@example.test' WHERE id=${TARGET.employeeId};
      INSERT INTO users (id, email, role) VALUES (9104, 'Shared@example.test ', 'hr_admin');
      INSERT INTO notifications (user_id, user_email, title, message) VALUES (9104, 'shared@example.test', 'T', 'M');
      INSERT INTO mobile_push_tokens (user_id, user_email, token, platform) VALUES (9104, 'shared@example.test', 'token-2', 'ios');
      INSERT INTO notifications (user_id, user_email, title, message) VALUES (NULL, 'shared@example.test', 'T', 'Unlinked');
    `);
    const changes = deleteEmployee(
      db,
      { ...TARGET, email: "shared@example.test" },
      { requestId: "req-7" },
    );
    assert.equal(changes.at(-1), 1);
    assert.equal(
      count(
        db,
        "SELECT COUNT(*) AS count FROM notifications WHERE user_id=9104",
      ),
      1,
    );
    assert.equal(
      count(
        db,
        "SELECT COUNT(*) AS count FROM mobile_push_tokens WHERE user_id=9104",
      ),
      1,
    );
    assert.equal(
      count(
        db,
        "SELECT COUNT(*) AS count FROM notifications WHERE user_id IS NULL",
      ),
      0,
    );
  } finally {
    db.close();
  }
});

test("a request id used for one profile cannot unlock another", async () => {
  const db = await migratedDatabase();
  try {
    seedOrganisation(db);
    assert.equal(deleteTarget(db, { requestId: "shared-request" }), 1);
    // The other profile is protected, so its own guard fails; the earlier
    // audit event for the same request id must not let the cleanup run.
    db.exec(`UPDATE users SET role='super_admin' WHERE id=${OTHER.userId}`);
    assert.equal(
      deleteEmployee(db, OTHER, { requestId: "shared-request" }).at(-1),
      0,
    );
    assert.equal(
      count(db, `SELECT COUNT(*) AS count FROM users WHERE id=${OTHER.userId}`),
      1,
    );
  } finally {
    db.close();
  }
});

test("the dialog counts match what the cleanup actually changes", async () => {
  const db = await migratedDatabase();
  try {
    seedOrganisation(db);
    seedNonBlockingRecords(db);
    const values = [TARGET.employeeId, TARGET.email];
    const expected = employeeDeletionOutcomeCounts.map(({ sql }) =>
      count(
        db,
        sql.replace(/\?(\d+)/g, (_, i) => {
          const value = values[Number(i) - 1];
          return typeof value === "number" ? String(value) : `'${value}'`;
        }),
      ),
    );
    // Count-only steps are cleared by the database, not by a statement.
    const countedSteps = employeeDeletionOutcomeCounts
      .map((step, index) => ({ step, index }))
      .filter(({ step }) => !/employee_invitation_attempts/.test(step.sql));
    const changes = deleteEmployee(db, TARGET, { requestId: "req-8" });
    assert.equal(changes.length, countedSteps.length);
    countedSteps.forEach(({ step, index }, position) => {
      assert.equal(changes[position], expected[index], step.sql);
    });
  } finally {
    db.close();
  }
});

test("statements bind exactly the parameters D1 expects", () => {
  assert.equal(highestParameter(employeeDeletionAuditStatement([])), 11);
  for (const sql of employeeDeletionCleanupStatements) {
    assert.equal(highestParameter(sql), 4, sql);
  }
  for (const { sql } of employeeDeletionOutcomeCounts) {
    assert.ok(highestParameter(sql) <= 2, sql);
  }
});

test("deleting an invited employee keeps the invitation audit row", async () => {
  const migration = await readFile(
    new URL("migrations/0071_employee_invitations.sql", root),
    "utf8",
  );
  const db = new DatabaseSync(":memory:");
  try {
    db.exec(`
      PRAGMA foreign_keys=ON;
      CREATE TABLE employees(id INTEGER PRIMARY KEY);
      CREATE TABLE users(id INTEGER PRIMARY KEY, employee_id INTEGER UNIQUE REFERENCES employees(id));
    `);
    db.exec(migration);
    db.exec(`
      INSERT INTO employees VALUES (1),(2);
      INSERT INTO users(id,employee_id) VALUES (10,1),(20,2);
      INSERT INTO employee_invitation_attempts
        (id,employee_id,account_user_id,target_email,status,payload_json,requested_at,updated_at,accepted_at,actor_user_id,actor_email)
        VALUES ('synthetic-sent',2,20,'synthetic@example.test','sent','{}','2026-01-01','2026-01-01','2026-01-01',10,'admin@example.test');
    `);
    db.exec("BEGIN");
    db.exec("DELETE FROM users WHERE id=20 AND employee_id=2");
    db.exec("DELETE FROM employees WHERE id=2");
    db.exec("COMMIT");

    const attempt = db
      .prepare(
        "SELECT employee_id, account_user_id, actor_user_id, status FROM employee_invitation_attempts WHERE id='synthetic-sent'",
      )
      .get();
    assert.equal(attempt.employee_id, null);
    assert.equal(attempt.account_user_id, null);
    assert.equal(attempt.actor_user_id, 10);
    assert.equal(attempt.status, "sent");
    assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
  } finally {
    db.close();
  }
});
