import assert from "node:assert/strict";
import test from "node:test";
import {
  buildPeopleFilterGroups,
  matchesPeopleFilters,
} from "../modules/people/filters.ts";

const person = (overrides = {}) => ({
  jobTitle: "React Developer",
  department: "Engineering",
  division: "Product",
  team: "Platform",
  workMode: "remote",
  level: "Middle",
  technologies: "React, TypeScript",
  startDate: "2022-01-01",
  status: "active",
  lastWorkingDay: null,
  ...overrides,
});

test("employees and managers get only position, department and division", () => {
  for (const role of ["employee", "manager"]) {
    assert.deepEqual(
      buildPeopleFilterGroups(role, [person()]).map((group) => group.key),
      ["position", "department", "division"],
    );
  }
});

test("HR and Super Admin get every people filter", () => {
  for (const [role, extra] of [
    ["hr_admin", []],
    ["super_admin", ["dismissalDate"]],
  ]) {
    assert.deepEqual(
      buildPeopleFilterGroups(role, [person()]).map((group) => group.key),
      [
        "position",
        "department",
        "division",
        "team",
        "workMode",
        "level",
        "tenure",
        "includeTechnology",
        "excludeTechnology",
        ...extra,
      ],
    );
  }
});

test("filter values come from the list, distinct and without blanks", () => {
  const groups = buildPeopleFilterGroups("hr_admin", [
    person({ team: null, technologies: "Vue, React" }),
    person({ jobTitle: "Designer" }),
  ]);
  const options = Object.fromEntries(
    groups.map((group) => [group.key, group.options]),
  );
  assert.deepEqual(options.position, ["Designer", "React Developer"]);
  assert.deepEqual(options.team, ["Platform"]);
  assert.deepEqual(options.includeTechnology, ["React", "TypeScript", "Vue"]);
});

test("every selected filter must match, one value each", () => {
  const today = "2026-12-08";
  const employee = person();
  assert.equal(matchesPeopleFilters(employee, {}, today), true);
  assert.equal(
    matchesPeopleFilters(
      employee,
      { department: "Engineering", includeTechnology: "typescript" },
      today,
    ),
    true,
  );
  assert.equal(
    matchesPeopleFilters(employee, { excludeTechnology: "React" }, today),
    false,
  );
  assert.equal(
    matchesPeopleFilters(
      employee,
      { team: "Platform", level: "Senior" },
      today,
    ),
    false,
  );
  assert.equal(matchesPeopleFilters(employee, { tenure: "3-5" }, today), true);
  assert.equal(matchesPeopleFilters(employee, { tenure: "1-3" }, today), false);
});

test("values differing only in case are listed once", () => {
  const groups = buildPeopleFilterGroups("hr_admin", [
    person({ technologies: "React" }),
    person({ technologies: "react, Go" }),
  ]);
  assert.deepEqual(
    groups.find((group) => group.key === "includeTechnology").options,
    ["Go", "React"],
  );
});

test("the dismissal period includes both ends and skips people without a date", () => {
  const today = "2026-12-28";
  const left = person({ status: "inactive", lastWorkingDay: "2026-03-15" });
  const matches = (employee, dismissalDate) =>
    matchesPeopleFilters(employee, { dismissalDate }, today);
  assert.equal(matches(left, "2026-03-15..2026-03-15"), true);
  assert.equal(matches(left, "2026-03-01.."), true);
  assert.equal(matches(left, "..2026-03-31"), true);
  assert.equal(matches(left, "2026-03-16.."), false);
  assert.equal(matches(left, "..2026-03-14"), false);
  assert.equal(matches(person(), "2026-01-01.."), false);
  // A record left over from before a return does not count.
  assert.equal(
    matches(person({ lastWorkingDay: "2026-03-15" }), "2026-01-01.."),
    false,
  );
});
