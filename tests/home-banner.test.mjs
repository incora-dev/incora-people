// The real banner route and file rule run against the migrations and demo seed.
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
  const wrap = /^006[58]_employee_profile_compensation\.sql$/.test(file);
  db.exec(wrap ? `BEGIN;${sql};COMMIT;` : sql);
}
db.exec(await readFile(new URL("db/demo-seed.sql", root), "utf8"));
// The seed has no HR Admin; promote the last active employee.
db.exec(`UPDATE users SET role='hr_admin' WHERE id=(
  SELECT u.id FROM users u JOIN employees e ON e.id=u.employee_id
  WHERE u.role='employee' AND u.enabled=1 AND e.status='active'
  ORDER BY u.id DESC LIMIT 1)`);

const objects = new Map();
const account = (role) =>
  db
    .prepare(
      "SELECT u.email, u.role, u.employee_id employeeId FROM users u JOIN employees e ON e.id=u.employee_id WHERE u.role=? AND u.enabled=1 AND e.status='active' ORDER BY u.id LIMIT 1",
    )
    .get(role);
Object.assign(env, {
  DB: d1From(db),
  APP_MODE: "demo",
  FILES: {
    put: async (key) => void objects.set(key, true),
    delete: async (key) => void objects.delete(key),
  },
});
const as = (role) => (env.DEMO_USER_EMAIL = account(role).email);

const { POST, DELETE } = await import("../app/api/admin/home/banner/route.ts");
const { shownHomeBanner } = await import("../modules/dashboard/banner.ts");
const { getAuthorizedStoredFile } =
  await import("../modules/files/authorization.ts");

const banners = () =>
  db.prepare("SELECT id FROM stored_files WHERE kind='home_banner'").all();
const upload = () => {
  const body = new FormData();
  body.set("image", new File(["png"], "banner.png", { type: "image/png" }));
  return POST(
    new Request("http://localhost/api/admin/home/banner", {
      method: "POST",
      body,
    }),
  );
};

test("only Super Admin and HR Admin change the banner; everyone sees it", async () => {
  for (const role of ["employee", "manager"]) {
    as(role);
    assert.equal((await upload()).status, 403);
    assert.equal((await DELETE()).status, 403);
  }
  assert.equal(banners().length, 0);

  as("hr_admin");
  assert.equal((await upload()).status, 200);
  as("super_admin");
  assert.equal((await upload()).status, 200);
  // Replacing keeps exactly one banner and its stored object.
  const [banner] = banners();
  assert.equal(banners().length, 1);
  assert.equal(objects.size, 1);

  const employee = account("employee");
  assert.ok(await getAuthorizedStoredFile(banner.id, employee));

  assert.equal((await DELETE()).status, 200);
  assert.equal(banners().length, 0);
  assert.equal(objects.size, 0);
});

test("the banner file kind migration keeps every stored file", async () => {
  const before = new DatabaseSync(":memory:");
  const files = (await readdir(new URL("migrations/", root)))
    .filter((name) => name.endsWith(".sql"))
    .sort();
  for (const file of files) {
    if (file === "0085_home_banner_file_kind.sql") {
      // Fixture employee skips the org-structure triggers.
      for (const { name } of before
        .prepare(
          "SELECT name FROM sqlite_master WHERE type='trigger' AND tbl_name='employees'",
        )
        .all())
        before.exec(`DROP TRIGGER "${name}"`);
      before.exec(`INSERT INTO employees (id, first_name, last_name, email, job_title, department, start_date, status)
        VALUES (9001, 'Demo', 'Owner', 'owner@example.test', 'QA', 'Engineering', '2024-01-01', 'active');
        INSERT INTO stored_files (id, kind, category, owner_employee_id, object_key, original_name, content_type, size_bytes, uploaded_by_email, scan_status)
        VALUES ('file-1', 'profile_photo', 'profile', 9001, 'k/1', 'a.png', 'image/png', 10, 'owner@example.test', 'clean');`);
    }
    const sql = await readFile(new URL(`migrations/${file}`, root), "utf8");
    const wrap = /^006[58]_employee_profile_compensation\.sql$/.test(file);
    before.exec(wrap ? `BEGIN;${sql};COMMIT;` : sql);
  }
  assert.deepEqual(
    {
      ...before.prepare("SELECT id, kind, scan_status FROM stored_files").get(),
    },
    { id: "file-1", kind: "profile_photo", scan_status: "clean" },
  );
  assert.equal(
    before
      .prepare(
        "SELECT count(*) n FROM sqlite_master WHERE type='index' AND tbl_name='stored_files' AND name LIKE 'stored_files_%'",
      )
      .get().n,
    4,
  );
});

test("with file scanning on, a banner waiting for its scan is not shown", () => {
  const files = [
    { id: "new", scanStatus: "unscanned" },
    { id: "old", scanStatus: "clean" },
  ];
  assert.equal(shownHomeBanner(files)?.id, "new");
  Object.assign(env, { APP_MODE: "protected", FILES_REQUIRE_SCAN: "true" });
  try {
    assert.equal(shownHomeBanner(files)?.id, "old");
    assert.equal(shownHomeBanner([{ id: "bad", scanStatus: "failed" }]), null);
  } finally {
    Object.assign(env, { APP_MODE: "demo", FILES_REQUIRE_SCAN: undefined });
  }
});
