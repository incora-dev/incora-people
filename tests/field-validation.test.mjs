import assert from "node:assert/strict";
import test from "node:test";
import {
  fieldValidationMessage,
  fillMessage,
  isFirstInvalid,
} from "../components/ui/field-validation.ts";

const validity = (flags = {}) => ({
  valueMissing: false,
  typeMismatch: false,
  rangeUnderflow: false,
  rangeOverflow: false,
  tooShort: false,
  ...flags,
});

test("missing values name what to do for each kind of control", () => {
  const missing = validity({ valueMissing: true });
  assert.equal(
    fieldValidationMessage({ type: "text", validity: missing }).key,
    "Required field.",
  );
  assert.equal(
    fieldValidationMessage({ type: "select-one", validity: missing }).key,
    "Choose a value.",
  );
  assert.equal(
    fieldValidationMessage({ type: "file", validity: missing }).key,
    "Choose a file.",
  );
});

test("wrong formats and ranges get specific messages with their limits", () => {
  assert.equal(
    fieldValidationMessage({
      type: "email",
      validity: validity({ typeMismatch: true }),
    }).key,
    "Invalid email.",
  );
  const low = fieldValidationMessage({
    type: "number",
    min: "0.01",
    validity: validity({ rangeUnderflow: true }),
  });
  assert.equal(fillMessage(low.key, low.values), "Minimum 0.01.");
  const high = fieldValidationMessage({
    type: "number",
    max: "365",
    validity: validity({ rangeOverflow: true }),
  });
  assert.equal(fillMessage(high.key, high.values), "Maximum 365.");
  assert.equal(
    fieldValidationMessage({ type: "number", validity: validity() }).key,
    "Invalid value.",
  );
});

test("fillMessage keeps unknown placeholders", () => {
  assert.equal(fillMessage("{a} and {b}", { a: "1" }), "1 and {b}");
});

test("only the first failing control of a form takes focus", () => {
  const form = { elements: [] };
  const control = (valid, willValidate = true) => ({
    form,
    willValidate,
    validity: { valid },
  });
  const hidden = control(false, false);
  const ok = control(true);
  const first = control(false);
  const second = control(false);
  form.elements.push(hidden, ok, first, second);
  assert.equal(isFirstInvalid(first), true);
  assert.equal(isFirstInvalid(second), false);
  assert.equal(isFirstInvalid({ form: null }), true);
});
