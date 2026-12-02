import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { canManageCompanyAssetsAccess } from "../modules/assets/company-assets-access-policy.ts";

const root = new URL("../", import.meta.url);
const source = (path) => readFile(new URL(path, root), "utf8");

async function database() {
  const db = new DatabaseSync(":memory:");
  const files = (await readdir(new URL("migrations/", root)))
    .filter((file) => file.endsWith(".sql"))
    .sort();
  for (const file of files) {
    const transactional = file === "0065_employee_profile_compensation.sql";
    if (transactional) db.exec("BEGIN;");
    db.exec(await source(`migrations/${file}`));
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
      VALUES (7001, 'Demo', 'Person', 'demo@example.test', 'QA', 'Engineering', '2024-01-01', 'active');
  `);
  return db;
}

test("only HR and super administrators manage assets page access", () => {
  assert.equal(canManageCompanyAssetsAccess("super_admin"), true);
  assert.equal(canManageCompanyAssetsAccess("hr_admin"), true);
  assert.equal(canManageCompanyAssetsAccess("manager"), false);
  assert.equal(canManageCompanyAssetsAccess("employee"), false);
});

test("grants and revokes are audited only when they change access", async () => {
  const db = await database();
  const audit =
    "INSERT INTO audit_events (actor_email, action, entity_type, entity_id, details) SELECT ?, ?, 'employee', '7001', 'Demo Person' WHERE changes() > 0";
  const grant = () => {
    db.prepare(
      "INSERT INTO asset_page_access (employee_id, granted_by_email) VALUES (7001, 'hr@example.test') ON CONFLICT(employee_id) DO NOTHING",
    ).run();
    db.prepare(audit).run("hr@example.test", "assets.access_granted");
  };
  const revoke = () => {
    db.prepare("DELETE FROM asset_page_access WHERE employee_id = 7001").run();
    db.prepare(audit).run("hr@example.test", "assets.access_revoked");
  };
  const audits = () =>
    db
      .prepare(
        "SELECT action FROM audit_events WHERE action LIKE 'assets.access_%' ORDER BY id",
      )
      .all()
      .map((row) => row.action);

  grant();
  grant();
  assert.equal(
    db.prepare("SELECT count(*) count FROM asset_page_access").get().count,
    1,
  );
  revoke();
  revoke();
  assert.deepEqual(audits(), [
    "assets.access_granted",
    "assets.access_revoked",
  ]);
  assert.throws(() =>
    db
      .prepare(
        "INSERT INTO asset_page_access (employee_id, granted_by_email) VALUES (9999, 'hr@example.test')",
      )
      .run(),
  );
});

test("a grant is removed together with the employee", async () => {
  const db = await database();
  db.exec("PRAGMA foreign_keys = ON;");
  db.prepare(
    "INSERT INTO asset_page_access (employee_id, granted_by_email) VALUES (7001, 'hr@example.test')",
  ).run();
  db.prepare("DELETE FROM employees WHERE id = 7001").run();
  assert.equal(
    db.prepare("SELECT count(*) count FROM asset_page_access").get().count,
    0,
  );
});

test("/assets shows company assets with access and own assets otherwise", async () => {
  const [page, redirect, query, route, me, shell, mobile, workspace, profile] =
    await Promise.all([
      source("app/assets/page.tsx"),
      source("app/company-assets/page.tsx"),
      source("modules/assets/inventory-assets.ts"),
      source("app/api/assets/access/route.ts"),
      source("app/api/me/route.ts"),
      source("components/AppShell.tsx"),
      source("components/MobileAppMenu.tsx"),
      source("components/assets/CompanyAssetsWorkspace.tsx"),
      source("app/employees/[id]/page.tsx"),
    ]);
  assert.match(redirect, /redirect\("\/assets"\)/);
  // Without access the server returns only the viewer's own assets and no
  // directory; the workspace hides the Company / Mine switch.
  assert.match(page, /heldByViewerOnly: !companyAccess/);
  assert.match(page, /ownAssetsOnly=\{!companyAccess\}/);
  assert.match(query, /AND item\.assigned_employee_id = \?/);
  assert.match(workspace, /!ownAssetsOnly &&/);
  // Grant data and the employee list reach access managers only.
  assert.match(
    page,
    /canManageCompanyAssetsAccess\(user\.role\) && !user\.isPreview/,
  );
  assert.equal(
    route.match(/user\.isPreview \|\| !canManageCompanyAssetsAccess/g)?.length,
    2,
  );
  assert.match(route, /hasRecentAuthentication\(user\)/);
  assert.match(route, /current employees only/);
  assert.match(me, /viewAssets/);
  // The menu item is for company assets; own assets open from the profile.
  for (const nav of [shell, mobile])
    assert.match(
      nav,
      /item\.href === "\/assets" && !session\?\.access\.viewAssets/,
    );
  assert.match(
    profile,
    /showManageLink=\{isSelf \|\| viewerHasCompanyAssets\}/,
  );
  assert.match(workspace, /AssetAccessDialog/);
});
