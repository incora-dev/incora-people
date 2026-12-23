import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import {
  assignmentDeleteStatements,
  assignmentUpdateStatements,
  cancelScheduledAssignmentSql,
  dueAssignmentStatements,
  inventoryAssignmentStatements,
  scheduledAssignmentStatement,
} from "../modules/inventory/assignment.ts";

const root = new URL("../", import.meta.url);

async function database() {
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
  for (const { name } of db
    .prepare(
      "SELECT name FROM sqlite_master WHERE type = 'trigger' AND tbl_name = 'employees'",
    )
    .all())
    db.exec(`DROP TRIGGER "${name}"`);
  db.exec(`
    INSERT INTO employees (first_name, last_name, email, job_title, department, start_date, status)
      VALUES ('Demo', 'Person', 'demo@example.test', 'CTO', 'Engineering', '2024-01-01', 'active'),
             ('Gone', 'Person', 'gone@example.test', 'QA', 'Engineering', '2024-01-01', 'inactive');
    INSERT INTO inventory_categories (name, created_by_email, updated_by_email)
      VALUES ('Техніка', 'system', 'system');
    INSERT INTO inventory_groups (category_id, name, created_by_email, updated_by_email)
      VALUES (1, 'Ноутбук', 'system', 'system'), (1, 'Списано', 'system', 'system'),
             (1, 'Кабелі', 'system', 'system');
    INSERT INTO inventory_items (id, group_id, sku, name, created_by_email, updated_by_email, active, assignee_name, assigned_since)
      VALUES (9001, 1, 'T-002', 'Laptop A', 'system', 'system', 1, 'Old Holder', '2023-05-01'),
             (9002, 1, 'T-003', 'Laptop B', 'system', 'system', 0, '', NULL),
             (9003, 2, 'T-065', 'Old laptop', 'system', 'system', 1, '', NULL),
             (9004, 3, 'T-CAB', 'Cable', 'system', 'system', 1, '', NULL);
  `);
  return db;
}

const employeeId = (db, email) =>
  db.prepare("SELECT id FROM employees WHERE email = ?").get(email).id;

/** Runs the item.assign statements as the route's batch does. */
function assign(db, itemId, email = "demo@example.test") {
  const statements = inventoryAssignmentStatements(
    {
      itemId,
      assignedEmployeeId: employeeId(db, email),
      assignedSince: "2026-12-01",
    },
    "admin@example.test",
    "2026-12-01T10:00:00.000Z",
  );
  const [changes] = statements.map(
    ({ sql, values }) => db.prepare(sql).run(...values).changes,
  );
  return changes;
}

const assignedEvents = (db) =>
  db
    .prepare(
      "SELECT entity_id AS id, details FROM inventory_catalog_events WHERE action = 'assigned'",
    )
    .all()
    .map((row) => ({ ...row }));

test("assigning an asset replaces the holder and logs the employee id only", async () => {
  const db = await database();
  const demo = employeeId(db, "demo@example.test");
  assert.equal(assign(db, 9001), 1);
  assert.deepEqual(
    {
      ...db
        .prepare(
          "SELECT assigned_employee_id AS employeeId, assignee_name AS holder, assigned_since AS since, updated_by_email AS actor FROM inventory_items WHERE id = 9001",
        )
        .get(),
    },
    {
      employeeId: demo,
      holder: "",
      since: "2026-12-01",
      actor: "admin@example.test",
    },
  );
  // History is readable beyond inventory managers: no holder names in it.
  assert.deepEqual(assignedEvents(db), [
    { id: 9001, details: `T-002: employee #${demo} since 2026-12-01` },
  ]);
});

test("inactive, written-off and non-asset items cannot be assigned", async () => {
  const db = await database();
  for (const itemId of [9002, 9003, 9004]) assert.equal(assign(db, itemId), 0);
  assert.deepEqual(assignedEvents(db), []);
});

test("employees who have left can receive assets", async () => {
  const db = await database();
  assert.equal(assign(db, 9001, "gone@example.test"), 1);
  assert.equal(assignedEvents(db).length, 1);
});

const history = (db, itemId = 9001) =>
  db
    .prepare(
      "SELECT employee_id AS employeeId, starts_on AS startsOn, ends_on AS endsOn, status FROM inventory_item_assignments WHERE item_id = ? ORDER BY id",
    )
    .all(itemId)
    .map((row) => ({ ...row }));

function run(db, statements) {
  return statements.map(
    ({ sql, values }) => db.prepare(sql).run(...values).changes,
  );
}

function schedule(db, email, date, assignmentId) {
  return run(db, [
    scheduledAssignmentStatement(
      {
        itemId: 9001,
        assignedEmployeeId: employeeId(db, email),
        assignedSince: date,
        assignmentId,
      },
      "admin@example.test",
      "2026-12-01T10:00:00.000Z",
    ),
  ])[0];
}

test("a scheduled handover waits for its date, then replaces the holder and keeps history", async () => {
  const db = await database();
  db.exec(`INSERT INTO employees (first_name, last_name, email, job_title, department, start_date, status)
    VALUES ('Next', 'Person', 'next@example.test', 'QA', 'Engineering', '2024-01-01', 'active')`);
  const demo = employeeId(db, "demo@example.test");
  const next = employeeId(db, "next@example.test");
  assign(db, 9001);
  assert.equal(schedule(db, "next@example.test", "2026-12-10"), 1);
  // One plan per item: a second one is refused.
  assert.throws(
    () => schedule(db, "demo@example.test", "2026-12-12"),
    /UNIQUE constraint failed/,
  );

  run(db, dueAssignmentStatements("2026-12-09", "2026-12-09T00:05:00.000Z"));
  assert.equal(
    db
      .prepare(
        "SELECT assigned_employee_id AS id FROM inventory_items WHERE id = 9001",
      )
      .get().id,
    demo,
  );

  run(db, dueAssignmentStatements("2026-12-10", "2026-12-10T00:05:00.000Z"));
  assert.deepEqual(
    {
      ...db
        .prepare(
          "SELECT assigned_employee_id AS id, assigned_since AS since FROM inventory_items WHERE id = 9001",
        )
        .get(),
    },
    { id: next, since: "2026-12-10" },
  );
  assert.deepEqual(history(db), [
    {
      employeeId: demo,
      startsOn: "2026-12-01",
      endsOn: "2026-12-09",
      status: "completed",
    },
    {
      employeeId: next,
      startsOn: "2026-12-10",
      endsOn: null,
      status: "active",
    },
  ]);
  // Running the cron again changes nothing.
  run(db, dueAssignmentStatements("2026-12-11", "2026-12-11T00:05:00.000Z"));
  assert.equal(history(db).length, 2);
});

test("a scheduled handover can be edited and cancelled, also for a leaver", async () => {
  const db = await database();
  assign(db, 9001);
  schedule(db, "demo@example.test", "2026-12-10");
  const [{ id }] = db
    .prepare(
      "SELECT id FROM inventory_item_assignments WHERE status = 'scheduled'",
    )
    .all();
  assert.equal(schedule(db, "demo@example.test", "2026-12-20", id), 1);
  assert.equal(
    db.prepare(cancelScheduledAssignmentSql).run("now", id, 9001).changes,
    1,
  );
  assert.equal(
    db.prepare(cancelScheduledAssignmentSql).run("now", id, 9001).changes,
    0,
  );
  // An employee who has left can be planned too.
  assert.equal(schedule(db, "gone@example.test", "2026-12-15"), 1);
  assert.deepEqual(
    history(db).map((row) => row.status),
    ["active", "cancelled", "scheduled"],
  );
});

test("handover dates can be corrected, and a handover deleted with its holder", async () => {
  const db = await database();
  const demo = employeeId(db, "demo@example.test");
  const ids = () =>
    db
      .prepare("SELECT id FROM inventory_item_assignments ORDER BY id")
      .all()
      .map((row) => row.id);
  const holder = () => ({
    ...db
      .prepare(
        "SELECT assigned_employee_id AS employeeId, assigned_since AS since FROM inventory_items WHERE id = 9001",
      )
      .get(),
  });
  const update = (assignmentId, startsOn, endsOn, now) =>
    run(
      db,
      assignmentUpdateStatements(
        { itemId: 9001, assignmentId, startsOn, endsOn },
        "admin@example.test",
        now,
      ),
    );
  assign(db, 9001);
  run(db, [
    {
      sql: "UPDATE inventory_items SET assigned_employee_id = NULL, assigned_since = NULL WHERE id = 9001",
      values: [],
    },
  ]);
  assign(db, 9001);
  const [past, current] = ids();

  // A past handover needs a return date, not before the issue date.
  assert.deepEqual(update(past, "2026-10-01", "2026-10-31", "t3"), [1, 0, 1]);
  assert.deepEqual(update(past, "2026-10-01", "2026-09-30", "t4")[0], 0);
  assert.deepEqual(update(past, "2026-10-01", undefined, "t5")[0], 0);
  // The current handover moves the item's date; a return date is refused.
  assert.deepEqual(update(current, "2026-11-20", undefined, "t1"), [1, 1, 1]);
  assert.deepEqual(holder(), { employeeId: demo, since: "2026-11-20" });
  assert.deepEqual(
    update(current, "2026-11-21", "2026-11-30", "t2"),
    [0, 0, 0],
  );
  assert.deepEqual(
    history(db).map(({ startsOn, endsOn }) => [startsOn, endsOn]),
    [
      ["2026-10-01", "2026-10-31"],
      ["2026-11-20", null],
    ],
  );
  // Handovers of one item cannot overlap; touching ends can.
  assert.deepEqual(update(current, "2026-10-15", undefined, "t6")[0], 0);
  assert.deepEqual(update(past, "2026-10-01", "2026-12-01", "t7")[0], 0);
  assert.deepEqual(update(past, "2026-10-01", "2026-11-20", "t8")[0], 1);
  update(past, "2026-10-01", "2026-10-31", "t9");

  // A written-off item keeps its history as it is.
  db.prepare("UPDATE inventory_items SET group_id = 2 WHERE id = 9001").run();
  assert.deepEqual(update(past, "2026-10-02", "2026-10-31", "t10")[0], 0);
  db.prepare("UPDATE inventory_items SET group_id = 1 WHERE id = 9001").run();

  const remove = (assignmentId) =>
    run(
      db,
      assignmentDeleteStatements(
        { itemId: 9001, assignmentId },
        "admin@example.test",
        "t11",
      ),
    );
  // Deleting the current handover frees the item and leaves no history row.
  assert.deepEqual(remove(current), [1, 1, 1]);
  assert.deepEqual(holder(), { employeeId: null, since: null });
  assert.deepEqual(ids(), [past]);
  assert.deepEqual(remove(past), [1, 0, 1]);
  assert.deepEqual(remove(past), [0, 0, 0]);
  assert.deepEqual(ids(), []);
  assert.deepEqual(
    db
      .prepare(
        "SELECT action FROM inventory_catalog_events WHERE action LIKE 'assignment_%' ORDER BY id",
      )
      .all()
      .map((row) => row.action),
    [
      ...Array(4).fill("assignment_updated"),
      "assignment_deleted",
      "assignment_deleted",
    ],
  );
});
