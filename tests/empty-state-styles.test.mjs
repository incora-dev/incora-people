import assert from "node:assert/strict";
import test from "node:test";
import {
  EMPTY_STATE_ICON_SIZE,
  emptyStateClassName,
} from "../components/ui/empty-state-styles.ts";

test("empty state is compact by default", () => {
  assert.equal(emptyStateClassName(), "empty-state");
  assert.equal(emptyStateClassName({ variant: "compact" }), "empty-state");
});

test("other variants add one modifier class", () => {
  assert.equal(
    emptyStateClassName({ variant: "centered" }),
    "empty-state empty-state-centered",
  );
  assert.equal(
    emptyStateClassName({ variant: "boxed", className: "panel" }),
    "empty-state empty-state-boxed panel",
  );
});

test("every variant has an icon size", () => {
  for (const variant of ["compact", "centered", "boxed"]) {
    assert.equal(typeof EMPTY_STATE_ICON_SIZE[variant], "number", variant);
  }
});
