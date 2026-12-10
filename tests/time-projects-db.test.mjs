// Project domain code run against the real migrations through a D1 shim.
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { env } from "./support/cloudflare-workers.mjs";
import { d1From } from "./support/d1.mjs";

const root = new URL("../", import.meta.url);

async function migratedDatabase() {
  const files = (await readdir(new URL("migrations/", root)))
    .filter((file) => file.endsWith(".sql"))
    .sort();
  const db = new DatabaseSync(":memory:");
  for (const file of files) {
    const sql = await readFile(new URL(`migrations/${file}`, root), "utf8");
    // Same as databaseFromHistory: these two need an explicit transaction.
    const wrap =
      file === "0065_employee_profile_compensation.sql" ||
      file === "0068_employee_profile_compensation.sql";
    db.exec(wrap ? `BEGIN;${sql};COMMIT;` : sql);
  }
  return db;
}

const db = await migratedDatabase();
env.DB = d1From(db);
const projects = await import("../modules/time/projects.ts");
const user = { email: "pm@example.test", previewActorEmail: null };
const [a, b, c] = db
  .prepare("SELECT id FROM employees ORDER BY id LIMIT 3")
  .all()
  .map((row) => row.id);

function newProject(code, startDate = "2026-12-01", endDate = "2026-12-31") {
  return Number(
    db
      .prepare(
        "INSERT INTO time_projects(name,code,start_date,end_date) VALUES(?,?,?,?)",
      )
      .run(`Synthetic ${code}`, code, startDate, endDate).lastInsertRowid,
  );
}

function team(projectId) {
  return db
    .prepare(
      "SELECT employee_id id, active FROM time_project_members WHERE project_id=? ORDER BY employee_id",
    )
    .all(projectId)
    .map((row) => ({ id: row.id, active: row.active }));
}

test("team changes are deltas and keep members who have left", async () => {
  const id = newProject("T1");
  for (const employeeId of [a, c])
    db.prepare(
      "INSERT INTO time_project_members(project_id,employee_id) VALUES(?,?)",
    ).run(id, employeeId);
  db.prepare("UPDATE employees SET status='inactive' WHERE id=?").run(c);
  try {
    await projects.updateTimeProject(user, id, { addMemberIds: [b] });
    assert.deepEqual(
      team(id).map((member) => member.id),
      [a, b, c],
      "adding someone keeps the departed member",
    );

    await projects.updateTimeProject(user, id, {
      memberStatus: { employeeId: a, active: false },
    });
    await projects.updateTimeProject(user, id, { removeMemberIds: [b] });
    assert.deepEqual(team(id), [
      { id: a, active: 0 },
      { id: c, active: 1 },
    ]);

    // Status of a member added in the same request.
    await projects.updateTimeProject(user, id, {
      addMemberIds: [b],
      memberStatus: { employeeId: b, active: false },
    });
    assert.deepEqual(team(id)[1], { id: b, active: 0 });

    await assert.rejects(
      projects.updateTimeProject(user, id, {
        memberStatus: { employeeId: 999999, active: true },
      }),
      /not assigned/,
    );
    await projects.updateTimeProject(user, id, { removeMemberIds: [c] });
    await assert.rejects(
      projects.updateTimeProject(user, id, { addMemberIds: [c] }),
      /Only current employees/,
    );
  } finally {
    db.prepare("UPDATE employees SET status='active' WHERE id=?").run(c);
  }
});

test("time is accepted only on active assignments within project dates", async () => {
  const id = newProject("T2");
  db.prepare(
    "INSERT INTO time_project_members(project_id,employee_id) VALUES(?,?)",
  ).run(id, a);
  const allowed = (at) => projects.isAssignedActiveProject(a, id, at);
  assert.equal(await allowed("2026-12-10T10:00:00Z"), true);
  assert.equal(await allowed("2026-11-30T10:00:00Z"), false);
  assert.equal(await allowed("2027-01-01T10:00:00Z"), false);
  // 23:30 UTC on Nov 30 is already Dec 1 in Kyiv, the default time zone.
  assert.equal(await allowed("2026-11-30T23:30:00Z"), true);
  assert.equal(await projects.isAssignedActiveProject(b, id), false);

  db.prepare(
    "UPDATE time_project_members SET active=0 WHERE project_id=? AND employee_id=?",
  ).run(id, a);
  assert.equal(await allowed("2026-12-10T10:00:00Z"), false);
  assert.deepEqual(await projects.getAssignedActiveProjects(a), []);
});

test("project detail totals and daily hours subtract breaks", async () => {
  const id = newProject("T3");
  db.prepare(
    "INSERT INTO time_project_members(project_id,employee_id) VALUES(?,?)",
  ).run(id, b);
  const entry = (clockIn, clockOut) =>
    Number(
      db
        .prepare(
          "INSERT INTO time_entries(employee_id,clock_in,clock_out,project_id) VALUES(?,?,?,?)",
        )
        .run(b, clockIn, clockOut, id).lastInsertRowid,
    );
  const first = entry("2026-12-02T09:00:00.000Z", "2026-12-02T17:00:00.000Z");
  db.prepare(
    "INSERT INTO break_entries(time_entry_id,started_at,ended_at) VALUES(?,?,?)",
  ).run(first, "2026-12-02T12:00:00.000Z", "2026-12-02T12:30:00.000Z");
  entry("2026-12-03T10:00:00.000Z", "2026-12-03T12:00:00.000Z");
  entry("2026-11-28T10:00:00.000Z", "2026-11-28T11:00:00.000Z");

  const detail = await projects.getTimeProjectDetail(id, "2026-12");
  const member = detail.members.find((row) => row.employeeId === b);
  assert.equal(member.workedMinutes, 450 + 120);
  assert.equal(member.breakMinutes, 30);
  assert.deepEqual(
    [...detail.daily].sort((x, y) => x.day.localeCompare(y.day)),
    [
      { day: "2026-12-02", minutes: 450 },
      { day: "2026-12-03", minutes: 120 },
    ],
  );

  // The timesheet names the project even after the employee leaves it.
  await projects.updateTimeProject(user, id, { removeMemberIds: [b] });
  const { getTimeOverview } = await import("../modules/time/queries.ts");
  const { getDateContext } = await import("../modules/shared/date.ts");
  const december = getDateContext(new Date("2026-12-10T10:00:00Z"));
  assert.equal(
    (await getTimeOverview(b, december)).projectNames[id],
    "Synthetic T3",
  );

  // A break before the month still counts for an entry that enters it.
  const overnight = entry(
    "2026-11-30T18:00:00.000Z",
    "2026-12-01T02:00:00.000Z",
  );
  db.prepare(
    "INSERT INTO break_entries(time_entry_id,started_at,ended_at) VALUES(?,?,?)",
  ).run(overnight, "2026-11-30T20:00:00.000Z", "2026-11-30T20:30:00.000Z");
  const { breakHistory } = await getTimeOverview(b, december);
  assert.ok(breakHistory.some((item) => item.timeEntryId === overnight));
});

test("employees delete only their own finished, unlocked entries", async () => {
  const { deleteOwnTimeEntry } = await import("../modules/time/entries.ts");
  const owner = { ...user, employeeId: a };
  const entry = (clockIn, clockOut) =>
    Number(
      db
        .prepare(
          "INSERT INTO time_entries(employee_id,clock_in,clock_out) VALUES(?,?,?)",
        )
        .run(a, clockIn, clockOut).lastInsertRowid,
    );
  const exists = (id) =>
    Boolean(db.prepare("SELECT 1 FROM time_entries WHERE id=?").get(id));
  const id = entry("2031-03-03T09:00:00.000Z", "2031-03-03T17:00:00.000Z");
  db.prepare(
    "INSERT INTO break_entries(time_entry_id,started_at,ended_at) VALUES(?,?,?)",
  ).run(id, "2031-03-03T12:00:00.000Z", "2031-03-03T12:30:00.000Z");
  const correction = Number(
    db
      .prepare(
        "INSERT INTO time_corrections(employee_id,time_entry_id,requested_clock_in,requested_clock_out,reason) VALUES(?,?,?,?,?)",
      )
      .run(
        a,
        id,
        "2031-03-03T08:00:00.000Z",
        "2031-03-03T17:00:00.000Z",
        "Synthetic",
      ).lastInsertRowid,
  );

  assert.equal(
    await deleteOwnTimeEntry({ ...user, employeeId: b }, id),
    "not_found",
  );
  assert.equal(await deleteOwnTimeEntry(owner, id), "pending_correction");
  db.prepare("UPDATE time_corrections SET status='rejected' WHERE id=?").run(
    correction,
  );
  db.prepare(
    "INSERT INTO timesheet_periods(employee_id,month,status) VALUES(?,'2031-03','locked')",
  ).run(a);
  assert.equal(await deleteOwnTimeEntry(owner, id), "locked");
  assert.equal(exists(id), true);

  db.prepare(
    "UPDATE timesheet_periods SET status='open' WHERE employee_id=? AND month='2031-03'",
  ).run(a);
  // The month gets locked between the checks and the batch.
  const { batch } = env.DB;
  env.DB.batch = (statements) => {
    db.prepare(
      "UPDATE timesheet_periods SET status='locking' WHERE employee_id=? AND month='2031-03'",
    ).run(a);
    return batch(statements);
  };
  try {
    assert.equal(await deleteOwnTimeEntry(owner, id), "conflict");
  } finally {
    env.DB.batch = batch;
  }
  assert.equal(exists(id), true);
  assert.equal(
    db
      .prepare("SELECT COUNT(*) n FROM break_entries WHERE time_entry_id=?")
      .get(id).n,
    1,
  );
  assert.equal(
    db
      .prepare("SELECT time_entry_id id FROM time_corrections WHERE id=?")
      .get(correction).id,
    id,
  );
  db.prepare(
    "UPDATE timesheet_periods SET status='open' WHERE employee_id=? AND month='2031-03'",
  ).run(a);

  assert.equal(await deleteOwnTimeEntry(owner, id), "deleted");
  assert.equal(exists(id), false);
  assert.equal(
    db
      .prepare("SELECT COUNT(*) n FROM break_entries WHERE time_entry_id=?")
      .get(id).n,
    0,
  );
  assert.equal(
    db
      .prepare("SELECT time_entry_id id FROM time_corrections WHERE id=?")
      .get(correction).id,
    null,
  );
  assert.equal(
    db
      .prepare(
        "SELECT COUNT(*) n FROM audit_events WHERE action='time.entry_deleted' AND entity_id=?",
      )
      .get(String(id)).n,
    1,
  );

  db.prepare(
    "DELETE FROM time_entries WHERE employee_id=? AND clock_out IS NULL",
  ).run(a);
  const running = entry("2031-03-04T09:00:00.000Z", null);
  assert.equal(await deleteOwnTimeEntry(owner, running), "running");
});
