// The real GET route runs against the migrations and demo seed.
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
Object.assign(env, { DB: d1From(db), APP_MODE: "demo" });

const emailOf = (role) =>
  db
    .prepare(
      "SELECT u.email FROM users u JOIN employees e ON e.id=u.employee_id WHERE u.role=? AND u.enabled=1 AND e.status='active' ORDER BY u.id LIMIT 1",
    )
    .get(role).email;

const { GET, POST } = await import("../app/api/inventory/route.ts");
async function get(role) {
  env.DEMO_USER_EMAIL = emailOf(role);
  return GET(
    new Request(
      "http://localhost/api/inventory?historyType=category&historyId=1",
    ),
  );
}

test("without the grant only Super Admin and HR Admin can read office inventory", async () => {
  for (const role of ["manager", "employee"])
    assert.equal((await get(role)).status, 403, role);
  assert.equal((await get("super_admin")).status, 200);
  // The demo seed has no HR Admin; promote an employee for this check.
  db.prepare("UPDATE users SET role='hr_admin' WHERE email=?").run(
    emailOf("employee"),
  );
  assert.equal((await get("hr_admin")).status, 200);
});

test("any role with the inventory grant can read and change inventory", async () => {
  db.prepare(
    "UPDATE access_policies SET manage_inventory=1 WHERE role='manager'",
  ).run();
  try {
    assert.equal((await get("manager")).status, 200);
    env.DEMO_USER_EMAIL = emailOf("manager");
    const response = await POST(
      new Request("http://localhost/api/inventory", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "category.save",
          name: "Synthetic grant category",
          description: "",
        }),
      }),
    );
    assert.equal(response.status, 200, await response.clone().text());
    assert.equal((await get("employee")).status, 403);
  } finally {
    db.prepare(
      "UPDATE access_policies SET manage_inventory=0 WHERE role='manager'",
    ).run();
  }
});
