import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { avatarClassName, initials } from "../components/ui/avatar-styles.ts";

test("initials take the first letters of the first and last name", () => {
  assert.equal(initials("Olena", "Kovalenko"), "OK");
  assert.equal(initials("Olena Kovalenko"), "OK");
  assert.equal(initials("Anna Maria Smith"), "AS");
  assert.equal(initials("Mary Ann", "van Dijk"), "MD");
});

test("initials handle one-word, empty and missing names", () => {
  assert.equal(initials("Cher"), "C");
  assert.equal(initials("", "Smith"), "S");
  assert.equal(initials(undefined, null), "");
  assert.equal(initials(""), "");
  assert.equal(initials("   "), "");
  assert.equal(initials(), "");
});

test("initials trim whitespace and skip words without letters", () => {
  assert.equal(initials("  john \t doe \n"), "JD");
  assert.equal(initials("Anna - Smith"), "AS");
  assert.equal(initials("(Anna) O'Brien"), "AO");
  assert.equal(initials("…"), "");
});

test("initials uppercase Unicode and Cyrillic letters", () => {
  assert.equal(initials("олена", "коваленко"), "ОК");
  assert.equal(initials("Їжак Єнот"), "ЇЄ");
  assert.equal(initials("élodie", "ørsted"), "ÉØ");
  assert.equal(initials("𝒜lice Smith"), "𝒜S");
});

test("avatar class names combine size, shape and extra classes", () => {
  assert.equal(avatarClassName(), "avatar avatar-md");
  assert.equal(avatarClassName({ size: "sm" }), "avatar avatar-sm");
  assert.equal(
    avatarClassName({ size: "lg", shape: "circle", className: "extra" }),
    "avatar avatar-lg avatar-circle extra",
  );
});

test("initials keep a single character per letter", () => {
  assert.equal(initials("ßarah Smith"), "ßS");
  assert.equal(initials("e\u0301mile Zola"), "ÉZ");
  assert.equal(initials("e\u0301mile").length, 1);
});

test("avatars without a name fall back to a decorative user icon", async () => {
  const avatar = await readFile(
    new URL("../components/ui/Avatar.tsx", import.meta.url),
    "utf8",
  );
  assert.match(avatar, /<UserRound\b[^>]*aria-hidden="true"/);
  assert.match(avatar, /fallback \?\?/);
  const profileHeader = await readFile(
    new URL("../components/EmployeeProfileMedia.tsx", import.meta.url),
    "utf8",
  );
  assert.match(profileHeader, /initials\(firstName, lastName\) \|\|/);
});
