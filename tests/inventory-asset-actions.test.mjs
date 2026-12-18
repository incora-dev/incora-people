import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import {
  assetArchiveStatements,
  assetCopyStatements,
  assetReturnStatements,
  assetUpdateStatements,
} from "../modules/inventory/asset-actions.ts";

const root = new URL("../", import.meta.url);
const now = "2026-12-17T10:00:00.000Z";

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
    INSERT INTO employees (id, first_name, last_name, email, job_title, department, start_date, status)
      VALUES (8001, 'Demo', 'Person', 'demo@example.test', 'CTO', 'Engineering', '2024-01-01', 'active'),
             (8002, 'Next', 'Person', 'next@example.test', 'QA', 'Engineering', '2024-01-01', 'active');
    INSERT INTO inventory_categories (id, name, created_by_email, updated_by_email)
      VALUES (900, 'Test equipment', 'system', 'system');
    INSERT OR IGNORE INTO inventory_groups (category_id, name, created_by_email, updated_by_email)
      VALUES (900, 'Ноутбук', 'system', 'system'), (900, 'Монітор', 'system', 'system'),
             (900, 'Списано', 'system', 'system');
    INSERT INTO inventory_storage_locations (id, name, created_by_email, updated_by_email)
      VALUES (700, 'Test office', 'system', 'system');
    INSERT INTO inventory_items (id, group_id, sku, name, created_by_email, updated_by_email, serial_number)
      SELECT 9001, id, 'T-002', 'Laptop A', 'system', 'system', 'SN-1'
      FROM inventory_groups WHERE name = 'Ноутбук';
    INSERT INTO inventory_item_stocks (item_id, location_id, quantity, minimum_quantity)
      VALUES (9001, 700, 1, 0);
    UPDATE inventory_items SET assigned_employee_id = 8001, assigned_since = '2026-12-01' WHERE id = 9001;
    INSERT INTO inventory_item_assignments (item_id, employee_id, starts_on, status, created_by_email)
      VALUES (9001, 8002, '2027-01-01', 'scheduled', 'system');
  `);
  return db;
}

/** As the route's D1 batch does; returns the changes of each statement. */
const run = (db, statements) =>
  statements.map(({ sql, values }) => db.prepare(sql).run(...values).changes);

const item = (db, sku) => ({
  ...db
    .prepare(
      `SELECT item.*, grp.name AS groupName FROM inventory_items item
       JOIN inventory_groups grp ON grp.id = item.group_id WHERE item.sku = ?`,
    )
    .get(sku),
});

const history = (db) =>
  db
    .prepare(
      "SELECT employee_id AS id, status, ends_on AS endsOn FROM inventory_item_assignments WHERE item_id = 9001 ORDER BY id",
    )
    .all()
    .map((row) => ({ ...row }));

const fields = {
  sku: "T-100",
  name: "Laptop B",
  category: "monitor",
  description: "Spare",
  serialNumber: "SN-2",
  price: "100",
  division: "",
  department: "",
  warrantyEnds: null,
  repairHistory: "",
  attributes: [{ label: "Модель", value: "X1" }],
};

test("editing changes the characteristics and keeps the holder", async () => {
  const db = await database();
  run(db, assetUpdateStatements(9001, fields, "admin@example.test", now));
  const saved = item(db, "T-100");
  assert.equal(saved.name, "Laptop B");
  assert.equal(saved.groupName, "Монітор");
  assert.equal(saved.assigned_employee_id, 8001);
  assert.equal(saved.assigned_since, "2026-12-01");
});

test("a copy is a new unassigned asset in the same location", async () => {
  const db = await database();
  run(db, assetCopyStatements(9001, fields, "admin@example.test", now));
  const copy = item(db, "T-100");
  assert.equal(copy.assigned_employee_id, null);
  assert.equal(copy.serial_number, "SN-2");
  assert.deepEqual(
    db
      .prepare(
        "SELECT location_id AS id, quantity FROM inventory_item_stocks WHERE item_id = ?",
      )
      .all(copy.id)
      .map((row) => ({ ...row })),
    [{ id: 700, quantity: 0 }],
  );
});

test("copying a missing asset writes nothing", async () => {
  const db = await database();
  const changes = run(
    db,
    assetCopyStatements(1, { ...fields, sku: "T-002" }, "a@example.test", now),
  );
  assert.deepEqual(changes, [0, 0, 0]);
});

test("a return ends the assignment today and keeps the planned one", async () => {
  const db = await database();
  run(db, assetReturnStatements(9001, "2026-12-17", "admin@example.test", now));
  assert.equal(item(db, "T-002").assigned_employee_id, null);
  assert.deepEqual(history(db), [
    { id: 8001, status: "completed", endsOn: "2026-12-17" },
    { id: 8002, status: "scheduled", endsOn: null },
  ]);
});

test("archiving returns the asset, drops the plan and writes it off", async () => {
  const db = await database();
  const changes = run(
    db,
    assetArchiveStatements(9001, "2026-12-17", "admin@example.test", now),
  );
  assert.ok(changes.at(-1));
  const archived = item(db, "T-002");
  assert.equal(archived.groupName, "Списано");
  assert.equal(archived.assigned_employee_id, null);
  assert.deepEqual(
    history(db).map((row) => row.status),
    ["completed", "cancelled"],
  );
});

test("without a write-off group an archive changes nothing", async () => {
  const db = await database();
  db.exec("UPDATE inventory_groups SET name = 'Old' WHERE name = 'Списано';");
  const changes = run(
    db,
    assetArchiveStatements(9001, "2026-12-17", "admin@example.test", now),
  );
  assert.ok(changes.every((count) => count === 0));
  assert.equal(item(db, "T-002").assigned_employee_id, 8001);
});
