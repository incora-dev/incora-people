import assert from "node:assert/strict";
import test from "node:test";
import { chipTone } from "../components/ui/chip-tone.ts";

test("chip tone follows the domain status", () => {
  for (const status of [
    "approved",
    "working",
    "available",
    "finalized",
    "low_risk",
  ]) {
    assert.equal(chipTone(status), "success", status);
  }
  for (const status of [
    "pending",
    "probation",
    "assigned",
    "locked",
    "medium_risk",
  ]) {
    assert.equal(chipTone(status), "warning", status);
  }
  for (const status of [
    "rejected",
    "repair",
    "overdue",
    "high_risk",
    "revision_required",
  ]) {
    assert.equal(chipTone(status), "error", status);
  }
  assert.equal(chipTone("on_leave"), "info");
});

test("unknown, inactive and empty statuses render as the neutral chip", () => {
  for (const status of [
    "inactive",
    "terminated",
    "planned",
    "withdrawn",
    "unknown",
    "",
    null,
    undefined,
  ]) {
    assert.equal(chipTone(status), undefined, String(status));
  }
});
