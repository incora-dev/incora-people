import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { inventoryAssignmentStatements } from "../modules/inventory/assignment.ts";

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

test("employees who have left cannot receive assets", async () => {
  const db = await database();
  assert.equal(assign(db, 9001, "gone@example.test"), 0);
  assert.deepEqual(assignedEvents(db), []);
});
