import assert from "node:assert/strict";
import test from "node:test";
import { dailyHours } from "../components/projects/ProjectHoursChart.tsx";

test("dailyHours fills every day of the month and converts minutes", () => {
  const days = dailyHours("2028-02", [{ day: "2028-02-03", minutes: 450 }]);
  assert.equal(days.length, 29);
  assert.deepEqual(days[0], { day: "2028-02-01", hours: 0 });
  assert.deepEqual(days[2], { day: "2028-02-03", hours: 7.5 });
  assert.equal(days.at(-1).day, "2028-02-29");
});
