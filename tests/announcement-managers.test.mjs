import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

const root = new URL("../", import.meta.url);
const source = (path) => readFile(new URL(path, root), "utf8");

// Fixture employees skip the org-structure checks.
function dropEmployeeTriggers(db) {
  for (const { name } of db
    .prepare(
      "SELECT name FROM sqlite_master WHERE type = 'trigger' AND tbl_name = 'employees'",
    )
    .all())
    db.exec(`DROP TRIGGER "${name}"`);
}

async function database(beforeMigration = {}) {
  const db = new DatabaseSync(":memory:");
  const files = (await readdir(new URL("migrations/", root)))
    .filter((file) => file.endsWith(".sql"))
    .sort();
  for (const file of files) {
    beforeMigration[file]?.(db);
    const transactional = file === "0065_employee_profile_compensation.sql";
    if (transactional) db.exec("BEGIN;");
    db.exec(await source(`migrations/${file}`));
    if (transactional) db.exec("COMMIT;");
  }
  dropEmployeeTriggers(db);
  db.exec(`
    INSERT INTO employees (id, first_name, last_name, email, job_title, department, start_date, status)
      VALUES (7001, 'Demo', 'Person', 'demo@example.test', 'QA', 'Engineering', '2024-01-01', 'active');
  `);
  return db;
}

test("announcement manager grants are unique and leave with the employee", async () => {
  const db = await database();
  db.exec("PRAGMA foreign_keys = ON;");
  const grant = db.prepare(
    "INSERT INTO announcement_managers (employee_id, granted_by_email) VALUES (7001, 'hr@example.test') ON CONFLICT(employee_id) DO NOTHING",
  );
  grant.run();
  grant.run();
  const count = () =>
    db.prepare("SELECT count(*) count FROM announcement_managers").get().count;
  assert.equal(count(), 1);
  assert.throws(() =>
    db
      .prepare(
        "INSERT INTO announcement_managers (employee_id, granted_by_email) VALUES (9999, 'hr@example.test')",
      )
      .run(),
  );
  db.prepare("DELETE FROM employees WHERE id = 7001").run();
  assert.equal(count(), 0);
});

// Mirrors canEditAnnouncement for a granted (not HR / super admin) editor.
const canEditOwn = (db, employeeId, announcementId) =>
  Boolean(
    db
      .prepare(
        `SELECT a.id FROM announcements a
         JOIN announcement_managers m ON m.employee_id = a.created_by_employee_id
         JOIN employees e ON e.id = m.employee_id
         WHERE a.id = ? AND a.created_by_employee_id = ? AND e.status <> 'inactive'`,
      )
      .get(announcementId, employeeId),
  );

test("granted editors change only their own announcements, by author id", async () => {
  const db = await database({
    // An announcement created before authors were stored by id.
    "0083_announcement_author.sql": (db) => {
      dropEmployeeTriggers(db);
      db.exec(`
        INSERT INTO employees (id, first_name, last_name, email, job_title, department, start_date, status)
          VALUES (7002, 'Old', 'Author', 'old@example.test', 'QA', 'Engineering', '2024-01-01', 'active');
        INSERT INTO users (email, role, employee_id) VALUES ('Old@Example.test', 'employee', 7002);
        INSERT INTO announcements (id, title, body, published_at, created_by_email)
          VALUES (9001, 'Old', 'Body', '2026-01-01', 'old@example.test');
      `);
    },
  });
  // Existing rows take their author from the account, case-insensitively.
  assert.equal(
    db
      .prepare(
        "SELECT created_by_employee_id id FROM announcements WHERE id = 9001",
      )
      .get().id,
    7002,
  );
  db.exec(`
    INSERT INTO announcement_managers (employee_id, granted_by_email) VALUES (7001, 'hr@example.test');
    INSERT INTO announcements (id, title, body, published_at, created_by_email, created_by_employee_id)
      VALUES (9002, 'Own', 'Body', '2026-01-01', 'demo@example.test', 7001);
  `);
  assert.equal(canEditOwn(db, 7001, 9002), true);
  assert.equal(canEditOwn(db, 7001, 9001), false);
  // Another employee's announcement stays closed even if they get a grant.
  db.exec(
    "INSERT INTO announcement_managers (employee_id, granted_by_email) VALUES (7002, 'hr@example.test')",
  );
  assert.equal(canEditOwn(db, 7002, 9002), false);
  // Deactivation suspends the grant without deleting it.
  db.exec("UPDATE employees SET status = 'inactive' WHERE id = 7001");
  assert.equal(canEditOwn(db, 7001, 9002), false);
});

test("announcement routes accept a grant; events and links do not", async () => {
  const routes = [
    "app/api/admin/home/announcements/route.ts",
    "app/api/admin/home/announcements/[id]/route.ts",
    "app/api/admin/home/announcements/[id]/image/route.ts",
    "app/api/admin/home/announcements/[id]/poll/route.ts",
    "app/api/admin/home/announcements/[id]/poll-option-image/route.ts",
    "app/api/admin/home/announcements/[id]/deliveries/route.ts",
  ];
  for (const path of routes) {
    const route = await source(path);
    assert.doesNotMatch(route, /manageSettings/, path);
    // A grant creates announcements but changes only its holder's own.
    assert.match(
      route,
      path.includes("[id]")
        ? /canEditAnnouncement\(user, access, /
        : /canManageAnnouncements\(user, /,
      path,
    );
  }
  const mobile = await source("app/api/v1/announcements/route.ts");
  assert.match(mobile, /canManageAnnouncements\(client\.user, access\)/);
  assert.doesNotMatch(mobile, /manageSettings/);
  // Hidden announcement images and image deletion follow the own-only rule.
  for (const path of [
    "modules/files/authorization.ts",
    "app/api/files/[id]/route.ts",
  ]) {
    const route = await source(path);
    assert.match(route, /canEditAnnouncement\(/, path);
    assert.doesNotMatch(route, /manageSettings/, path);
  }
  // Deleting an announcement image does not need people administration.
  assert.match(
    await source("app/api/files/[id]/route.ts"),
    /if \(!announcementFile && !access\.managePeople\)/,
  );
  // Grants of deactivated employees do not count.
  assert.match(
    await source("modules/announcements/managers.ts"),
    /ne\(employees\.status, "inactive"\)/,
  );
  for (const path of [
    "app/api/admin/home/events/route.ts",
    "app/api/admin/home/links/route.ts",
  ])
    assert.match(await source(path), /manageSettings/, path);

  // Only HR and super admins read or change the grant list.
  const grants = await source("app/api/admin/announcement-managers/route.ts");
  assert.equal(
    grants.match(/if \(!canGrantAnnouncementManagers\(user\.role\)\)/g)?.length,
    2,
  );
  assert.match(grants, /current employees only/);

  // A grant alone never receives event or link admin data on the home page,
  // and its editor lists only the holder's own announcements.
  const home = await source("app/page.tsx");
  assert.match(
    home,
    /const adminData = access\.manageSettings \? homeContent : null;/,
  );
  assert.match(home, /getHomeContentAdminData\(access\.manageSettings\)/);
  assert.match(
    home,
    /editsAll \|\| announcement\.createdByEmployeeId === user\.employeeId/,
  );
});
