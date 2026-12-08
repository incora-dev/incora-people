import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  getProfileTabAccess,
  isDirectManagerOf,
} from "../modules/people/profile-tabs.ts";

const root = new URL("../", import.meta.url);
const read = (path) => readFile(new URL(path, root), "utf8");

test("an unlinked account is nobody's direct manager", () => {
  assert.equal(isDirectManagerOf(7, 7), true);
  assert.equal(isDirectManagerOf(7, 8), false);
  assert.equal(isDirectManagerOf(null, null), false);
  assert.equal(isDirectManagerOf(null, 7), false);
  assert.equal(isDirectManagerOf(7, null), false);
});

test("profile tab visibility per viewer", () => {
  const base = {
    isSelf: false,
    isDirectManager: false,
    organizationScope: false,
    canViewSensitive: false,
    approveTime: false,
  };
  const none = {
    compensation: false,
    leave: false,
    time: false,
    documents: false,
  };
  const all = { compensation: true, leave: true, time: true, documents: true };
  const cases = [
    ["self", { isSelf: true, canViewSensitive: true }, all],
    [
      "HR / Super Admin",
      { organizationScope: true, canViewSensitive: true },
      all,
    ],
    [
      "direct manager with time approval",
      { isDirectManager: true, approveTime: true },
      { ...none, leave: true, time: true },
    ],
    [
      "direct manager without time approval",
      { isDirectManager: true },
      { ...none, leave: true },
    ],
    [
      "colleague with sensitive-data access",
      { canViewSensitive: true, approveTime: true },
      none,
    ],
    ["colleague", {}, none],
  ];
  for (const [name, viewer, expected] of cases) {
    assert.deepEqual(
      getProfileTabAccess({ ...base, ...viewer }),
      expected,
      name,
    );
  }
});

test("profile has no History or More tab and shows Time before Documents", async () => {
  const profile = await read("app/employees/[id]/page.tsx");
  assert.doesNotMatch(profile, /id: "history"/);
  assert.doesNotMatch(profile, /id: "more"/);
  const order = [
    "personal",
    "work",
    "compensation",
    "leave",
    "time",
    "documents",
    "assets",
  ].map((id) => profile.indexOf(`id: "${id}"`));
  assert.ok(order.every((index) => index > 0));
  assert.deepEqual(
    [...order].sort((a, b) => a - b),
    order,
  );
  assert.match(profile, /readOnly=\{!isSelf\}/);
  assert.doesNotMatch(profile, /initialRecords=\{profileRecords\}/);
  assert.match(profile, /record\.kind !== "dependent",?\s*\)/);
});

test("read-only timesheet hides clock, schedule and edit actions", async () => {
  const [tracker, dialogs] = await Promise.all([
    read("components/TimeTracker.tsx"),
    read("components/time/TimeEntryDialogs.tsx"),
  ]);
  assert.match(tracker, /\{!readOnly && \(\s*<div className="page-actions">/);
  assert.match(
    tracker,
    /\{!readOnly && \(\s*<>\s*<article className="panel clock-card">/,
  );
  assert.match(tracker, /readOnly=\{readOnly\}/);
  assert.match(dialogs, /entry\.clockOut && !readOnly &&/);
  assert.match(dialogs, /\{!readOnly && \(\s*<Button variant="primary" block/);
});
