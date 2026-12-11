import assert from "node:assert/strict";
import test from "node:test";
import {
  loginReturnPath,
  safeReturnPath,
} from "../modules/shared/login-return-path.ts";

test("sign-in returns to the page, not to its RSC payload", () => {
  for (const [requested, expected] of [
    ["/employees.rsc?_rsc", "/employees"],
    ["/employees.rsc?_rsc=abc123", "/employees"],
    ["/settings.rsc?tab=audit&_rsc=abc123", "/settings?tab=audit"],
    ["/.rsc?_rsc", "/"],
    ["/login.rsc?_rsc", "/"],
    ["/employees/7?tab=time", "/employees/7?tab=time"],
  ]) {
    assert.equal(
      loginReturnPath(new URL(requested, "https://people.example")),
      expected,
    );
  }
});

test("sign-in returns only to a path on this site", () => {
  for (const [requested, expected] of [
    ["/employees/7?tab=time#leave", "/employees/7?tab=time#leave"],
    ["/", "/"],
    [undefined, "/"],
    ["", "/"],
    ["https://evil.com", "/"],
    ["//evil.com", "/"],
    ["/\\evil.com", "/"],
    ["/\\/evil.com", "/"],
    ["/\t/evil.com", "/"],
    ["/%5Cevil.com", "/%5Cevil.com"],
  ]) {
    assert.equal(safeReturnPath(requested), expected, String(requested));
  }
});
