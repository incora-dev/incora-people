import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

const root = new URL("../", import.meta.url);
const migration = "0088_inventory_assignment_holder_names.sql";

/** Runs every migration before 0088, then `seed`, then 0088. */
async function migrate(seed) {
  const db = new DatabaseSync(":memory:");
  const files = (await readdir(new URL("migrations/", root)))
    .filter((file) => file.endsWith(".sql") && file < migration)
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
  db.exec(seed);
  db.exec(await readFile(new URL(`migrations/${migration}`, root), "utf8"));
  return db;
}

const rows = (db, sql) =>
  db
    .prepare(sql)
    .all()
    .map((row) => ({ ...row }));

test("text holders move into history and existing history is kept", async () => {
  const db = await migrate(`
    INSERT INTO employees (first_name, last_name, email, job_title, department, start_date)
      VALUES ('Demo', 'Person', 'demo@example.test', 'CTO', 'Engineering', '2024-01-01');
    INSERT INTO inventory_categories (name, created_by_email, updated_by_email)
      VALUES ('Техніка', 'system', 'system');
    INSERT INTO inventory_groups (category_id, name, created_by_email, updated_by_email)
      VALUES (1, 'Ноутбук', 'system', 'system');
    INSERT INTO inventory_items (id, group_id, sku, name, created_by_email, updated_by_email, assignee_name, assigned_since)
      VALUES (1, 1, 'A', 'Laptop A', 'system', 'system', 'Gone Person', '2025-01-22'),
             (2, 1, 'B', 'Laptop B', 'system', 'system', '', NULL);
    UPDATE inventory_items SET assigned_employee_id = 1, assigned_since = '2025-02-01' WHERE id = 2;
  `);
  assert.deepEqual(
    rows(
      db,
      "SELECT item_id AS itemId, employee_id AS employeeId, holder_name AS name, starts_on AS startsOn, ends_on AS endsOn, status FROM inventory_item_assignments ORDER BY id",
    ),
    [
      {
        itemId: 2,
        employeeId: 1,
        name: "",
        startsOn: "2025-02-01",
        endsOn: null,
        status: "active",
      },
      {
        itemId: 1,
        employeeId: null,
        name: "Gone Person",
        startsOn: "2025-01-22",
        endsOn: null,
        status: "completed",
      },
    ],
  );
  assert.deepEqual(
    rows(
      db,
      "SELECT assignee_name AS name, assigned_since AS since FROM inventory_items WHERE id = 1",
    ),
    [{ name: "", since: null }],
  );
  // The rebuilt table keeps the holder trigger and its rules.
  db.exec(
    "UPDATE inventory_items SET assigned_employee_id = 1, assigned_since = '2025-03-01' WHERE id = 1",
  );
  assert.equal(
    rows(
      db,
      "SELECT count(*) AS n FROM inventory_item_assignments WHERE item_id = 1 AND status = 'active'",
    )[0].n,
    1,
  );
  assert.throws(() =>
    db.exec(
      "INSERT INTO inventory_item_assignments (item_id, holder_name, status, created_by_email) VALUES (2, 'X', 'active', 'system')",
    ),
  );
});
