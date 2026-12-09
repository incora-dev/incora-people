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
});
