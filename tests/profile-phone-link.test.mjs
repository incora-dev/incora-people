import assert from "node:assert/strict";
import test from "node:test";
import { telHref } from "../components/profile/ProfileDetails.tsx";

test("phone links drop formatting and the extension", () => {
  assert.equal(telHref("+380 (44) 123-45-67"), "tel:+380441234567");
  assert.equal(telHref("+380 44 123 4567 ext. 12"), "tel:+380441234567");
  assert.equal(telHref("+380 44 123 4567 доб. 3"), "tel:+380441234567");
  assert.equal(telHref("+380441234567, 12"), "tel:+380441234567");
});
