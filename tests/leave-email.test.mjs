import assert from "node:assert/strict";
import test from "node:test";
import {
  buildLeaveRequestEmail,
  LEAVE_REQUEST_ID_PLACEHOLDER,
} from "../modules/leave/email.ts";
import {
  emailOutboxConfig,
  processEmailOutbox,
} from "../modules/notifications/email-outbox.ts";

test("manager email shows the employee card, period and email-safe review links", () => {
  const email = buildLeaveRequestEmail({
    from: "people@example.com",
    to: "manager@example.com",
    employeeName: "Demo <Three>",
    jobTitle: "React Developer",
    department: "Front-end Development",
    location: "Lviv",
    typeCode: "unpaid",
    typeName: "Unpaid Leave",
    startDate: "2026-12-01",
    endDate: "2026-12-01",
    days: 1,
    reason: "",
    status: "pending",
    publicOrigin: "https://people.example.com",
  });
  assert.equal(email.subject, "Запит очікує схвалення: Demo <Three>");
  assert.deepEqual(email.to, ["manager@example.com"]);
  assert.equal(email.from, "INCORA People <people@example.com>");
  assert.match(email.text, /^Запит очікує схвалення/);
  assert.match(email.text, /React Developer\nFront-end Development\nLviv/);
  assert.match(email.text, /Відпустка без збереження зарплати/);
  assert.match(email.text, /01\.12\.2026 – 01\.12\.2026 \(1 день\)/);
  // Links open the app with the request preselected; the id is filled in SQL.
  assert.match(
    email.text,
    new RegExp(
      `Затвердити: https://people\\.example\\.com/leave\\?review=${LEAVE_REQUEST_ID_PLACEHOLDER}&action=approve`,
    ),
  );
  assert.match(email.text, /action=reject/);
  assert.match(email.html, />Затвердити</);
  assert.match(email.html, />Відхилити</);
  assert.match(email.html, />DT</);
  assert.match(email.html, /Demo &lt;Three&gt;/);
  assert.doesNotMatch(email.html, /Demo <Three>/);
});

test("auto-approved leave email has no review buttons", () => {
  const email = buildLeaveRequestEmail({
    from: "people@example.com",
    to: "manager@example.com",
    employeeName: "Demo Three",
    jobTitle: "QA",
    department: "",
    location: "Lviv",
    typeCode: "vacation",
    typeName: "Vacation",
    startDate: "2026-12-21",
    endDate: "2026-12-25",
    days: 4.5,
    reason: "Family trip",
    status: "approved",
    publicOrigin: "https://people.example.com",
  });
  assert.match(email.text, /^Нова відсутність/);
  assert.match(email.text, /4\.5 дня/);
  assert.match(email.text, /Коментар: Family trip/);
  assert.doesNotMatch(email.html, /Затвердити/);
});

test("email outbox stays idle unless explicitly enabled and configured", async () => {
  assert.equal(
    emailOutboxConfig({
      RESEND_API_KEY: "key",
      INVITATION_FROM_EMAIL: "people@example.com",
    }).enabled,
    false,
  );
  assert.equal(
    emailOutboxConfig({
      LEAVE_EMAIL_NOTIFICATIONS_ENABLED: "true",
      INVITATION_FROM_EMAIL: "people@example.com",
    }).enabled,
    false,
  );
  let touched = false;
  const db = {
    prepare() {
      touched = true;
      throw new Error("must not query");
    },
  };
  await processEmailOutbox(db, { enabled: false, apiKey: "", from: "" }, () => {
    throw new Error("must not send");
  });
  assert.equal(touched, false);
});

test("email outbox claims, sends with the row id as idempotency key and marks sent", async () => {
  const statements = [];
  const db = {
    prepare(sql) {
      const statement = {
        sql,
        args: [],
        bind(...args) {
          statement.args = args;
          return statement;
        },
        async all() {
          return {
            results: [
              {
                id: "row-1",
                to_email: "manager@example.com",
                subject: "S",
                html: "<p>H</p>",
                text: "T",
                attempts: 0,
              },
            ],
          };
        },
        async run() {
          statements.push(statement);
          return { success: true, meta: { changes: 1 } };
        },
      };
      return statement;
    },
  };
  const requests = [];
  await processEmailOutbox(
    db,
    { enabled: true, apiKey: "key", from: "people@example.com" },
    async (url, init) => {
      requests.push({ url, init });
      return new Response(JSON.stringify({ id: "msg-1" }), { status: 200 });
    },
  );
  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, "https://api.resend.com/emails");
  assert.equal(requests[0].init.headers["idempotency-key"], "row-1");
  assert.deepEqual(JSON.parse(requests[0].init.body).to, [
    "manager@example.com",
  ]);
  assert.match(statements[0].sql, /last_error='expired'/);
  assert.equal(statements[0].args[0], "-24 hours");
  assert.match(statements[1].sql, /status='processing'/);
  assert.match(statements[2].sql, /status='sent'/);
  assert.equal(statements[2].args[1], "msg-1");
});

test("leave request queues the manager email in the same batch", async () => {
  const { readFile } = await import("node:fs/promises");
  const command = await readFile(
    new URL("../modules/leave/commands.ts", import.meta.url),
    "utf8",
  );
  const worker = await readFile(
    new URL("../worker/index.ts", import.meta.url),
    "utf8",
  );
  assert.match(command, /if \(managerEmail\) statements\.push\(managerEmail\)/);
  assert.match(command, /INSERT OR IGNORE INTO email_outbox/);
  assert.match(command, /replace\(\?, \?, CAST\(id AS TEXT\)\)/);
  assert.match(
    command,
    /leave\.requested\.manager:\$\{employeeId\}:\$\{commandKey\}/,
  );
  assert.match(command, /if \(!config\.enabled \|\| !managerId\) return null/);
  assert.match(
    worker,
    /processEmailOutbox\(env\.DB, emailOutboxConfig\(env\)\)/,
  );
});

test("email review links only preselect; the manager confirms in the app", async () => {
  const { readFile } = await import("node:fs/promises");
  const workspace = await readFile(
    new URL("../components/LeaveWorkspace.tsx", import.meta.url),
    "utf8",
  );
  assert.match(workspace, /<ConfirmActionDialog/);
  assert.match(
    workspace,
    /pending\.find\(\(row\) => row\.id === reviewIntent\.id\)/,
  );
  assert.match(workspace, /void review\(item\.id, action\)/);
});

test("only the manager who may approve is emailed; auth errors are retried", async () => {
  const { readFile } = await import("node:fs/promises");
  const command = await readFile(
    new URL("../modules/leave/commands.ts", import.meta.url),
    "utf8",
  );
  const outbox = await readFile(
    new URL("../modules/notifications/email-outbox.ts", import.meta.url),
    "utf8",
  );
  const mobile = await readFile(
    new URL("../app/api/v1/leave/route.ts", import.meta.url),
    "utf8",
  );
  assert.match(command, /getApprovalRecipientEmails\(employeeId, "leave"\)/);
  assert.match(command, /if \(!approvers\.includes\(to\)\) return null/);
  assert.match(outbox, /!\[401, 403, 409, 429\]\.includes\(response\.status\)/);
  assert.match(mobile, /employeeId: undefined/);
});
