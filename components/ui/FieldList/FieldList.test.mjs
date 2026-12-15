import assert from "node:assert/strict";
import test from "node:test";
import { fieldValue } from "./FieldList.tsx";

test("empty field values show a dash", () => {
  for (const value of [null, undefined, false, "", "   "])
    assert.equal(fieldValue(value), "—", String(value));
  assert.equal(fieldValue("Lviv"), "Lviv");
  assert.equal(fieldValue(0), 0);
});
