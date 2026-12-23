// Employees fill in their own skills, education and certificates.
// The real profile-records route runs against the migrations and demo seed.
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
db.exec(
  "INSERT OR IGNORE INTO reference_values(kind,value,label,sort_order,active) VALUES('technology','self-service-ts','Self Service TS',1,1)",
);

const account = (role) =>
  db
    .prepare(
      "SELECT u.id userId, u.email, u.role, u.employee_id employeeId FROM users u JOIN employees e ON e.id=u.employee_id WHERE u.role=? AND u.enabled=1 AND e.status='active' ORDER BY u.id LIMIT 1",
    )
    .get(role);
const admin = account("super_admin");
const employee = account("employee");
const objects = new Map();
Object.assign(env, {
  DB: d1From(db),
  APP_MODE: "demo",
  FILES: {
    put: async (key) => void objects.set(key, true),
    delete: async (key) => void objects.delete(key),
  },
});
const as = (user) => (env.DEMO_USER_EMAIL = user.email);

const { POST, PATCH, DELETE } =
  await import("../app/api/employees/[id]/profile-records/route.ts");
const access = await import("../modules/people/profile-record-access.ts");

const url = "http://localhost/api/employees/x/profile-records";
const params = (employeeId) => ({
  params: Promise.resolve({ id: String(employeeId) }),
});
const json = (method, body) =>
  new Request(url, {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
const create = (employeeId, body) =>
  POST(json("POST", body), params(employeeId));
const update = (employeeId, body) =>
  PATCH(json("PATCH", body), params(employeeId));
const remove = (employeeId, recordId) =>
  DELETE(
    new Request(`${url}?recordId=${recordId}`, { method: "DELETE" }),
    params(employeeId),
  );
const insertRecord = (employeeId, kind, title, extra = {}) =>
  db
    .prepare(
      "INSERT INTO employee_profile_records(employee_id,kind,title,subtitle,notes) VALUES(?,?,?,?,?) RETURNING id",
    )
    .get(employeeId, kind, title, extra.subtitle ?? "", extra.notes ?? "").id;
const recordRow = (id) =>
  db.prepare("SELECT * FROM employee_profile_records WHERE id=?").get(id);
const lastAudit = (action) =>
  db
    .prepare(
      "SELECT * FROM audit_events WHERE action=? ORDER BY id DESC LIMIT 1",
    )
    .get(action);

test("the access rule: HR everywhere, the employee only their own three kinds", () => {
  const own = {
    managePeople: false,
    viewerEmployeeId: 7,
    employeeId: 7,
    createdByOwner: true,
  };
  for (const kind of ["skill", "education", "certification"])
    assert.equal(access.canChangeProfileRecord({ ...own, kind }), true, kind);
  for (const kind of [
    "emergency_contact",
    "dependent",
    "experience",
    "compensation",
  ])
    assert.equal(access.canChangeProfileRecord({ ...own, kind }), false, kind);
  assert.equal(
    access.canChangeProfileRecord({ ...own, employeeId: 8, kind: "skill" }),
    false,
  );
  assert.equal(
    access.canChangeProfileRecord({
      ...own,
      kind: "skill",
      createdByOwner: false,
    }),
    false,
  );
  // An account without an employee owns no profile.
  assert.equal(
    access.canOpenProfileRecords({
      managePeople: false,
      viewerEmployeeId: null,
      employeeId: 0,
    }),
    false,
  );
  assert.equal(
    access.canChangeProfileRecord({
      managePeople: true,
      viewerEmployeeId: 1,
      employeeId: 8,
      kind: "emergency_contact",
      createdByOwner: false,
    }),
    true,
  );
});

test("an employee adds, edits and deletes their own education, with audit", async () => {
  as(employee);
  const created = await create(employee.employeeId, {
    kind: "education",
    title: "Lviv Polytechnic",
    subtitle: "BSc Computer Science",
    startedOn: "2015-09-01",
    endedOn: "2019-06-30",
  });
  assert.equal(created.status, 201, await created.clone().text());
  const { record } = await created.json();
  assert.equal(recordRow(record.id).employee_id, employee.employeeId);
  assert.equal(
    lastAudit("employee.profile_record_created").actor_email,
    employee.email,
  );

  const updated = await update(employee.employeeId, {
    recordId: record.id,
    kind: "education",
    title: "Lviv Polytechnic",
    subtitle: "MSc Computer Science",
  });
  assert.equal(updated.status, 200, await updated.clone().text());
  assert.equal(recordRow(record.id).subtitle, "MSc Computer Science");
  assert.equal(
    lastAudit("employee.profile_record_updated").actor_email,
    employee.email,
  );

  const deleted = await remove(employee.employeeId, record.id);
  assert.equal(deleted.status, 200, await deleted.clone().text());
  assert.equal(recordRow(record.id), undefined);
  assert.equal(
    lastAudit("employee.profile_record_deleted").actor_email,
    employee.email,
  );
});

test("an employee adds a skill from the catalog and a certificate with an attachment", async () => {
  as(employee);
  const skill = await create(employee.employeeId, {
    kind: "skill",
    title: "Self Service TS",
  });
  assert.equal(skill.status, 201, await skill.clone().text());

  const body = new FormData();
  body.set("kind", "certification");
  body.set("title", "AWS Solutions Architect");
  body.set(
    "file",
    new File(["%PDF-1.4 synthetic"], "cert.pdf", { type: "application/pdf" }),
  );
  const certificate = await POST(
    new Request(url, { method: "POST", body }),
    params(employee.employeeId),
  );
  assert.equal(certificate.status, 201, await certificate.clone().text());
  const { record } = await certificate.json();
  assert.ok(record.attachmentFileId);
  const file = db
    .prepare("SELECT * FROM stored_files WHERE id=?")
    .get(record.attachmentFileId);
  assert.equal(file.owner_employee_id, employee.employeeId);
  assert.equal(file.related_entity_id, String(record.id));
});

test("an employee sees but cannot edit or delete a record HR added", async () => {
  as(admin);
  const created = await create(employee.employeeId, {
    kind: "certification",
    title: "First aid",
  });
  assert.equal(created.status, 201, await created.clone().text());
  const { record } = await created.json();
  assert.equal(record.createdByOwner, false);

  as(employee);
  const { getEmployeeProfileRecords } =
    await import("../modules/people/queries.ts");
  const visible = await getEmployeeProfileRecords(employee.employeeId, true);
  assert.equal(
    visible.find((row) => row.id === record.id)?.createdByOwner,
    false,
  );
  const updated = await update(employee.employeeId, {
    recordId: record.id,
    kind: "certification",
    title: "First aid, renewed",
  });
  assert.equal(updated.status, 403);
  assert.equal((await remove(employee.employeeId, record.id)).status, 403);
  assert.equal(recordRow(record.id).title, "First aid");

  as(admin);
  const byHr = await update(employee.employeeId, {
    recordId: record.id,
    kind: "certification",
    title: "First aid, renewed",
  });
  assert.equal(byHr.status, 200, await byHr.clone().text());
  assert.equal((await remove(employee.employeeId, record.id)).status, 200);
});

test("HR can change what an employee created, and it stays theirs", async () => {
  as(employee);
  const { record } = await (
    await create(employee.employeeId, { kind: "education", title: "School" })
  ).json();
  assert.equal(record.createdByOwner, true);
  as(admin);
  const updated = await update(employee.employeeId, {
    recordId: record.id,
    kind: "education",
    title: "School, checked by HR",
  });
  assert.equal(updated.status, 200, await updated.clone().text());
  as(employee);
  assert.equal((await remove(employee.employeeId, record.id)).status, 200);
});

test("the migration marks only records the owner added as their own", async () => {
  const sql = await readFile(
    new URL("migrations/0091_profile_record_created_by_owner.sql", root),
    "utf8",
  );
  const backfill = sql.slice(sql.indexOf("UPDATE employee_profile_records"));
  const audit = (actor, recordKind, title) =>
    db
      .prepare(
        "INSERT INTO audit_events(actor_email,action,entity_type,entity_id,details) VALUES(?,'employee.profile_record_created','employee',?,?)",
      )
      .run(actor, String(employee.employeeId), `${recordKind}: ${title}`);
  db.prepare("DELETE FROM audit_events").run();
  const own = insertRecord(employee.employeeId, "education", "Own");
  audit(employee.email, "education", "Own");
  const byHr = insertRecord(employee.employeeId, "certification", "By HR");
  audit(admin.email, "certification", "By HR");
  const unknown = insertRecord(employee.employeeId, "education", "No audit");
  db.exec(backfill);
  assert.deepEqual(
    [own, byHr, unknown].map((id) => recordRow(id).created_by_owner),
    [1, 0, 0],
  );
});

test("an employee cannot change the other record kinds on their own profile", async () => {
  as(employee);
  for (const body of [
    {
      kind: "emergency_contact",
      title: "Parent",
      subtitle: "Mother",
      notes: "+380000000000",
    },
    { kind: "experience", title: "Previous company" },
    { kind: "dependent", title: "Child" },
  ]) {
    const before = db
      .prepare("SELECT count(*) n FROM employee_profile_records")
      .get().n;
    assert.equal(
      (await create(employee.employeeId, body)).status,
      403,
      body.kind,
    );
    assert.equal(
      db.prepare("SELECT count(*) n FROM employee_profile_records").get().n,
      before,
    );
  }
  const contactId = insertRecord(
    employee.employeeId,
    "emergency_contact",
    "Parent",
    { subtitle: "Mother", notes: "+380000000000" },
  );
  // Claiming a self-service kind does not unlock another kind's row.
  assert.equal(
    (
      await update(employee.employeeId, {
        recordId: contactId,
        kind: "skill",
        title: "Self Service TS",
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await update(employee.employeeId, {
        recordId: contactId,
        kind: "emergency_contact",
        title: "Changed",
        subtitle: "Mother",
        notes: "+380000000000",
      })
    ).status,
    403,
  );
  assert.equal((await remove(employee.employeeId, contactId)).status, 403);
  assert.equal(recordRow(contactId).title, "Parent");
});

test("an employee cannot touch another employee's records", async () => {
  const id = insertRecord(admin.employeeId, "education", "Admin school");
  as(employee);
  assert.equal(
    (await create(admin.employeeId, { kind: "education", title: "X" })).status,
    403,
  );
  assert.equal(
    (
      await update(admin.employeeId, {
        recordId: id,
        kind: "education",
        title: "X",
      })
    ).status,
    403,
  );
  assert.equal((await remove(admin.employeeId, id)).status, 403);
  // Their own id with someone else's record id finds nothing.
  assert.equal((await remove(employee.employeeId, id)).status, 404);
  assert.equal(recordRow(id).title, "Admin school");
});

test("HR still manages every kind on another employee's profile", async () => {
  as(admin);
  const response = await create(employee.employeeId, {
    kind: "emergency_contact",
    title: "Partner",
    subtitle: "Spouse",
    notes: "+380000000001",
  });
  assert.equal(response.status, 201, await response.clone().text());
  const { record } = await response.json();
  assert.equal((await remove(employee.employeeId, record.id)).status, 200);
});

test("an HR profile save keeps the details of kept skills and drops unchecked ones with their file", async () => {
  db.exec(
    "INSERT OR IGNORE INTO reference_values(kind,value,label,sort_order,active) VALUES('technology','self-service-go','Self Service Go',2,1)",
  );
  const techId = (label) =>
    db
      .prepare(
        "SELECT id FROM reference_values WHERE kind='technology' AND label=?",
      )
      .get(label).id;
  db.prepare(
    "DELETE FROM employee_profile_records WHERE employee_id=? AND kind='skill'",
  ).run(employee.employeeId);
  const kept = db
    .prepare(
      "INSERT INTO employee_profile_records(employee_id,kind,title,subtitle,notes,reference_value_id) VALUES(?,'skill','Self Service TS','5 years','Lead',?) RETURNING id",
    )
    .get(employee.employeeId, techId("Self Service TS")).id;
  const dropped = db
    .prepare(
      "INSERT INTO employee_profile_records(employee_id,kind,title,reference_value_id) VALUES(?,'skill','Self Service Go',?) RETURNING id",
    )
    .get(employee.employeeId, techId("Self Service Go")).id;
  const attach = (fileId, recordId) => {
    objects.set(fileId, true);
    db.prepare(
      "INSERT INTO stored_files(id,owner_employee_id,kind,object_key,original_name,content_type,size_bytes,uploaded_by_email,related_entity_type,related_entity_id) VALUES(?,?,'certificate_attachment',?,'c.pdf','application/pdf',1,?,'employee_profile_record',?)",
    ).run(
      fileId,
      employee.employeeId,
      fileId,
      employee.email,
      String(recordId),
    );
  };
  attach("kept-file", kept);
  attach("dropped-file", dropped);

  as(admin);
  const { PATCH: savePeople } =
    await import("../app/api/employees/[id]/route.ts");
  const current = db
    .prepare("SELECT * FROM employees WHERE id=?")
    .get(employee.employeeId);
  const response = await savePeople(
    json("PATCH", {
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
      technologies: ["Self Service TS"],
    }),
    params(employee.employeeId),
  );
  assert.equal(response.status, 200, await response.clone().text());
  const keptRow = recordRow(kept);
  assert.deepEqual(
    [keptRow?.subtitle, keptRow?.notes],
    ["5 years", "Lead"],
    "kept skill keeps its row and details",
  );
  assert.equal(recordRow(dropped), undefined);
  const files = db
    .prepare(
      "SELECT id FROM stored_files WHERE id IN ('kept-file','dropped-file')",
    )
    .all()
    .map((row) => row.id);
  assert.deepEqual(files, ["kept-file"]);
  assert.equal(objects.has("dropped-file"), false);
  assert.equal(
    db
      .prepare(
        "SELECT count(*) n FROM employee_profile_records WHERE employee_id=? AND kind='skill'",
      )
      .get(employee.employeeId).n,
    1,
  );
});

test("a saved attachment is still returned when the profile is read again", async () => {
  as(employee);
  const body = new FormData();
  body.set("kind", "certification");
  body.set("title", "Reload check");
  body.set(
    "file",
    new File(["%PDF-1.4 synthetic"], "reload.pdf", { type: "application/pdf" }),
  );
  const saved = await POST(
    new Request(url, { method: "POST", body }),
    params(employee.employeeId),
  );
  const { record } = await saved.json();
  const { getEmployeeProfileRecords } =
    await import("../modules/people/queries.ts");
  const rows = await getEmployeeProfileRecords(employee.employeeId, true);
  const reloaded = rows.find((row) => row.id === record.id);
  assert.equal(reloaded?.attachmentFileId, record.attachmentFileId);
  assert.equal(reloaded?.attachmentName, "reload.pdf");
});
