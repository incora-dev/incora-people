// The real PATCH route and file rule run against the migrations and demo seed.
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
  // Same as databaseFromHistory: these two need an explicit transaction.
  const wrap = /^006[58]_employee_profile_compensation\.sql$/.test(file);
  db.exec(wrap ? `BEGIN;${sql};COMMIT;` : sql);
}
db.exec(await readFile(new URL("db/demo-seed.sql", root), "utf8"));

const account = (role) =>
  db
    .prepare(
      "SELECT u.id userId, u.email, u.role, u.employee_id employeeId FROM users u JOIN employees e ON e.id=u.employee_id WHERE u.role=? AND u.enabled=1 AND e.status='active' ORDER BY u.id LIMIT 1",
    )
    .get(role);
const admin = account("super_admin");
const employee = account("employee");
Object.assign(env, {
  DB: d1From(db),
  APP_MODE: "demo",
  DEMO_USER_EMAIL: admin.email,
});

const { PATCH } = await import("../app/api/employees/[id]/route.ts");
const { getAuthorizedStoredFile } =
  await import("../modules/files/authorization.ts");

const row = () =>
  db.prepare("SELECT * FROM employees WHERE id=?").get(employee.employeeId);

async function save(fields) {
  const current = row();
  const response = await PATCH(
    new Request("http://localhost/api/employees/1", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        firstName: current.first_name,
        lastName: current.last_name,
        email: current.email,
        jobTitle: current.job_title,
        department: current.department,
        division: current.division,
        team: current.team ?? "",
        level: current.level ?? "",
        employmentType: current.employment_type,
        status: current.status,
        managerId: current.manager_id,
        ...fields,
      }),
    }),
    { params: Promise.resolve({ id: String(employee.employeeId) }) },
  );
  assert.equal(response.status, 200, await response.clone().text());
}

const phones = () => ({ phone: row().phone, workPhone: row().work_phone });

test("work and private phone are saved separately and kept when omitted", async () => {
  await save({ phone: "+380000000001", workPhone: "+380000000002" });
  const saved = { phone: "+380000000001", workPhone: "+380000000002" };
  assert.deepEqual(phones(), saved);
  await save({});
  assert.deepEqual(phones(), saved);
  await save({ workPhone: "" });
  assert.deepEqual(phones(), { ...saved, workPhone: null });
});

test("the contacts edit changes only work phone, phone and address", async () => {
  const before = row();
  const response = await PATCH(
    new Request("http://localhost/api/employees/1", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        contactsEdit: true,
        workPhone: "+380000000003",
        phone: "",
        address: "Lviv",
      }),
    }),
    { params: Promise.resolve({ id: String(employee.employeeId) }) },
  );
  assert.equal(response.status, 200, await response.clone().text());
  const after = row();
  assert.deepEqual(
    [after.work_phone, after.phone, after.address],
    ["+380000000003", null, "Lviv"],
  );
  for (const key of Object.keys(before))
    if (!["work_phone", "phone", "address"].includes(key))
      assert.deepEqual(after[key], before[key], key);
  assert.ok(
    db
      .prepare(
        "SELECT 1 FROM audit_events WHERE entity_id=? AND details LIKE 'Updated contacts%'",
      )
      .get(String(employee.employeeId)),
  );
});

test("the Employee role downloads only their own certificates", async () => {
  const addCertificate = (id, ownerId) =>
    db
      .prepare(
        "INSERT INTO stored_files(id,owner_employee_id,kind,object_key,original_name,content_type,size_bytes,uploaded_by_email) VALUES(?,?,'certificate_attachment',?,'c.pdf','application/pdf',1,'x@example.test')",
      )
      .run(id, ownerId, id);
  addCertificate("own", employee.employeeId);
  addCertificate("other", admin.employeeId);
  assert.equal((await getAuthorizedStoredFile("own", employee))?.id, "own");
  assert.equal(await getAuthorizedStoredFile("other", employee), null);
  for (const viewer of [account("manager"), admin])
    assert.equal((await getAuthorizedStoredFile("own", viewer))?.id, "own");
});
