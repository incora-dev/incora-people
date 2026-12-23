import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import {
  buildTerminatedEmployeeImportSql,
  toIsoDate,
} from "../scripts/lib/terminated-employee-import-sql.mjs";

const root = new URL("../", import.meta.url);

/** Runs every migration; `seed` runs just before `seedBefore`. */
async function migrate(seedBefore, seed) {
  const db = new DatabaseSync(":memory:"); // foreign keys on, as in D1
  const files = (await readdir(new URL("migrations/", root)))
    .filter((file) => file.endsWith(".sql"))
    .sort();
  for (const file of files) {
    if (file === seedBefore) seed(db);
    const transactional = file === "0065_employee_profile_compensation.sql";
    if (transactional) db.exec("BEGIN;");
    db.exec(await readFile(new URL(`migrations/${file}`, root), "utf8"));
    if (transactional) db.exec("COMMIT;");
  }
  return db;
}

const header = [
  "PeopleForce ID",
  "Ідентифікатор працівника",
  "Ім'я",
  "Прізвище",
  "Електронна пошта",
  "Мобільний телефон",
  "Дата народження",
  "Рівень",
  "Посада",
  "Департамент",
  "Підрозділ",
  "Локація",
  "Тип роботи",
  "Дата початку",
  "Випр. термін закінчується",
  "Дата звільнення",
  "Менеджер",
];
// Synthetic people only.
const body = [
  [
    "1",
    "INC-1",
    "Demo",
    "One",
    "demo.one@example.test",
    "+380000000001",
    "32823",
    "Middle",
    "QA",
    "QA Department",
    "Europe",
    "Kyiv",
    "Неповна зайнятість",
    "45516",
    "45608",
    "45702",
    "Demo Manager",
  ],
  [
    "2",
    "",
    "Demo",
    "Two",
    "",
    "+380000000002",
    "33000",
    "",
    "Designer",
    "Product",
    "Ukraine",
    "Lviv",
    "Повна зайнятість",
    "45000",
    "",
    "45100",
    "",
  ],
];

test("dates convert from Excel serial days", () => {
  assert.equal(toIsoDate("45702"), "2025-02-14");
  assert.equal(toIsoDate("45702.75"), "2025-02-14");
  assert.equal(toIsoDate("2025-02-14"), "2025-02-14");
  assert.equal(toIsoDate(""), null);
});

test("former employees import as inactive, with an empty termination type", async () => {
  const db = await migrate();
  const { sql, count } = buildTerminatedEmployeeImportSql(header, body);
  assert.equal(count, 2);
  db.exec(sql);
  db.exec(sql); // re-running adds nothing

  const people = db
    .prepare(
      "SELECT e.first_name, e.last_name, e.email, e.status, e.employee_code, e.division, e.department, e.job_title, e.level, e.employment_type, t.last_working_day, t.termination_type, t.reason_codes_json FROM employees e JOIN employee_terminations t ON t.employee_id = e.id WHERE e.last_name IN ('One','Two') ORDER BY e.last_name",
    )
    .all()
    .map((row) => ({ ...row }));
  assert.deepEqual(people, [
    {
      first_name: "Demo",
      last_name: "One",
      email: "demo.one@example.test",
      status: "inactive",
      employee_code: "INC-1",
      division: "Europe",
      department: "QA Department",
      job_title: "QA",
      level: "Middle",
      employment_type: "Part-time",
      last_working_day: "2025-02-14",
      termination_type: null,
      reason_codes_json: "[]",
    },
    {
      first_name: "Demo",
      last_name: "Two",
      email: "pf-2@former.invalid",
      status: "inactive",
      employee_code: null,
      division: "Ukraine",
      department: "Product",
      job_title: "Designer",
      level: null,
      employment_type: "Full-time",
      last_working_day: "2023-06-23",
      termination_type: null,
      reason_codes_json: "[]",
    },
  ]);
  const history = db
    .prepare(
      "SELECT h.status, h.change_reason FROM employment_history h JOIN employees e ON e.id = h.employee_id WHERE e.last_name = 'Two' ORDER BY h.id",
    )
    .all()
    .map((row) => ({ ...row }));
  assert.deepEqual(history, [
    { status: "active", change_reason: "Employee created" },
    { status: "inactive", change_reason: "Employment ended:" },
  ]);
});

test("0089 keeps existing terminations and allows an empty type", async () => {
  const db = await migrate("0089_optional_termination_type.sql", (db) => {
    for (const { name } of db
      .prepare(
        "SELECT name FROM sqlite_master WHERE type = 'trigger' AND tbl_name = 'employees'",
      )
      .all())
      db.exec(`DROP TRIGGER "${name}"`);
    db.exec(`
      INSERT INTO employees (id, first_name, last_name, email, job_title, department, start_date, status)
        VALUES (9001, 'Demo', 'Gone', 'gone@example.test', 'QA', 'QA', '2024-01-01', 'inactive'),
               (9002, 'Demo', 'Left', 'left@example.test', 'QA', 'QA', '2024-01-01', 'inactive');
      INSERT INTO employee_terminations (employee_id, last_working_day, termination_type, terminated_by_email)
        VALUES (9001, '2025-01-31', 'resignation', 'hr@example.test');
    `);
  });
  db.exec(
    "INSERT INTO employee_terminations (employee_id, last_working_day, terminated_by_email) VALUES (9002, '2025-02-28', 'hr@example.test')",
  );
  assert.deepEqual(
    db
      .prepare(
        "SELECT employee_id, termination_type FROM employee_terminations WHERE employee_id > 9000 ORDER BY employee_id",
      )
      .all()
      .map((row) => ({ ...row })),
    [
      { employee_id: 9001, termination_type: "resignation" },
      { employee_id: 9002, termination_type: null },
    ],
  );
});

const withCells = (row, changes) =>
  row.map((cell, index) => (index in changes ? changes[index] : cell));
const count = (db, sql) => db.prepare(sql).get().n;

test("an existing person is never given a termination or history", async () => {
  const db = await migrate();
  const { sql } = buildTerminatedEmployeeImportSql(header, body);
  db.exec(sql);
  // Someone archived the old way: inactive, no termination, no history.
  db.exec(`
    DELETE FROM employee_terminations WHERE employee_id = (SELECT id FROM employees WHERE last_name = 'Two');
    DELETE FROM employment_history WHERE employee_id = (SELECT id FROM employees WHERE last_name = 'Two');
  `);
  db.exec(sql);
  assert.equal(
    count(
      db,
      "SELECT count(*) n FROM employee_terminations t JOIN employees e ON e.id = t.employee_id WHERE e.last_name = 'Two'",
    ),
    0,
  );
  assert.equal(
    count(
      db,
      "SELECT count(*) n FROM employment_history h JOIN employees e ON e.id = h.employee_id WHERE e.last_name = 'Two'",
    ),
    0,
  );
  assert.equal(
    count(
      db,
      "SELECT count(*) n FROM sqlite_master WHERE name = '_peopleforce_import'",
    ),
    0,
  );
});

test("a row that cannot be inserted stops the import", async () => {
  const db = await migrate();
  db.exec(
    "INSERT INTO org_units (type, name, active) VALUES ('department', 'Product', 0)",
  );
  assert.throws(
    () => db.exec(buildTerminatedEmployeeImportSql(header, body).sql),
    /row_not_imported/,
  );
});

test("a person without a birth date is not matched by name alone", async () => {
  const db = await migrate();
  db.exec(buildTerminatedEmployeeImportSql(header, body).sql);
  const namesake = withCells(body[1], { 0: "3", 6: "" });
  db.exec(buildTerminatedEmployeeImportSql(header, [namesake]).sql);
  assert.equal(
    count(
      db,
      "SELECT count(*) n FROM employees e JOIN employee_terminations t ON t.employee_id = e.id WHERE e.last_name = 'Two'",
    ),
    2,
  );
});

test("the file is rejected for duplicates and missing required fields", () => {
  const sameEmail = withCells(body[1], { 0: "3", 4: "demo.one@example.test" });
  assert.throws(
    () => buildTerminatedEmployeeImportSql(header, [body[0], sameEmail]),
    /Duplicate in the file/,
  );
  assert.throws(
    () =>
      buildTerminatedEmployeeImportSql(header, [
        withCells(body[0], { 10: "" }),
      ]),
    /Підрозділ is empty/,
  );
});
