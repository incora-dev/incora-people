import assert from "node:assert/strict";
import test from "node:test";
import { rovingIndex } from "../components/ui/roving-focus.ts";

test("arrow keys move to the next and previous item and wrap", () => {
  assert.equal(rovingIndex("ArrowRight", 0, 3), 1);
  assert.equal(rovingIndex("ArrowRight", 2, 3), 0);
  assert.equal(rovingIndex("ArrowLeft", 1, 3), 0);
  assert.equal(rovingIndex("ArrowLeft", 0, 3), 2);
  assert.equal(rovingIndex("ArrowDown", 1, 3), 2);
  assert.equal(rovingIndex("ArrowUp", 0, 3), 2);
});

test("Home and End jump to the first and last item", () => {
  assert.equal(rovingIndex("Home", 2, 4), 0);
  assert.equal(rovingIndex("End", 0, 4), 3);
});

test("other keys, empty lists and unknown positions", () => {
  assert.equal(rovingIndex("Enter", 1, 3), null);
  assert.equal(rovingIndex("a", 1, 3), null);
  assert.equal(rovingIndex("ArrowRight", 0, 0), null);
  assert.equal(rovingIndex("ArrowRight", -1, 3), 1);
  assert.equal(rovingIndex("ArrowLeft", 7, 3), 2);
  assert.equal(rovingIndex("ArrowRight", 0, 1), 0);
});

test("horizontal tab strips ignore Up and Down", () => {
  assert.equal(rovingIndex("ArrowDown", 1, 3, "horizontal"), null);
  assert.equal(rovingIndex("ArrowUp", 1, 3, "horizontal"), null);
  assert.equal(rovingIndex("ArrowRight", 1, 3, "horizontal"), 2);
});
