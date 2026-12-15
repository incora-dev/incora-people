import assert from "node:assert/strict";
import test from "node:test";
import {
  monthAnniversaries,
  nearestAnniversaries,
  upcomingAnniversaries,
} from "../modules/dashboard/anniversaries.ts";

const person = (id, startDate) => ({
  id,
  firstName: "Test",
  lastName: `Person ${id}`,
  startDate,
  photoFileId: null,
});

test("lists the whole current month, past days included, by date", () => {
  const result = monthAnniversaries(
    [
      person(1, "2020-12-28"),
      person(2, "2023-12-02"),
      person(3, "2026-12-01"),
      person(4, "2021-11-30"),
      person(5, "2022-01-15"),
    ],
    "2026-12-15",
  );
  assert.deepEqual(
    result.map(({ id, date, years }) => ({ id, date, years })),
    [
      { id: 2, date: "2026-12-02", years: 3 },
      { id: 1, date: "2026-12-28", years: 6 },
    ],
  );
});

test("moves 29 February to 1 March in common years, on web and v1 alike", () => {
  const people = [person(1, "2020-02-29")];
  assert.deepEqual(monthAnniversaries(people, "2027-02-01"), []);
  assert.equal(monthAnniversaries(people, "2027-03-10")[0].date, "2027-03-01");
  assert.equal(monthAnniversaries(people, "2028-02-01")[0].date, "2028-02-29");
  assert.equal(
    upcomingAnniversaries(people, "2027-02-20")[0].nextDate,
    "2027-03-01",
  );
});

test("the card shows the three anniversaries nearest to today", () => {
  const month = ["01", "05", "09", "28", "30"].map((day) => ({
    date: `2026-12-${day}`,
  }));
  const days = (today) =>
    nearestAnniversaries(month, today, 3).map(({ date }) => date.slice(8));
  assert.deepEqual(days("2026-12-02"), ["05", "09", "28"]);
  assert.deepEqual(days("2026-12-28"), ["09", "28", "30"]);
  assert.deepEqual(days("2026-12-31"), ["09", "28", "30"]);
  assert.deepEqual(nearestAnniversaries(month.slice(0, 2), "2026-12-31", 3), [
    { date: "2026-12-01" },
    { date: "2026-12-05" },
  ]);
});

test("the v1 API keeps the next 45 days with nextDate and daysUntil", () => {
  const result = upcomingAnniversaries(
    [person(1, "2020-12-02"), person(2, "2021-01-10"), person(3, "2022-12-20")],
    "2026-12-15",
  );
  assert.deepEqual(
    result.map(({ id, nextDate, daysUntil, years }) => ({
      id,
      nextDate,
      daysUntil,
      years,
    })),
    [
      { id: 3, nextDate: "2026-12-20", daysUntil: 5, years: 4 },
      { id: 2, nextDate: "2027-01-10", daysUntil: 26, years: 6 },
    ],
  );
  // Exactly the original fields: no photo id in the v1 contract.
  assert.deepEqual(Object.keys(result[0]).sort(), [
    "daysUntil",
    "firstName",
    "id",
    "lastName",
    "nextDate",
    "startDate",
    "years",
  ]);
});
