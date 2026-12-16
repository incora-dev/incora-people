import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { normalize } from "../modules/people/reference-data.ts";

test("labels match regardless of repeated spaces", () => {
  assert.equal(normalize(" Junior  Strong "), "junior strong");
  assert.equal(normalize("Senior\tDeveloper"), normalize("Senior Developer"));
});

test("reference value routes collapse inner spaces before saving", async () => {
  for (const path of [
    "../app/api/admin/reference-values/route.ts",
    "../app/api/admin/reference-values/[id]/route.ts",
  ]) {
    const source = await readFile(new URL(path, import.meta.url), "utf8");
    assert.match(source, /label\.replace\(\/\\s\+\/g, " "\)/);
  }
});
