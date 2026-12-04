import assert from "node:assert/strict";
import test from "node:test";
import {
  employeeSelectOptions,
  initialSelectedIds,
} from "./SearchableSelect.tsx";

const options = [
  { id: 1, label: "Anna" },
  { id: 2, label: "Bohdan" },
];

test("a single value is kept even when it is not an option", () => {
  assert.deepEqual(initialSelectedIds({ options, defaultValue: 2 }), [2]);
  assert.deepEqual(initialSelectedIds({ options, defaultValue: "7" }), [7]);
  assert.deepEqual(initialSelectedIds({ options, defaultValue: "" }), []);
  assert.deepEqual(initialSelectedIds({ options, defaultValue: null }), []);
  assert.deepEqual(initialSelectedIds({ options, defaultValue: "x" }), []);
});

test("several values keep only known options, without duplicates", () => {
  assert.deepEqual(
    initialSelectedIds({
      options,
      multiOptions: true,
      defaultValue: [2, 9, 2, 1],
    }),
    [2, 1],
  );
  assert.deepEqual(initialSelectedIds({ options, multiOptions: true }), []);
});

test("employees become options with name, job title and avatar", () => {
  assert.deepEqual(
    employeeSelectOptions([
      { id: 3, firstName: "Olena", lastName: "Koval", jobTitle: "HR" },
      { id: 4, firstName: "Ivan", lastName: "Shevchuk", jobTitle: "" },
    ]),
    [
      {
        id: 3,
        label: "Olena Koval",
        description: "HR",
        avatarName: "Olena Koval",
      },
      {
        id: 4,
        label: "Ivan Shevchuk",
        description: undefined,
        avatarName: "Ivan Shevchuk",
      },
    ],
  );
});
