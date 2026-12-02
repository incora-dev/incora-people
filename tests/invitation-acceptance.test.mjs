import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import {
  buildEmployeeInvitationPayload,
  checkInvitationLink,
  getInvitationState,
  INVITATION_TOKEN_PLACEHOLDER,
  INVITATION_VALIDITY_DAYS,
  invitationEmailKind,
  invitationExpiresAt,
  isLegacyInvitationPayload,
  withInvitationToken,
} from "../modules/invitations/domain.ts";
import {
  createInvitationToken,
  readInvitationToken,
} from "../modules/invitations/token.ts";
import {
  inspectInvitationLink,
  isAwaitingInvitationAcceptance,
  redeemInvitation,
} from "../modules/invitations/acceptance.ts";
import { isAccessActivated } from "../modules/people/identity-policy.ts";
import { employeeInvitationStateSql } from "../modules/invitations/state-sql.ts";

const root = new URL("../", import.meta.url);
const source = (path) => readFile(new URL(path, root), "utf8");
const SECRET = "synthetic-test-auth-secret";
const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date("2026-12-10T12:00:00.000Z");
const ago = (days) => new Date(NOW.getTime() - days * DAY).toISOString();

const ATTEMPT_OLD = "11111111-1111-4111-8111-111111111111";
const ATTEMPT_NEW = "22222222-2222-4222-8222-222222222222";
const ATTEMPT_EXPIRED = "33333333-3333-4333-8333-333333333333";

test("invitation validity is a single three-day constant", () => {
  assert.equal(INVITATION_VALIDITY_DAYS, 3);
  assert.equal(
    invitationExpiresAt("2026-12-01T10:00:00.000Z"),
    "2026-12-04T10:00:00.000Z",
  );
});

test("invitation tokens are signed, opaque and bound to one attempt", async () => {
  const token = await createInvitationToken(ATTEMPT_NEW, SECRET);
  assert.match(token, /^[0-9a-f-]{36}\.[A-Za-z0-9_-]{43}$/);
  assert.equal(await readInvitationToken(token, SECRET), ATTEMPT_NEW);
  assert.equal(await readInvitationToken(token, "another-secret"), null);
  const [id, signature] = token.split(".");
  const flipped = signature[0] === "A" ? "B" : "A";
  assert.equal(
    await readInvitationToken(`${id}.${flipped}${signature.slice(1)}`, SECRET),
    null,
  );
  assert.equal(
    await readInvitationToken(`${ATTEMPT_OLD}.${signature}`, SECRET),
    null,
  );
  for (const garbage of [null, "", "abc", `${token}.x`, "x".repeat(200)]) {
    assert.equal(await readInvitationToken(garbage, SECRET), null);
  }
  await assert.rejects(createInvitationToken("not-a-uuid", SECRET));
});

test("invitation state keeps sent, pending, expired and accepted apart", () => {
  const sent = (days, redeemedAt = null) => ({ sentAt: ago(days), redeemedAt });
  const state = (latestSent, accessActivated = false) =>
    getInvitationState({ latestSent, accessActivated, now: NOW });
  assert.equal(state(null), "not_sent");
  // Signing in through other links never counts as an invitation.
  assert.equal(state(null, false), "not_sent");
  assert.equal(state(sent(1)), "pending");
  assert.equal(state(sent(8)), "expired");
  assert.equal(state(sent(8, ago(7.5))), "accepted");
  assert.equal(state(null, true), "accepted");
  // Sent before links carried a token: it can never be accepted.
  assert.equal(state({ ...sent(1), legacy: true }), "expired");
  assert.equal(invitationEmailKind("pending"), "reminder");
  assert.equal(invitationEmailKind("expired"), "invitation");
  assert.equal(invitationEmailKind("not_sent"), "invitation");
});

test("only the newest unexpired sent link for the account is redeemable", () => {
  const attempt = (overrides = {}) => ({
    id: ATTEMPT_NEW,
    status: "sent",
    acceptedAt: ago(1),
    redeemedAt: null,
    accountUserId: 5,
    ...overrides,
  });
  const check = (value, newest = ATTEMPT_NEW) =>
    checkInvitationLink({
      attempt: value,
      newestSentAttemptId: newest,
      now: NOW,
    });
  assert.equal(check(attempt()), "valid");
  assert.equal(check(null), "invalid");
  assert.equal(check(attempt({ status: "failed" })), "invalid");
  assert.equal(check(attempt({ accountUserId: null })), "invalid");
  assert.equal(check(attempt({ redeemedAt: ago(0.5) })), "redeemed");
  assert.equal(check(attempt(), ATTEMPT_OLD), "superseded");
  assert.equal(check(attempt({ acceptedAt: ago(7) })), "expired");
});

test("reminder email changes only the subject and first paragraph", () => {
  const base = {
    from: "people@incora.example.com",
    firstName: "Synthetic",
    email: "synthetic@example.test",
    publicOrigin: "https://people.incora.example.com",
  };
  for (const locale of ["uk", "en"]) {
    const invitation = buildEmployeeInvitationPayload({ ...base, locale });
    const reminder = buildEmployeeInvitationPayload({
      ...base,
      locale,
      kind: "reminder",
    });
    assert.equal(
      reminder.subject,
      locale === "uk"
        ? "Нагадування: запрошення до INCORA People"
        : "Reminder: you're invited to INCORA People",
    );
    const reminderLines = reminder.text.split("\n");
    const invitationLines = invitation.text.split("\n");
    const changed = reminderLines.filter(
      (line, index) => line !== invitationLines[index],
    );
    assert.equal(changed.length, 1);
    assert.match(
      changed[0],
      locale === "uk"
        ? /^Нагадуємо, що тебе запрошено до INCORA People — внутрішньої HR-системи INCORA\. Ти ще не прийняв запрошення\.$/
        : /^This is a reminder that you’ve been invited/,
    );
  }
});

test("stored payloads keep a placeholder and delivery inserts the signed link", async () => {
  const payload = buildEmployeeInvitationPayload({
    from: "people@incora.example.com",
    firstName: "Synthetic",
    email: "synthetic@example.test",
    locale: "uk",
    publicOrigin: "https://people.incora.example.com",
  });
  assert.ok(payload.html.includes(INVITATION_TOKEN_PLACEHOLDER));
  const token = await createInvitationToken(ATTEMPT_NEW, SECRET);
  const delivered = withInvitationToken(payload, token);
  assert.ok(!delivered.html.includes(INVITATION_TOKEN_PLACEHOLDER));
  assert.ok(!delivered.text.includes(INVITATION_TOKEN_PLACEHOLDER));
  const link = new URL(
    delivered.html
      .match(/<a\b[^>]*\bhref="([^"]+)"/)[1]
      .replaceAll("&amp;", "&"),
  );
  assert.equal(link.pathname, "/api/auth/google");
  assert.equal(link.searchParams.get("invitation"), token);
  assert.equal(link.searchParams.get("returnTo"), "/");
});

test("Super Admin and protected accounts never need an invitation", () => {
  const account = (overrides) => ({
    role: "employee",
    accessActivatedAt: null,
    protectedAdminId: null,
    ...overrides,
  });
  assert.equal(isAccessActivated(account({})), false);
  assert.equal(isAccessActivated(account({ role: "hr_admin" })), false);
  assert.equal(isAccessActivated(account({ role: "super_admin" })), true);
  assert.equal(isAccessActivated(account({ protectedAdminId: 3 })), true);
  assert.equal(isAccessActivated(account({ accessActivatedAt: ago(1) })), true);
});

async function migratedDatabase({ beforeAcceptance = false } = {}) {
  const db = new DatabaseSync(":memory:");
  const files = (await readdir(new URL("migrations/", root)))
    .filter((file) => file.endsWith(".sql"))
    .sort();
  for (const file of files) {
    if (beforeAcceptance && file >= "0077") continue;
    const transactional = file === "0065_employee_profile_compensation.sql";
    if (transactional) db.exec("BEGIN;");
    db.exec(await source(`migrations/${file}`));
    if (transactional) db.exec("COMMIT;");
  }
  for (const { name } of db
    .prepare(
      "SELECT name FROM sqlite_master WHERE type = 'trigger' AND tbl_name = 'employees'",
    )
    .all()) {
    db.exec(`DROP TRIGGER "${name}"`);
  }
  return db;
}

function addPerson(db, { id, email, role = "employee" }) {
  db.prepare(
    `INSERT INTO employees (id, first_name, last_name, email, job_title, department, start_date, status)
     VALUES (?, 'Synthetic', 'Person', ?, 'QA', 'Engineering', '2024-01-01', 'active')`,
  ).run(id, email);
  db.prepare(
    "INSERT INTO users (id, email, role, employee_id) VALUES (?, ?, ?, ?)",
  ).run(id, email, role, id);
}

function addSentAttempt(
  db,
  {
    id,
    userId,
    email,
    sentAt,
    payload = `{"html":"${INVITATION_TOKEN_PLACEHOLDER}"}`,
  },
) {
  db.prepare(
    `INSERT INTO employee_invitation_attempts (
       id, employee_id, account_user_id, target_email, status, payload_json,
       requested_at, updated_at, accepted_at, actor_email
     ) VALUES (?, ?, ?, ?, 'sent', ?, ?, ?, ?, 'synthetic-hr@example.test')`,
  ).run(id, userId, userId, email, payload, sentAt, sentAt, sentAt);
}

function asD1(db) {
  return {
    prepare(sql) {
      let values = [];
      const statement = {
        bind(...next) {
          values = next;
          return statement;
        },
        first() {
          return db.prepare(sql).get(...values) ?? null;
        },
        run() {
          const result = db.prepare(sql).run(...values);
          return { meta: { changes: Number(result.changes) } };
        },
      };
      return statement;
    },
    async batch(statements) {
      db.exec("BEGIN;");
      try {
        const results = statements.map((statement) => statement.run());
        db.exec("COMMIT;");
        return results;
      } catch (error) {
        db.exec("ROLLBACK;");
        throw error;
      }
    },
  };
}

test("migration activates only HR and Super Admin accounts", async () => {
  const db = await migratedDatabase({ beforeAcceptance: true });
  try {
    addPerson(db, { id: 9101, email: "hr@example.test", role: "hr_admin" });
    addPerson(db, {
      id: 9102,
      email: "boss@example.test",
      role: "super_admin",
    });
    addPerson(db, { id: 9103, email: "lead@example.test", role: "manager" });
    addPerson(db, { id: 9104, email: "dev@example.test" });
    db.exec(await source("migrations/0077_invitation_acceptance.sql"));
    const activated = db
      .prepare(
        "SELECT id FROM users WHERE id >= 9101 AND access_activated_at IS NOT NULL ORDER BY id",
      )
      .all()
      .map((row) => row.id);
    assert.deepEqual(activated, [9101, 9102]);
    // Same ISO format the application writes.
    for (const { value } of db
      .prepare(
        "SELECT access_activated_at AS value FROM users WHERE id IN (9101, 9102)",
      )
      .all()) {
      assert.match(value, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    }
  } finally {
    db.close();
  }
});

test("accepting the newest link activates the account once and is audited", async () => {
  const db = await migratedDatabase();
  try {
    const email = "dev@example.test";
    addPerson(db, { id: 9201, email });
    addSentAttempt(db, {
      id: ATTEMPT_OLD,
      userId: 9201,
      email,
      sentAt: ago(3),
    });
    addSentAttempt(db, {
      id: ATTEMPT_NEW,
      userId: 9201,
      email,
      sentAt: ago(1),
    });
    const d1 = asD1(db);
    assert.equal(await isAwaitingInvitationAcceptance(d1, email), true);

    const oldToken = await createInvitationToken(ATTEMPT_OLD, SECRET);
    const newToken = await createInvitationToken(ATTEMPT_NEW, SECRET);
    const redeem = (token, overrides = {}) =>
      redeemInvitation(d1, {
        token,
        email,
        providerSubject: "google-subject-1",
        secret: SECRET,
        now: NOW,
        ...overrides,
      });

    assert.deepEqual(await redeem(oldToken), { outcome: "superseded" });
    assert.deepEqual(
      await redeem(newToken, { email: "intruder@example.test" }),
      {
        outcome: "mismatch",
      },
    );
    assert.deepEqual(await redeem(newToken, { secret: "wrong" }), {
      outcome: "invalid",
    });
    db.prepare(
      "UPDATE users SET provider_subject = 'other-subject' WHERE id = 9201",
    ).run();
    assert.deepEqual(await redeem(newToken), { outcome: "mismatch" });
    db.prepare(
      "UPDATE users SET provider_subject = NULL WHERE id = 9201",
    ).run();
    assert.equal(
      db.prepare("SELECT access_activated_at FROM users WHERE id = 9201").get()
        .access_activated_at,
      null,
    );

    assert.deepEqual(await redeem(newToken), {
      outcome: "accepted",
      accountUserId: 9201,
    });
    const user = db
      .prepare("SELECT access_activated_at FROM users WHERE id = 9201")
      .get();
    assert.equal(user.access_activated_at, NOW.toISOString());
    const attempt = db
      .prepare(
        "SELECT redeemed_at FROM employee_invitation_attempts WHERE id = ?",
      )
      .get(ATTEMPT_NEW);
    assert.equal(attempt.redeemed_at, NOW.toISOString());
    assert.equal(
      db
        .prepare(
          "SELECT COUNT(*) AS total FROM audit_events WHERE action = 'employee.invitation_redeemed'",
        )
        .get().total,
      1,
    );
    assert.equal(await isAwaitingInvitationAcceptance(d1, email), false);
    assert.deepEqual(await redeem(newToken), { outcome: "redeemed" });

    const inspection = await inspectInvitationLink(d1, oldToken, SECRET, NOW);
    assert.equal(inspection.check, "superseded");
    assert.equal(inspection.accessActivated, true);

    assert.throws(
      () =>
        db
          .prepare(
            "UPDATE employee_invitation_attempts SET redeemed_at = NULL WHERE id = ?",
          )
          .run(ATTEMPT_NEW),
      /redemption is final/,
    );
  } finally {
    db.close();
  }
});

test("expired links never activate access", async () => {
  const db = await migratedDatabase();
  try {
    const email = "late@example.test";
    addPerson(db, { id: 9301, email });
    addSentAttempt(db, {
      id: ATTEMPT_EXPIRED,
      userId: 9301,
      email,
      sentAt: ago(INVITATION_VALIDITY_DAYS + 0.01),
    });
    const d1 = asD1(db);
    const token = await createInvitationToken(ATTEMPT_EXPIRED, SECRET);
    const inspection = await inspectInvitationLink(d1, token, SECRET, NOW);
    assert.equal(inspection.check, "expired");
    assert.equal(inspection.accessActivated, false);
    assert.deepEqual(
      await redeemInvitation(d1, {
        token,
        email,
        providerSubject: "google-subject-2",
        secret: SECRET,
        now: NOW,
      }),
      { outcome: "expired" },
    );
    assert.equal(
      db.prepare("SELECT access_activated_at FROM users WHERE id = 9301").get()
        .access_activated_at,
      null,
    );
  } finally {
    db.close();
  }
});

test("sign-in, sessions and the worker all enforce the invitation switch", async () => {
  const [identity, google, callback, start, worker, config, login, shell] =
    await Promise.all([
      source("lib/identity.ts"),
      source("lib/google-auth.ts"),
      source("app/api/auth/callback/google/route.ts"),
      source("app/api/auth/google/route.ts"),
      source("worker/index.ts"),
      source("lib/runtime-config.ts"),
      source("app/login/page.tsx"),
      source("components/AppShell.tsx"),
    ]);
  assert.match(
    identity,
    /if \(!accessActivated && isInvitationAccessRequired\(\)\) return null;/,
  );
  assert.equal(
    (identity.match(/protectedAdminAccounts\.userId, users\.id/g) ?? []).length,
    2,
  );
  assert.match(
    config,
    /INVITATION_ACCESS_REQUIRED\?\.trim\(\)\.toLowerCase\(\) === "true"/,
  );
  assert.match(
    worker,
    /env\.INVITATION_ACCESS_REQUIRED\?\.trim\(\)\.toLowerCase\(\) === "true"/,
  );
  assert.match(worker, /u\.access_activated_at IS NOT NULL/);
  assert.match(worker, /url\.pathname === "\/invitation-expired"/);
  assert.match(google, /redeemInvitation\(getD1\(\)/);
  assert.match(google, /throw new InvitationRequiredError\(\)/);
  assert.match(callback, /loginFailure\(requestUrl, "invitation_required"\)/);
  assert.match(start, /inspectInvitationLink\(/);
  // A failed link check continues sign-in without the token.
  assert.match(start, /\)\.catch\(\(error: unknown\) => \{/);
  assert.match(start, /new URL\("\/invitation-expired", requestUrl\.origin\)/);
  assert.match(login, /params\.error === "invitation_required"/);
  assert.match(shell, /pathname === "\/invitation-expired"/);
});

test("sending no longer asks for a reminder confirmation and signs each link", async () => {
  const [commands, route, actions] = await Promise.all([
    source("modules/invitations/commands.ts"),
    source("app/api/employees/[id]/invitation/route.ts"),
    source("components/EmployeeProfileActions.tsx"),
  ]);
  assert.doesNotMatch(commands, /invitation_reminder_confirmation_required/);
  assert.match(commands, /"invitation_already_accepted"/);
  assert.match(
    commands,
    /createInvitationToken\(attempt\.id, config\.tokenSecret\)/,
  );
  assert.match(commands, /kind: invitationEmailKind\(invitationState\)/);
  // No email to an account that accepted while the request was in flight.
  assert.match(commands, /AND account\.access_activated_at IS NULL/);
  assert.equal(
    (
      commands.match(
        /if \(await isAccountActivated\(account\.id\)\) throwAlreadyAccepted\(\);/g,
      ) ?? []
    ).length,
    2,
  );
  assert.doesNotMatch(route, /acknowledgeReminder: parsed/);
  assert.doesNotMatch(actions, /This email is only a reminder/);
  assert.match(actions, /invitationState !== "accepted"/);
});

test("directory invitation state in SQL matches the profile state", async () => {
  const db = await migratedDatabase();
  try {
    const now = new Date();
    const daysAgo = (days) =>
      new Date(now.getTime() - days * DAY).toISOString();
    db.prepare(
      `INSERT INTO employees (id, first_name, last_name, email, job_title, department, start_date, status)
       VALUES (9400, 'No', 'Account', 'none@example.test', 'QA', 'Engineering', '2024-01-01', 'active')`,
    ).run();
    const people = [
      [9401, "fresh@example.test", "employee", null],
      [9402, "pending@example.test", "employee", { days: 1 }],
      [9403, "expired@example.test", "employee", { days: 8 }],
      [9404, "legacy@example.test", "employee", { days: 1, payload: "{}" }],
      [9405, "redeemed@example.test", "employee", { days: 30, redeemed: true }],
      [9406, "hr@example.test", "hr_admin", null],
      [9407, "boss@example.test", "super_admin", null],
      [9408, "terminated@example.test", "employee", { days: 1 }],
    ];
    people.forEach(([id, email, role, invite], index) => {
      addPerson(db, { id, email, role });
      if (invite) {
        const attemptId = `00000000-0000-4000-8000-0000000094${String(index).padStart(2, "0")}`;
        addSentAttempt(db, {
          id: attemptId,
          userId: id,
          email,
          sentAt: daysAgo(invite.days),
          ...(invite.payload ? { payload: invite.payload } : {}),
        });
        if (invite.redeemed) {
          db.prepare(
            "UPDATE employee_invitation_attempts SET redeemed_at = ? WHERE id = ?",
          ).run(daysAgo(29), attemptId);
        }
      }
    });
    db.prepare("UPDATE users SET access_activated_at = ? WHERE id = 9406").run(
      daysAgo(1),
    );
    db.prepare(
      "UPDATE employees SET status = 'inactive' WHERE id = 9408",
    ).run();
    const states = Object.fromEntries(
      db
        .prepare(
          `SELECT employees.id AS id, ${employeeInvitationStateSql("employees.id")} AS state
             FROM employees WHERE employees.id >= 9400 ORDER BY employees.id`,
        )
        .all()
        .map((row) => [row.id, row.state]),
    );
    // The profile computes the same state in TypeScript: both must agree.
    const profileStates = Object.fromEntries(
      Object.keys(states).map((key) => {
        const id = Number(key);
        const account = db
          .prepare(
            `SELECT u.role, u.access_activated_at AS accessActivatedAt,
                    pa.user_id AS protectedAdminId
               FROM users u
               LEFT JOIN protected_admin_accounts pa ON pa.user_id = u.id
              WHERE u.employee_id = ?`,
          )
          .get(id);
        const latest = account
          ? db
              .prepare(
                `SELECT accepted_at AS sentAt, redeemed_at AS redeemedAt, payload_json AS payloadJson
                   FROM employee_invitation_attempts
                  WHERE account_user_id = ? AND status = 'sent'
                  ORDER BY requested_at DESC, id DESC LIMIT 1`,
              )
              .get(id)
          : undefined;
        return [
          id,
          getInvitationState({
            latestSent: latest?.sentAt
              ? {
                  sentAt: latest.sentAt,
                  redeemedAt: latest.redeemedAt,
                  legacy: isLegacyInvitationPayload(latest.payloadJson),
                }
              : null,
            accessActivated: account
              ? isAccessActivated({
                  role: account.role,
                  accessActivatedAt: account.accessActivatedAt,
                  protectedAdminId: account.protectedAdminId ?? null,
                })
              : false,
            now,
          }),
        ];
      }),
    );
    assert.deepEqual(states, profileStates);
    assert.deepEqual(states, {
      9400: "not_sent",
      9401: "not_sent",
      9402: "pending",
      9403: "expired",
      9404: "expired",
      9405: "accepted",
      9406: "accepted",
      9407: "accepted",
      // Employment status does not change the invitation state.
      9408: "pending",
    });
  } finally {
    db.close();
  }
});

test("the worker session gate admits only activated accounts once required", async () => {
  const worker = await source("worker/index.ts");
  const gate = worker.match(
    /\? `(AND \(u\.access_activated_at IS NOT NULL[\s\S]*?)`\s*:\s*""/,
  )?.[1];
  assert.ok(gate, "worker invitation gate not found");
  const db = await migratedDatabase();
  try {
    addPerson(db, { id: 9501, email: "waiting@example.test" });
    addPerson(db, { id: 9502, email: "accepted@example.test" });
    addPerson(db, {
      id: 9503,
      email: "root@example.test",
      role: "super_admin",
    });
    addPerson(db, {
      id: 9504,
      email: "protected@example.test",
      role: "hr_admin",
    });
    db.prepare(
      "UPDATE users SET access_activated_at = NULL WHERE id >= 9501",
    ).run();
    db.prepare("UPDATE users SET access_activated_at = ? WHERE id = 9502").run(
      ago(1),
    );
    db.prepare(
      "INSERT INTO protected_admin_accounts (user_id) VALUES (9504)",
    ).run();
    const admitted = (clause) =>
      db
        .prepare(
          `SELECT u.id FROM users u WHERE u.id >= 9501 ${clause} ORDER BY u.id`,
        )
        .all()
        .map((row) => row.id);
    assert.deepEqual(admitted(""), [9501, 9502, 9503, 9504]);
    assert.deepEqual(admitted(gate), [9502, 9503, 9504]);
    // The worker and lib/identity.ts agree on who is activated.
    for (const id of [9501, 9502, 9503, 9504]) {
      const row = db
        .prepare(
          `SELECT u.role, u.access_activated_at AS accessActivatedAt, pa.user_id AS protectedAdminId
             FROM users u LEFT JOIN protected_admin_accounts pa ON pa.user_id = u.id WHERE u.id = ?`,
        )
        .get(id);
      assert.equal(
        isAccessActivated({
          ...row,
          protectedAdminId: row.protectedAdminId ?? null,
        }),
        admitted(gate).includes(id),
      );
    }
  } finally {
    db.close();
  }
});

test("mobile and extension sign-in report a pending invitation like the web", async () => {
  const clientAuth = await source("lib/client-auth.ts");
  assert.match(
    clientAuth,
    /isInvitationAccessRequired\(\) &&\s*\(await isAwaitingInvitationAcceptance\(getD1\(\), email\)\)\s*\)\s*\{\s*throw new InvitationRequiredError\(\);/,
  );
});

test("an unusable invitation link page offers no way into sign-in", async () => {
  const page = await source("app/invitation-expired/page.tsx");
  assert.doesNotMatch(page, /href="\/login"/);
});

test("rate limit says which limit applies and how long to wait", async () => {
  const { invitationRateLimitWait } =
    await import("../modules/invitations/domain.ts");
  const now = new Date("2026-12-02T12:00:00.000Z");
  const at = (secondsAgo) =>
    new Date(now.getTime() - secondsAgo * 1000).toISOString();
  assert.equal(
    invitationRateLimitWait({
      employeeAttempts: [at(120)],
      actorAttempts: [at(120)],
      now,
    }),
    null,
  );
  assert.deepEqual(
    invitationRateLimitWait({
      employeeAttempts: [at(15)],
      actorAttempts: [at(15)],
      now,
    }),
    { limit: "cooldown", maxAttempts: null, retryAfterSeconds: 45 },
  );
  // Five in the hour: the window frees when the oldest ages out.
  assert.deepEqual(
    invitationRateLimitWait({
      employeeAttempts: [at(3000), at(2400), at(1800), at(1200), at(600)],
      actorAttempts: [],
      now,
    }),
    { limit: "employee_hourly", maxAttempts: 5, retryAfterSeconds: 600 },
  );
  // Attempts older than an hour do not count.
  assert.equal(
    invitationRateLimitWait({
      employeeAttempts: [at(4000), at(3900), at(3800), at(3700), at(600)],
      actorAttempts: [],
      now,
    }),
    null,
  );
  const busyActor = Array.from({ length: 30 }, (_, index) => at(3500 - index));
  assert.deepEqual(
    invitationRateLimitWait({
      employeeAttempts: [],
      actorAttempts: busyActor,
      now,
    }),
    { limit: "actor_hourly", maxAttempts: 30, retryAfterSeconds: 100 },
  );
});
