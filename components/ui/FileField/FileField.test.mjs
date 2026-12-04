import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../../../", import.meta.url);

async function source(path) {
  return readFile(new URL(path, root), "utf8");
}

test("FileField renders a native named file input with hint and clear support", async () => {
  const [field, css, translations] = await Promise.all([
    source("components/ui/FileField/FileField.tsx"),
    source("app/globals.css"),
    source("lib/i18n.ts"),
  ]);
  assert.match(field, /^"use client";/);
  assert.match(field, /export function FileField\(/);
  assert.match(field, /type="file"/);
  assert.match(field, /name=\{name\}/);
  assert.match(field, /hint\?: ReactNode/);
  assert.match(field, /aria-describedby=\{hint \? hintId : undefined\}/);
  assert.match(field, /id=\{hintId\}/);
  assert.match(field, /t\("Choose file"\)/);
  assert.match(field, /t\("No file selected"\)/);
  assert.match(field, /"Clear selected file"/);
  assert.match(field, /addEventListener\("reset"/);
  assert.match(css, /\.file-field-control\):focus-within/);
  assert.match(translations, /"Clear selected file": "Очистити вибраний файл"/);
});

test("employee documents upload uses the shared FileField", async () => {
  const [documents, css] = await Promise.all([
    source("components/EmployeeDocuments.tsx"),
    source("app/globals.css"),
  ]);
  assert.match(
    documents,
    /import \{[^}]*\bFileField\b[^}]*\} from "@\/components\/ui"/,
  );
  assert.match(
    documents,
    /<FileField name="file" label=\{t\("File"\)\} required \/>/,
  );
  assert.doesNotMatch(documents, /document-file-picker/);
  assert.doesNotMatch(css, /document-file-picker/);
});
